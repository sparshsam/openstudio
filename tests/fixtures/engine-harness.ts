import { createServer, type Server } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, runMigrations, SqliteStore, type OpenedDatabase } from '@openstudio/persistence';
import { createVault, type Vault } from '@openstudio/vault';
import { createProcessHost } from '@openstudio/process-host';
import { createGitPort } from '@openstudio/git-workspace';
import { createFixtureAdapter } from '@openstudio/adapters-fixture';
import { createClaudeCodeAdapter } from '@openstudio/adapters-claude-code';
import { createHermesAdapter } from '@openstudio/adapters-hermes';
import { createCodexAdapter } from '@openstudio/adapters-codex';
import { createDeepSeekHarnessAdapter } from '@openstudio/adapters-deepseek-harness';
import { createEngine, OpenStudioError } from '@openstudio/engine';
import type { Engine, EventBus, ProcessHost } from '@openstudio/engine';
import type { AgentAdapter, EventEnvelope, IntegrationActionRequest, IntegrationActionResult, IntegrationPort } from '@openstudio/contracts';

export class SimpleBus implements EventBus {
  events: EventEnvelope[] = [];
  private listeners = new Set<(event: EventEnvelope) => void>();
  publish(event: EventEnvelope): void {
    this.events.push(event);
    for (const l of this.listeners) l(event);
  }
  subscribe(listener: (event: EventEnvelope) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export class FakeIntegration implements IntegrationPort {
  calls: IntegrationActionRequest[] = [];
  result: IntegrationActionResult = { ok: true, data: { mocked: true } };
  async execute(request: IntegrationActionRequest): Promise<IntegrationActionResult> {
    this.calls.push(request);
    return this.result;
  }
}

export interface HarnessOptions {
  behavior?: string;
  processHost?: ProcessHost;
  passphrase?: string;
  lockedVault?: boolean;
  deviceToken?: string;
  extraAdapters?: AgentAdapter[];
}

export interface Harness {
  engine: Engine;
  store: SqliteStore;
  db: OpenedDatabase;
  dataDir: string;
  repo: string;
  bus: SimpleBus;
  integration: FakeIntegration;
  processHost: ProcessHost;
  vault: Vault;
  apiBaseUrl: string;
  close(): Promise<void>;
}

export function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_SYSTEM: '/dev/null',
    },
  }).trim();
}

export function makeRepo(root: string): string {
  const repo = join(root, 'repo');
  mkdirSync(repo, { recursive: true });
  git(repo, ['init', '-b', 'main']);
  writeFileSync(join(repo, 'README.md'), '# demo\n');
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-m', 'init']);
  return repo;
}

export async function createHarness(options: HarnessOptions = {}): Promise<Harness> {
  const root = mkdtempSync(join(tmpdir(), 'os-engine-'));
  const dataDir = join(root, 'data');
  const repo = makeRepo(root);
  const db = openDatabase(join(root, 'openstudio.db'));
  runMigrations(db.db);
  const store = new SqliteStore(db.db);
  const vault = options.lockedVault
    ? await createVault({ dataDir, keychain: { kind: 'none', get: () => null, set: () => false } })
    : await createVault({ dataDir, passphrase: options.passphrase ?? 'test-passphrase-1234' });
  const processHost = options.processHost ?? createProcessHost();
  const gitPort = createGitPort();
  const adapters = new Map();
  adapters.set('fixture', createFixtureAdapter({ behavior: options.behavior ?? 'complete' }));
  adapters.set('claude-code', createClaudeCodeAdapter());
  adapters.set('hermes', createHermesAdapter());
  adapters.set('codex', createCodexAdapter());
  adapters.set('deepseek-harness', createDeepSeekHarnessAdapter());
  for (const extra of options.extraAdapters ?? []) adapters.set(extra.id, extra);
  const bus = new SimpleBus();
  const integration = new FakeIntegration();

  const engineRef: { current?: Engine } = {};
  const server: Server = createServer((req, res) => {
    const url = req.url ?? '';
    if (req.method === 'POST' && url.startsWith('/v1/bridge/')) {
      const tool = decodeURIComponent(url.slice('/v1/bridge/'.length));
      const auth = req.headers.authorization ?? '';
      const token = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '';
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', async () => {
        try {
          const args = body ? (JSON.parse(body) as Record<string, unknown>) : {};
          const result = await engineRef.current!.bridgeCall(token, tool, args);
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify(result));
        } catch (err) {
          const status = err instanceof OpenStudioError ? err.status : 500;
          res.writeHead(status, { 'content-type': 'application/problem+json' });
          res.end(JSON.stringify({ title: (err as Error).message, status, code: err instanceof OpenStudioError ? err.code : 'error' }));
        }
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', () => resolveListen()));
  const port = (server.address() as { port: number }).port;
  const apiBaseUrl = `http://127.0.0.1:${port}`;

  const engine = createEngine({
    store,
    processHost,
    vault,
    git: gitPort,
    adapters,
    integration,
    bus,
    dataDir,
    apiBaseUrl,
    ...(options.deviceToken ? { deviceToken: options.deviceToken } : {}),
    repoRoot: process.cwd(),
  });
  engineRef.current = engine;
  await engine.recoverOnStartup();

  return {
    engine,
    store,
    db,
    dataDir,
    repo,
    bus,
    integration,
    processHost,
    vault,
    apiBaseUrl,
    async close() {
      // Make sure no fixture agent is left running.
      try {
        const runs = await engine.listRuns();
        for (const r of runs) {
          if (!['completed', 'needs_commit', 'needs_attention', 'failed', 'interrupted', 'cancelled', 'halted', 'budget_stopped'].includes(r.status)) {
            await engine.stopRun(r.id);
          }
        }
        await new Promise((r) => setTimeout(r, 250));
      } catch {
        /* ignore */
      }
      await new Promise<void>((r) => server.close(() => r()));
      db.close();
      rmSync(root, { recursive: true, force: true });
    },
  };
}

export async function waitFor<T>(fn: () => Promise<T> | T, predicate: (value: T) => boolean, timeoutMs = 15000, label = 'condition'): Promise<T> {
  const start = Date.now();
  let last: T | undefined;
  while (Date.now() - start < timeoutMs) {
    last = await fn();
    if (predicate(last)) return last;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error(`Timed out waiting for ${label}; last=${JSON.stringify(last)}`);
}
