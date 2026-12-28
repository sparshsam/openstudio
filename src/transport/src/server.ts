import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { OpenStudioError, type EventEnvelope } from '@openstudio/contracts';
import type { Engine } from '@openstudio/engine';
import { AuthService } from './auth.ts';
import { Router, type RouteContext } from './router.ts';

export interface TransportLogger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface TransportOptions {
  auth: AuthService;
  dataDir: string;
  uiDistDir: string;
  engine: () => Engine | undefined;
  version?: string;
  logger?: TransportLogger;
  devOrigins?: string[];
}

export interface TransportHandle {
  listen(port?: number, host?: string): Promise<{ port: number; host: string; url: string }>;
  close(): Promise<void>;
  getPort(): number | null;
}

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawValue);
    } catch {
      /* malformed percent-encoding — ignore this cookie */
    }
  }
  return out;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new OpenStudioError(413, 'payload_too_large', 'Request body is too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', (err) => reject(err));
  });
}

export function createTransportServer(options: TransportOptions): TransportHandle {
  const version = options.version ?? '0.1.0';
  const logger = options.logger ?? { debug() {}, info() {}, warn() {}, error() {} };
  let currentPort: number | null = null;

  function engine(): Engine {
    const e = options.engine();
    if (!e) throw new OpenStudioError(503, 'engine_not_ready', 'Engine is starting — try again in a moment');
    return e;
  }

  function allowedOrigins(): Set<string> {
    const origins = new Set<string>([
      'tauri://localhost',
      'app://localhost',
      ...(options.devOrigins ?? []),
    ]);
    if (currentPort !== null) {
      origins.add(`http://127.0.0.1:${currentPort}`);
      origins.add(`http://localhost:${currentPort}`);
      origins.add(`http://[::1]:${currentPort}`);
    }
    if (process.env.OPENSTUDIO_DEV_ORIGIN) origins.add(process.env.OPENSTUDIO_DEV_ORIGIN);
    return origins;
  }

  function hostAllowed(req: IncomingMessage): boolean {
    const host = (req.headers.host ?? '').toLowerCase();
    if (!host) return true;
    const hostname = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.split(':')[0];
    return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1';
  }

  function originAllowed(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (!origin) return true;
    return allowedOrigins().has(origin);
  }

  const router = new Router();

  // ---- system ---------------------------------------------------------------
  router.get('/v1/health', () => ({ ok: true, name: 'openstudio', version, contract: '1' }));
  router.get('/v1/version', () => ({ name: 'openstudio', version, contract: '1', node: process.version }));
  router.get('/v1/state', () => engine().getState());
  router.get('/v1/control/state', async () => {
    const state = await engine().getState();
    return { halted: state.halted, haltReason: state.haltReason, haltedAt: state.haltedAt, activeRuns: state.activeRuns };
  });
  router.post('/v1/control/halt', async (ctx) => {
    const body = (ctx.body ?? {}) as { reason?: string };
    return engine().halt(body.reason ?? 'Operator emergency stop');
  });
  router.post('/v1/control/resume', async () => engine().resumeEngine());
  router.get('/v1/events', (ctx) => {
    const opts: { runId?: string; sessionId?: string; taskId?: string; sinceSeq?: number; limit?: number } = {};
    const runId = ctx.query.get('runId');
    if (runId) opts.runId = runId;
    const sessionId = ctx.query.get('sessionId');
    if (sessionId) opts.sessionId = sessionId;
    const taskId = ctx.query.get('taskId');
    if (taskId) opts.taskId = taskId;
    if (ctx.query.has('sinceSeq')) opts.sinceSeq = Number(ctx.query.get('sinceSeq')) || 0;
    opts.limit = Math.min(Number(ctx.query.get('limit') ?? 200) || 200, 1000);
    return engine().listEvents(opts);
  });
  router.post('/v1/export', async () => engine().exportData());
  router.post('/v1/maintenance/export', async () => engine().exportData());
  const handleImport = async (ctx: RouteContext) => {
    const body = (ctx.body ?? {}) as { dirPath?: string; mode?: 'merge' | 'empty' };
    return engine().importData(String(body.dirPath ?? ''), body.mode === 'merge' || body.mode === 'empty' ? { mode: body.mode } : {});
  };
  router.post('/v1/import', handleImport);
  router.post('/v1/maintenance/import', handleImport);
  router.get('/v1/pricing', async () => engine().getPricing());
  router.put('/v1/pricing', async (ctx) => {
    const body = (ctx.body ?? {}) as { pricing?: Record<string, unknown> };
    return engine().setPricing(body.pricing ?? {});
  });

  // ---- auth -----------------------------------------------------------------
  router.get('/v1/auth/session', (ctx) => ({ authenticated: true, kind: ctx.auth.kind }));
  router.delete('/v1/auth/session', (ctx) => {
    options.auth.revokeCurrentToken(ctx.auth.token);
    return undefined;
  });
  router.get('/v1/auth/pairing-code', () => options.auth.generatePairingCode());
  router.get('/v1/auth/sessions', () => options.auth.listSessions());
  router.delete('/v1/auth/sessions/:id', (ctx) => {
    if (!options.auth.revokeSession(ctx.params.id)) {
      throw new OpenStudioError(404, 'not_found', 'Session not found');
    }
    return undefined;
  });

  // ---- workspaces -------------------------------------------------------------
  router.get('/v1/workspaces', async () => engine().listWorkspaces());
  router.post('/v1/workspaces', async (ctx) => engine().addWorkspace(ctx.body as never));
  router.get('/v1/workspaces/:id', async (ctx) => engine().getWorkspace(ctx.params.id));
  router.patch('/v1/workspaces/:id', async (ctx) => engine().updateWorkspace(ctx.params.id, ctx.body as never));
  router.delete('/v1/workspaces/:id', async (ctx) => {
    await engine().removeWorkspace(ctx.params.id);
    return undefined;
  });

  // ---- agents -----------------------------------------------------------------
  router.get('/v1/agent-templates', () => engine().listAgentTemplates());
  router.get('/v1/agents', async () => engine().listAgents());
  router.post('/v1/agents', async (ctx) => engine().createAgent(ctx.body as never));
  router.get('/v1/agents/:id', async (ctx) => engine().getAgent(ctx.params.id));
  router.patch('/v1/agents/:id', async (ctx) => engine().updateAgent(ctx.params.id, ctx.body as never));
  router.delete('/v1/agents/:id', async (ctx) => {
    await engine().deleteAgent(ctx.params.id);
    return undefined;
  });
  router.post('/v1/agents/:id/archive', async (ctx) => engine().archiveAgent(ctx.params.id));
  router.post('/v1/agents/:id/messages', async (ctx) => {
    const body = (ctx.body ?? {}) as { message?: string };
    return engine().sendAgentMessage(ctx.params.id, String(body.message ?? ''));
  });

  // ---- tasks ------------------------------------------------------------------
  router.get('/v1/tasks', async () => engine().listTasks());
  router.post('/v1/tasks', async (ctx) => engine().createTask(ctx.body as never));
  router.get('/v1/tasks/:id', async (ctx) => engine().getTask(ctx.params.id));
  router.patch('/v1/tasks/:id', async (ctx) => engine().updateTask(ctx.params.id, ctx.body as never));
  router.post('/v1/tasks/:id/assign', async (ctx) => {
    const body = (ctx.body ?? {}) as { agentId?: string };
    return engine().assignTask(ctx.params.id, String(body.agentId ?? ''));
  });
  router.post('/v1/tasks/:id/cancel', async (ctx) => engine().cancelTask(ctx.params.id));

  // ---- runs & sessions ---------------------------------------------------------
  router.get('/v1/runs', async () => engine().listRuns());
  router.post('/v1/runs', async (ctx) => engine().startRun(ctx.body as never));
  router.get('/v1/runs/:id', async (ctx) => engine().getRun(ctx.params.id));
  router.post('/v1/runs/:id/stop', async (ctx) => engine().stopRun(ctx.params.id));
  router.post('/v1/runs/:id/complete', async (ctx) => {
    const body = (ctx.body ?? {}) as { summary?: string };
    return engine().completeRunManually(ctx.params.id, body.summary);
  });
  router.post('/v1/runs/:id/snapshot-commit', async (ctx) => engine().requestSnapshotCommit(ctx.params.id));
  router.post('/v1/runs/:id/recover', async (ctx) => {
    const body = (ctx.body ?? {}) as { action?: 'resume' | 'cancel' | 'rerun' };
    if (!body.action) throw new OpenStudioError(400, 'bad_request', 'action is required');
    return engine().recoverRun(ctx.params.id, body.action);
  });
  router.get('/v1/runs/:id/diff', async (ctx) => engine().getRunDiff(ctx.params.id));
  router.get('/v1/sessions', async () => engine().listSessions());
  router.get('/v1/sessions/:id', async (ctx) => engine().getSession(ctx.params.id));
  router.post('/v1/sessions/:id/stop', async (ctx) => engine().stopSession(ctx.params.id));
  router.post('/v1/sessions/:id/resume', async (ctx) => {
    const session = engine().getSession(ctx.params.id);
    if (!session.runId) throw new OpenStudioError(400, 'bad_request', 'Session has no run');
    return engine().recoverRun(session.runId, 'resume');
  });
  router.get('/v1/sessions/:id/terminal', async (ctx) => {
    engine().getSession(ctx.params.id);
    return { sessionId: ctx.params.id, history: engine().getTerminalHistory(ctx.params.id), live: engine().getActiveSession(ctx.params.id) };
  });

  // ---- approvals ----------------------------------------------------------------
  router.get('/v1/approvals', async (ctx) => {
    const status = ctx.query.get('status') ?? undefined;
    return engine().listApprovals(status ? { status } : undefined);
  });
  router.get('/v1/approvals/:id', async (ctx) => engine().getApproval(ctx.params.id));
  router.post('/v1/approvals/:id/decide', async (ctx) => engine().decideApproval(ctx.params.id, ctx.body as never));

  // ---- policies & budgets ---------------------------------------------------------
  router.get('/v1/policies', async () => engine().listPolicies());
  router.post('/v1/policies', async (ctx) => engine().createPolicy(ctx.body as never));
  router.patch('/v1/policies/:id', async (ctx) => engine().updatePolicy(ctx.params.id, ctx.body as never));
  router.delete('/v1/policies/:id', async (ctx) => {
    await engine().deletePolicy(ctx.params.id);
    return undefined;
  });
  router.get('/v1/budgets', async () => engine().listBudgets());
  router.post('/v1/budgets', async (ctx) => engine().createBudget(ctx.body as never));
  router.patch('/v1/budgets/:id', async (ctx) => engine().updateBudget(ctx.params.id, ctx.body as never));
  router.delete('/v1/budgets/:id', async (ctx) => {
    await engine().deleteBudget(ctx.params.id);
    return undefined;
  });

  // ---- ledger & knowledge ---------------------------------------------------------
  router.get('/v1/ledger', async () => engine().listLedger());
  router.get('/v1/ledger/summary', async () => engine().ledgerSummary());
  router.get('/v1/knowledge', async (ctx) => engine().listKnowledge(ctx.query.get('workspaceId') ?? undefined));
  router.post('/v1/knowledge', async (ctx) => engine().createKnowledge(ctx.body as never));
  router.patch('/v1/knowledge/:id', async (ctx) => engine().updateKnowledge(ctx.params.id, ctx.body as never));
  router.delete('/v1/knowledge/:id', async (ctx) => {
    await engine().deleteKnowledge(ctx.params.id);
    return undefined;
  });

  // ---- providers, vault, adapters ---------------------------------------------------
  router.get('/v1/providers', async () => engine().listProviders());
  router.post('/v1/providers', async (ctx) => engine().createProvider(ctx.body as never));
  router.patch('/v1/providers/:id', async (ctx) => engine().updateProvider(ctx.params.id, ctx.body as never));
  router.delete('/v1/providers/:id', async (ctx) => {
    await engine().deleteProvider(ctx.params.id);
    return undefined;
  });
  router.get('/v1/vault/secrets', async () => engine().listSecrets());
  router.put('/v1/vault/secrets/:ref', async (ctx) => {
    const body = (ctx.body ?? {}) as { value?: string };
    return engine().setSecret(ctx.params.ref, String(body.value ?? ''));
  });
  router.delete('/v1/vault/secrets/:ref', async (ctx) => {
    await engine().deleteSecret(ctx.params.ref);
    return undefined;
  });
  router.post('/v1/vault/unlock', async (ctx) => {
    const body = (ctx.body ?? {}) as { passphrase?: string };
    return engine().unlockVault(String(body.passphrase ?? ''));
  });
  router.get('/v1/adapters', async () => engine().listAdapters());
  router.post('/v1/adapters/:id/probe', async (ctx) => engine().probeAdapter(ctx.params.id));

  // ---- integrations & layout --------------------------------------------------------
  router.get('/v1/integrations/:kind', async (ctx) => engine().getIntegration(ctx.params.kind as 'github' | 'vercel'));
  router.put('/v1/integrations/:kind', async (ctx) => engine().configureIntegration(ctx.params.kind as 'github' | 'vercel', ctx.body as never));
  router.delete('/v1/integrations/:kind', async (ctx) => {
    await engine().removeIntegration(ctx.params.kind as 'github' | 'vercel');
    return undefined;
  });
  router.post('/v1/integrations/:kind/actions', async (ctx) => {
    const body = (ctx.body ?? {}) as { action?: string; params?: Record<string, unknown> };
    if (!body.action) throw new OpenStudioError(400, 'bad_request', 'action is required');
    return engine().requestIntegrationAction(ctx.params.kind as 'github' | 'vercel', body.action, body.params ?? {});
  });
  router.get('/v1/layout', async () => engine().getLayout());
  router.put('/v1/layout', async (ctx) => engine().putLayout(ctx.body as never));

  // ---- websocket upgrade -----------------------------------------------------------

  const wssEvents = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  const wssTerminals = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  function upgradeAuth(req: IncomingMessage): { token: string } | null {
    const bearer = req.headers.authorization;
    if (typeof bearer === 'string' && bearer.startsWith('Bearer ')) {
      const token = bearer.slice('Bearer '.length);
      if (options.auth.verifyToken(token)) return { token };
    }
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.os_session && options.auth.verifyToken(cookies.os_session)) return { token: cookies.os_session };
    return null;
  }

  function handleEventsSocket(ws: WebSocket, req: IncomingMessage, url: URL): void {
    const topics = (url.searchParams.get('topics') ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const sinceSeqRaw = Number(url.searchParams.get('sinceSeq') ?? 0);
    const sinceSeq = Number.isFinite(sinceSeqRaw) ? sinceSeqRaw : 0;
    const matches = (ev: EventEnvelope) =>
      topics.length === 0 || topics.some((topic) => ev.type === topic || ev.type.startsWith(topic + '.'));
    let unsubscribe: (() => void) | null = null;
    try {
      const eng = engine();
      const replay = eng.listEvents({ sinceSeq, limit: 500 }).filter(matches);
      for (const ev of replay) ws.send(JSON.stringify(ev));
      unsubscribe = eng.subscribe((ev) => {
        if (!matches(ev)) return;
        if (ws.readyState !== ws.OPEN) return;
        try {
          ws.send(JSON.stringify(ev));
        } catch {
          /* closed */
        }
      });
    } catch (err) {
      ws.send(JSON.stringify({ contract: 'openstudio.event/1', seq: 0, ts: new Date().toISOString(), type: 'error', data: { message: (err as Error).message } }));
      ws.close();
      return;
    }
    ws.on('close', () => unsubscribe?.());
    ws.on('error', () => unsubscribe?.());
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string };
        if (msg.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
      } catch {
        /* ignore malformed */
      }
    });
  }

  function handleTerminalSocket(ws: WebSocket, sessionId: string): void {
    let unsubscribe: (() => void) | null = null;
    try {
      const eng = engine();
      const history = eng.getTerminalHistory(sessionId);
      ws.send(JSON.stringify({ type: 'history', sessionId, data: history, live: eng.getActiveSession(sessionId) }));
      unsubscribe = eng.subscribe((ev) => {
        if (ev.type !== 'terminal.data' || ev.sessionId !== sessionId) return;
        if (ws.readyState !== ws.OPEN) return;
        try {
          ws.send(JSON.stringify({ type: 'data', sessionId, data: String(ev.data.chunk ?? '') }));
        } catch {
          /* closed */
        }
      });
    } catch (err) {
      ws.send(JSON.stringify({ type: 'error', message: (err as Error).message }));
      ws.close();
      return;
    }
    ws.on('message', (raw) => {
      void (async () => {
        try {
          const msg = JSON.parse(raw.toString()) as { type?: string; data?: string; cols?: number; rows?: number };
          const eng = engine();
          if (msg.type === 'input' && typeof msg.data === 'string') {
            await eng.writeTerminal(sessionId, msg.data);
          } else if (msg.type === 'resize' && typeof msg.cols === 'number' && typeof msg.rows === 'number') {
            await eng.resizeTerminal(sessionId, msg.cols, msg.rows);
          }
        } catch (err) {
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ type: 'error', message: err instanceof OpenStudioError ? err.message : String(err) }));
          }
        }
      })();
    });
    ws.on('close', () => unsubscribe?.());
    ws.on('error', () => unsubscribe?.());
  }

  // ---- static UI ----------------------------------------------------------------------

  function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): boolean {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const distRoot = resolve(options.uiDistDir);
    const safePath = normalize(pathname).replace(/^([/\\])+/, '');
    if (safePath.includes('..')) return false;
    let filePath = resolve(distRoot, safePath === '' ? 'index.html' : safePath);
    if (filePath !== distRoot && !filePath.startsWith(distRoot + sep)) return false;
    let isSpaFallback = false;
    if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
      if (filePath.endsWith('.html') || /\.(js|css|svg|png|ico|map|json|woff2)$/.test(filePath)) return false;
      filePath = join(distRoot, 'index.html');
      isSpaFallback = true;
    }
    if (!existsSync(filePath)) {
      res.writeHead(503, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><meta charset="utf-8"><title>OpenStudio</title><body style="font-family:system-ui;background:#000;color:#fff;padding:3rem"><h1>OpenStudio</h1><p>The web UI has not been built yet. Run <code>npm run build:ui</code> and reload.</p></body>',
      );
      return true;
    }
    const ext = filePath.slice(filePath.lastIndexOf('.'));
    const headers: Record<string, string> = {
      'content-type': MIME[ext] ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cache-control': isSpaFallback || ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
    };
    if (ext === '.html') {
      // WebSocket origins: 'self' covers the page origin; explicit loopback names cover the UI host variants.
      const wsSources = ["'self'", 'ws://127.0.0.1:*', 'ws://localhost:*'];
      headers['content-security-policy'] = `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src ${wsSources.join(' ')}; frame-ancestors 'none'; base-uri 'self'`;
    }
    const data = readFileSync(filePath);
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : data);
    return true;
  }

  function sendJson(res: ServerResponse, status: number, body: unknown): void {
    const payload = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(payload);
  }

  function sendProblem(res: ServerResponse, err: unknown): void {
    if (err instanceof OpenStudioError) {
      const p = err.toProblem();
      res.writeHead(err.status, { 'content-type': 'application/problem+json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(p));
      return;
    }
    logger.error('unhandled error', { error: err instanceof Error ? err.message : String(err) });
    res.writeHead(500, { 'content-type': 'application/problem+json; charset=utf-8' });
    res.end(JSON.stringify({ type: 'about:blank', title: 'Internal server error', status: 500, code: 'internal_error' }));
  }

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!hostAllowed(req)) {
      sendJson(res, 403, { type: 'about:blank', title: 'Forbidden host', status: 403, code: 'forbidden_host' });
      return;
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = url.pathname;
    const method = req.method ?? 'GET';

    if (!pathname.startsWith('/v1/')) {
      if (serveStatic(req, res, pathname)) return;
      sendJson(res, 404, { type: 'about:blank', title: 'Not found', status: 404, code: 'not_found' });
      return;
    }

    if (!originAllowed(req)) {
      sendJson(res, 403, { type: 'about:blank', title: 'Origin not allowed', status: 403, code: 'forbidden_origin' });
      return;
    }

    // Internal agent bridge: authenticated solely by the per-run scoped bridge token.
    if (pathname.startsWith('/v1/bridge/') && method === 'POST') {
      try {
        const raw = await readBody(req);
        const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        const authHeader = req.headers.authorization ?? '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : '';
        const tool = decodeURIComponent(pathname.slice('/v1/bridge/'.length));
        const result = await engine().bridgeCall(token, tool, body);
        sendJson(res, 200, result);
      } catch (err) {
        sendProblem(res, err);
      }
      return;
    }

    const isPair = pathname === '/v1/auth/pair' && method === 'POST';
    const isPublic = isPair || (pathname === '/v1/health' && method === 'GET') || (pathname === '/v1/version' && method === 'GET');

    let authKind: 'cookie' | 'bearer' = 'cookie';
    let token = '';
    if (!isPublic) {
      const bearer = req.headers.authorization;
      const cookies = parseCookies(req.headers.cookie);
      if (typeof bearer === 'string' && bearer.startsWith('Bearer ')) {
        token = bearer.slice('Bearer '.length);
        authKind = 'bearer';
        if (!options.auth.verifyToken(token)) {
          sendJson(res, 401, { type: 'about:blank', title: 'Invalid or missing token', status: 401, code: 'unauthorized' });
          return;
        }
      } else if (cookies.os_session && options.auth.verifyToken(cookies.os_session)) {
        token = cookies.os_session;
        authKind = 'cookie';
      } else {
        sendJson(res, 401, { type: 'about:blank', title: 'Authentication required — pair this browser with a pairing code', status: 401, code: 'unauthorized' });
        return;
      }
      if (authKind === 'cookie' && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        if (req.headers['x-openstudio-csrf'] !== '1') {
          sendJson(res, 403, { type: 'about:blank', title: 'Missing CSRF header', status: 403, code: 'csrf_required' });
          return;
        }
      }
    }

    if (isPair) {
      try {
        const raw = await readBody(req);
        const body = raw ? (JSON.parse(raw) as { code?: string }) : {};
        const sessionToken = options.auth.pair(String(body.code ?? ''));
        res.setHeader(
          'set-cookie',
          `os_session=${sessionToken}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`,
        );
        sendJson(res, 200, { ok: true });
      } catch (err) {
        sendProblem(res, err);
      }
      return;
    }

    const matched = router.match(method, pathname);
    if (!matched) {
      sendProblem(res, new OpenStudioError(404, 'not_found', 'Not found'));
      return;
    }
    try {
      let body: unknown = undefined;
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        const raw = await readBody(req);
        if (raw.trim().length > 0) {
          try {
            body = JSON.parse(raw);
          } catch {
            throw new OpenStudioError(400, 'invalid_json', 'Request body is not valid JSON');
          }
        }
      }
      const ctx: RouteContext = {
        params: matched.params,
        query: url.searchParams,
        body,
        req,
        res,
        auth: { kind: authKind, token },
      };
      const result = await matched.handler(ctx);
      if (result === undefined) {
        res.writeHead(204);
        res.end();
        return;
      }
      sendJson(res, 200, result);
    } catch (err) {
      sendProblem(res, err);
    }
  }

  const server = createServer((req, res) => {
    void handleRequest(req, res).catch((err) => {
      try {
        sendProblem(res, err);
      } catch {
        /* response already ended */
      }
    });
  });

  server.on('upgrade', (req, socket, head) => {
    const reject = (status: number, title: string) => {
      try {
        socket.write(`HTTP/1.1 ${status} ${title}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      } catch {
        /* ignore */
      }
      socket.destroy();
    };
    try {
      if (!hostAllowed(req)) return reject(403, 'Forbidden Host');
      if (!originAllowed(req)) return reject(403, 'Forbidden Origin');
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (!upgradeAuth(req)) return reject(401, 'Unauthorized');
      if (url.pathname === '/v1/events') {
        wssEvents.handleUpgrade(req, socket, head, (ws) => handleEventsSocket(ws, req, url));
      } else if (url.pathname.startsWith('/v1/terminals/')) {
        let sessionId: string;
        try {
          sessionId = decodeURIComponent(url.pathname.slice('/v1/terminals/'.length));
        } catch {
          return reject(400, 'Bad Request');
        }
        wssTerminals.handleUpgrade(req, socket, head, (ws) => handleTerminalSocket(ws, sessionId));
      } else {
        reject(404, 'Not Found');
      }
    } catch {
      // Never let a malformed upgrade request crash the daemon.
      reject(400, 'Bad Request');
    }
  });

  return {
    getPort() {
      return currentPort;
    },
    async listen(port = 0, host = '127.0.0.1') {
      await new Promise<void>((resolveListen, rejectListen) => {
        server.once('error', rejectListen);
        server.listen(port, host, () => {
          server.removeListener('error', rejectListen);
          resolveListen();
        });
      });
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Unexpected server address');
      currentPort = address.port;
      return { port: address.port, host, url: `http://${host}:${address.port}` };
    },
    async close() {
      for (const client of wssEvents.clients) {
        try {
          client.terminate();
        } catch {
          /* ignore */
        }
      }
      for (const client of wssTerminals.clients) {
        try {
          client.terminate();
        } catch {
          /* ignore */
        }
      }
      wssEvents.close();
      wssTerminals.close();
      await new Promise<void>((r) => {
        server.close(() => r());
        // Close idle keep-alive connections so shutdown never hangs.
        server.closeAllConnections?.();
      });
      currentPort = null;
    },
  };
}

export { AuthService };
