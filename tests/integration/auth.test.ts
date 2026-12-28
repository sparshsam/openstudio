import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { request as httpRequest } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { startDaemon, type DaemonHandle } from '@openstudio/daemon';

let root: string;
let webCookie = '';
let daemon: DaemonHandle;
let base: string;

beforeAll(async () => {
  process.env.OPENSTUDIO_STOP_GRACE_MS = '120';
  root = mkdtempSync(join(tmpdir(), 'os-auth-'));
  daemon = await startDaemon({
    dataDir: join(root, 'data'),
    port: 0,
    vaultPassphrase: 'test-passphrase-1234',
    enableFixture: true,
  });
  base = `http://127.0.0.1:${daemon.port}`;
});

afterAll(async () => {
  await daemon?.stop();
  rmSync(root, { recursive: true, force: true });
});

function rawRequest(options: { method: string; path: string; headers?: Record<string, string>; body?: string }): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolvePromise, reject) => {
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port: daemon.port,
        method: options.method,
        path: options.path,
        headers: options.headers ?? {},
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolvePromise({ status: res.statusCode ?? 0, headers: res.headers, body: data }));
      },
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

describe('local transport authentication and origin protection', () => {
  it('serves health without auth', async () => {
    const res = await fetch(`${base}/v1/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; name: string; contract: string };
    expect(body.ok).toBe(true);
    expect(body.name).toBe('openstudio');
    expect(body.contract).toBe('1');
  });

  it('rejects unauthenticated API calls', async () => {
    const res = await fetch(`${base}/v1/workspaces`);
    expect(res.status).toBe(401);
    const bad = await fetch(`${base}/v1/workspaces`, { headers: { authorization: 'Bearer not-a-real-token' } });
    expect(bad.status).toBe(401);
  });

  it('rejects foreign Origins and non-loopback Host headers', async () => {
    const evilOrigin = await fetch(`${base}/v1/health`, { headers: { origin: 'http://evil.example' } });
    expect(evilOrigin.status).toBe(403);
    const evilHost = await rawRequest({ method: 'GET', path: '/v1/health', headers: { Host: 'evil.example' } });
    expect(evilHost.status).toBe(403);
    const okHost = await rawRequest({ method: 'GET', path: '/v1/health', headers: { Host: `127.0.0.1:${daemon.port}` } });
    expect(okHost.status).toBe(200);
  });

  it('pairs once with the pairing code and issues an HttpOnly SameSite=Strict cookie', async () => {
    const wrong = await fetch(`${base}/v1/auth/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ code: 'WRONGCODE' }),
    });
    expect(wrong.status).toBe(401);

    const res = await fetch(`${base}/v1/auth/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ code: daemon.pairingCode }),
    });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('os_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    const cookie = setCookie.split(';')[0];
    webCookie = cookie;

    // Reusing the same one-time code fails.
    const reuse = await fetch(`${base}/v1/auth/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ code: daemon.pairingCode }),
    });
    expect(reuse.status).toBe(401);

    // Cookie auth works for reads...
    const list = await fetch(`${base}/v1/workspaces`, { headers: { cookie } });
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual([]);

    // ...but cookie-authenticated mutations require the CSRF header.
    const noCsrf = await fetch(`${base}/v1/control/resume`, { method: 'POST', headers: { cookie, origin: base } });
    expect(noCsrf.status).toBe(403);
    const withCsrf = await fetch(`${base}/v1/control/resume`, {
      method: 'POST',
      headers: { cookie, origin: base, 'x-openstudio-csrf': '1' },
    });
    expect(withCsrf.status).toBe(200);

    // Session info reflects the cookie identity.
    const session = await fetch(`${base}/v1/auth/session`, { headers: { cookie } });
    expect(((await session.json()) as { kind: string }).kind).toBe('cookie');
  });

  it('accepts the device bearer token without CSRF and protects pairing-code generation', async () => {
    const auth = { authorization: `Bearer ${daemon.deviceToken}` };
    const list = await fetch(`${base}/v1/workspaces`, { headers: auth });
    expect(list.status).toBe(200);
    const resume = await fetch(`${base}/v1/control/resume`, { method: 'POST', headers: auth });
    expect(resume.status).toBe(200);
    const unauthCode = await fetch(`${base}/v1/auth/pairing-code`);
    expect(unauthCode.status).toBe(401);
    const code = await fetch(`${base}/v1/auth/pairing-code`, { headers: auth });
    expect(code.status).toBe(200);
    const body = (await code.json()) as { code: string };
    expect(body.code).toMatch(/^[0-9A-F]{8}$/);
  });

  it('rejects unauthenticated WebSocket upgrades and streams events when authenticated', async () => {
    const unauth = await new Promise<number>((resolvePromise) => {
      const ws = new WebSocket(`ws://127.0.0.1:${daemon.port}/v1/events`);
      ws.on('unexpected-response', (_req, res) => resolvePromise(res.statusCode ?? 0));
      ws.on('open', () => resolvePromise(0));
      ws.on('error', () => resolvePromise(-1));
    });
    expect(unauth).toBe(401);

    const received: string[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${daemon.port}/v1/events?sinceSeq=0`, {
      headers: { authorization: `Bearer ${daemon.deviceToken}` },
    });
    await new Promise<void>((resolvePromise, reject) => {
      ws.on('open', () => resolvePromise());
      ws.on('error', reject);
    });
    ws.on('message', (data) => received.push(data.toString()));
    // Trigger an engine event.
    await fetch(`${base}/v1/control/resume`, { method: 'POST', headers: { authorization: `Bearer ${daemon.deviceToken}` } });
    const start = Date.now();
    while (!received.some((m) => m.includes('engine.resumed')) && Date.now() - start < 5000) {
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(received.some((m) => m.includes('engine.resumed'))).toBe(true);
    ws.close();
  });

  it('treats malformed cookies and paths as unauthorized/bad requests without crashing', async () => {
    const badCookieHttp = await rawRequest({
      method: 'GET',
      path: '/v1/workspaces',
      headers: { Cookie: 'os_session=%' },
    });
    expect(badCookieHttp.status).toBe(401);

    const badCookieWs = await new Promise<number>((resolvePromise) => {
      const ws = new WebSocket(`ws://127.0.0.1:${daemon.port}/v1/events`, { headers: { Cookie: 'os_session=%' } });
      ws.on('unexpected-response', (_req, res) => resolvePromise(res.statusCode ?? 0));
      ws.on('open', () => resolvePromise(0));
      ws.on('error', () => resolvePromise(-1));
    });
    expect([400, 401]).toContain(badCookieWs);

    const badPath = await new Promise<number>((resolvePromise) => {
      const ws = new WebSocket(`ws://127.0.0.1:${daemon.port}/v1/terminals/%ZZ`, {
        headers: { authorization: `Bearer ${daemon.deviceToken}` },
      });
      ws.on('unexpected-response', (_req, res) => resolvePromise(res.statusCode ?? 0));
      ws.on('open', () => resolvePromise(0));
      ws.on('error', () => resolvePromise(-1));
    });
    expect(badPath).toBe(400);
    const health = await fetch(`${base}/v1/health`);
    expect(health.status).toBe(200);
  });

  it('lists sessions and revokes one by its short id', async () => {
    const auth = { authorization: `Bearer ${daemon.deviceToken}` };
    const before = (await (await fetch(`${base}/v1/auth/sessions`, { headers: auth })).json()) as { id: string; kind: string }[];
    const web = before.find((s) => s.kind === 'web');
    expect(web).toBeTruthy();
    // Cookie still works before revocation.
    const pre = await fetch(`${base}/v1/workspaces`, { headers: { cookie: webCookie } });
    expect(pre.status).toBe(200);

    const del = await fetch(`${base}/v1/auth/sessions/${encodeURIComponent(web!.id)}`, { method: 'DELETE', headers: auth });
    expect(del.status).toBe(204);
    const after = (await (await fetch(`${base}/v1/auth/sessions`, { headers: auth })).json()) as { id: string }[];
    expect(after.some((s) => s.id === web!.id)).toBe(false);
    const post = await fetch(`${base}/v1/workspaces`, { headers: { cookie: webCookie } });
    expect(post.status).toBe(401);
    const unknown = await fetch(`${base}/v1/auth/sessions/does-not-exist`, { method: 'DELETE', headers: auth });
    expect(unknown.status).toBe(404);
  });
});
