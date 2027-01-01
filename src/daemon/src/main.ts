import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { OpenStudioError, type AgentAdapter, type EventBus, type EventEnvelope } from '@openstudio/contracts';
import { createEngine, type Engine, type Logger } from '@openstudio/engine';
import { checkIntegrity, openDatabase, runMigrations, SqliteStore, type OpenedDatabase } from '@openstudio/persistence';
import { createVault } from '@openstudio/vault';
import { createProcessHost } from '@openstudio/process-host';
import { createGitPort } from '@openstudio/git-workspace';
import { createClaudeCodeAdapter } from '@openstudio/adapters-claude-code';
import { createHermesAdapter } from '@openstudio/adapters-hermes';
import { createCodexAdapter } from '@openstudio/adapters-codex';
import { createFixtureAdapter } from '@openstudio/adapters-fixture';
import { createDeepSeekHarnessAdapter } from '@openstudio/adapters-deepseek-harness';
import { AuthService, createTransportServer, type TransportHandle } from '@openstudio/transport';
import { createIntegrationRouter } from './integration-router.ts';

export const VERSION = '0.1.2';

export interface DaemonOptions {
  dataDir?: string;
  port?: number;
  host?: string;
  vaultPassphrase?: string;
  enableFixture?: boolean;
  uiDistDir?: string;
  repoRoot?: string;
  version?: string;
}

export interface DaemonHandle {
  port: number;
  host: string;
  url: string;
  dataDir: string;
  pairingCode: string;
  pairingCodeExpiresAt: string;
  deviceToken: string;
  vaultLocked: boolean;
  sandbox: { tier: string; reason: string };
  engine: Engine;
  transport: TransportHandle;
  runtimeFile: string;
  stop(): Promise<void>;
}

class SimpleBus implements EventBus {
  private listeners = new Set<(event: EventEnvelope) => void>();
  publish(event: EventEnvelope): void {
    for (const l of this.listeners) {
      try {
        l(event);
      } catch {
        /* listener error */
      }
    }
  }
  subscribe(listener: (event: EventEnvelope) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export function resolveDataDir(override?: string): string {
  if (override) return resolve(override);
  if (process.env.OPENSTUDIO_DATA_DIR) return resolve(process.env.OPENSTUDIO_DATA_DIR);
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'OpenStudio');
  if (process.platform === 'win32') {
    return join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'OpenStudio');
  }
  const xdg = process.env.XDG_DATA_HOME;
  return xdg ? join(xdg, 'openstudio') : join(homedir(), '.local', 'share', 'openstudio');
}

export function resolveRepoRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

interface RuntimeFile {
  pid: number;
  port: number;
  host: string;
  url: string;
  startedAt: string;
  updatedAt?: string;
  version: string;
  dataDir: string;
}

function writeRuntime(runtimeFile: string, data: RuntimeFile): void {
  const tmp = `${runtimeFile}.${randomBytes(4).toString('hex')}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(tmp, runtimeFile);
}

const LOG_LEVELS: Record<string, number> = { debug: 0, info: 1, warn: 2, error: 3 };

function createLogger(levelName: string): Logger {
  const threshold = LOG_LEVELS[levelName] ?? 1;
  const log = (level: 'debug' | 'info' | 'warn' | 'error', message: string, meta?: Record<string, unknown>) => {
    if (LOG_LEVELS[level] < threshold) return;
    const suffix = meta && Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    console.error(`[openstudio:${level}] ${message}${suffix}`);
  };
  return {
    debug: (m, meta) => log('debug', m, meta),
    info: (m, meta) => log('info', m, meta),
    warn: (m, meta) => log('warn', m, meta),
    error: (m, meta) => log('error', m, meta),
  };
}

function validateEnvironment(): { logLevel: string; port?: number; haltOnStart: boolean } {
  const rawLogLevel = process.env.OPENSTUDIO_LOG_LEVEL;
  const logLevel = rawLogLevel && rawLogLevel.length > 0 ? rawLogLevel : 'info';
  if (!(logLevel in LOG_LEVELS)) {
    throw new OpenStudioError(400, 'invalid_config', `OPENSTUDIO_LOG_LEVEL must be one of debug|info|warn|error, got "${logLevel}"`);
  }
  const rawPort = process.env.OPENSTUDIO_PORT;
  let port: number | undefined;
  if (rawPort !== undefined && rawPort !== '') {
    if (!/^\d+$/.test(rawPort) || Number(rawPort) > 65535) {
      throw new OpenStudioError(400, 'invalid_config', `OPENSTUDIO_PORT must be a valid port number, got "${rawPort}"`);
    }
    port = Number(rawPort);
  }
  const rawHalt = process.env.OPENSTUDIO_HALT_ON_START;
  if (rawHalt !== undefined && !['', '0', '1'].includes(rawHalt)) {
    throw new OpenStudioError(400, 'invalid_config', `OPENSTUDIO_HALT_ON_START must be "0" or "1", got "${rawHalt}"`);
  }
  return { logLevel, ...(port !== undefined ? { port } : {}), haltOnStart: rawHalt === '1' };
}

export async function startDaemon(options: DaemonOptions = {}): Promise<DaemonHandle> {
  const env = validateEnvironment();
  const logger = createLogger(env.logLevel);
  const dataDir = resolveDataDir(options.dataDir);
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  mkdirSync(join(dataDir, 'logs'), { recursive: true });
  const repoRoot = options.repoRoot ?? resolveRepoRoot();
  const version = options.version ?? VERSION;

  // Single-instance lock (O_EXCL create; stale locks from dead processes are taken over).
  const lockFile = join(dataDir, 'daemon.lock');
  const lockPayload = JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() });
  try {
    writeFileSync(lockFile, lockPayload, { mode: 0o600, flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    let existingPid = 0;
    try {
      existingPid = Number((JSON.parse(readFileSync(lockFile, 'utf8')) as { pid?: number }).pid ?? 0);
    } catch {
      existingPid = 0;
    }
    if (existingPid && existingPid !== process.pid && isPidAlive(existingPid)) {
      throw new OpenStudioError(409, 'already_running', `OpenStudio daemon is already running (pid ${existingPid})`);
    }
    writeFileSync(lockFile, lockPayload, { mode: 0o600 });
  }

  let db: OpenedDatabase | null = null;
  let transport: TransportHandle | null = null;
  let engine: Engine | null = null;
  let heartbeat: NodeJS.Timeout | null = null;
  try {
    db = openDatabase(join(dataDir, 'openstudio.db'));
    checkIntegrity(db.db);
    runMigrations(db.db);
    const store = new SqliteStore(db.db);

    const vault = await createVault({
      dataDir,
      passphrase: options.vaultPassphrase ?? process.env.OPENSTUDIO_VAULT_PASSPHRASE,
    });

    const adapters = new Map<string, AgentAdapter>();
    adapters.set('claude-code', createClaudeCodeAdapter());
    adapters.set('hermes', createHermesAdapter());
    adapters.set('codex', createCodexAdapter());
    adapters.set('deepseek-harness', createDeepSeekHarnessAdapter());
    const fixtureEnabled = options.enableFixture ?? process.env.OPENSTUDIO_ENABLE_FIXTURE === '1';
    if (fixtureEnabled) {
      adapters.set('fixture', createFixtureAdapter({ behavior: process.env.OPENSTUDIO_FIXTURE_BEHAVIOR ?? 'complete' }));
    }

    const bus = new SimpleBus();
    const auth = new AuthService(store);

    // Device token: env > vault > newly generated (persisted when the vault is unlocked).
    let deviceToken = process.env.OPENSTUDIO_DEVICE_TOKEN ?? '';
    if (!deviceToken) {
      try {
        deviceToken = (await vault.getSecret('device_token')) ?? '';
      } catch {
        deviceToken = '';
      }
    }
    if (!deviceToken) {
      deviceToken = randomBytes(24).toString('hex');
      try {
        await vault.setSecret('device_token', deviceToken);
      } catch {
        /* vault locked — the engine persists this ephemeral token once the vault is unlocked */
      }
    }
    auth.registerStaticToken(deviceToken, 'device');

    const processHost = createProcessHost();
    const gitPort = createGitPort();
    const integration = createIntegrationRouter();

    const host = options.host ?? process.env.OPENSTUDIO_HOST ?? '127.0.0.1';
    const loopback = host === '127.0.0.1' || host === '::1' || host === 'localhost';
    if (!loopback && process.env.OPENSTUDIO_ALLOW_REMOTE !== '1') {
      throw new OpenStudioError(400, 'bad_request', 'OpenStudio refuses to bind a non-loopback address without OPENSTUDIO_ALLOW_REMOTE=1');
    }

    transport = createTransportServer({
      auth,
      dataDir,
      uiDistDir: options.uiDistDir ?? join(repoRoot, 'src', 'ui', 'dist'),
      engine: () => engine ?? undefined,
      version,
      logger,
    });
    const listenPort = options.port ?? env.port ?? 0;
    const listenResult = await transport.listen(listenPort, host);
    const apiBaseUrl = `http://127.0.0.1:${listenResult.port}`;

    {
      // Construct the engine locally and only publish it to the transport after recovery finishes,
      // so no request can start a run while startup reconciliation is still running.
      const created = createEngine({
        store,
        processHost,
        vault,
        git: gitPort,
        adapters,
        integration,
        bus,
        dataDir,
        apiBaseUrl,
        deviceToken,
        repoRoot,
        logger,
      });
      await created.recoverOnStartup();
      if (env.haltOnStart) await created.halt('OPENSTUDIO_HALT_ON_START');
      engine = created;
    }

    const pairing = auth.generatePairingCode();
    const runtimeFile = join(dataDir, 'runtime.json');
    const runtime: RuntimeFile = {
      pid: process.pid,
      port: listenResult.port,
      host,
      url: `http://${host === '::1' ? '[::1]' : host}:${listenResult.port}`,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version,
      dataDir,
    };
    writeRuntime(runtimeFile, runtime);
    heartbeat = setInterval(() => {
      try {
        runtime.updatedAt = new Date().toISOString();
        writeRuntime(runtimeFile, runtime);
      } catch {
        /* best effort */
      }
    }, 5000);
    heartbeat.unref?.();

    const caps = processHost.capabilities();
    const engineRef = engine;
    const transportRef = transport;
    const dbRef = db;
    let stopped = false;

    return {
      port: listenResult.port,
      host,
      url: runtime.url,
      dataDir,
      pairingCode: pairing.code,
      pairingCodeExpiresAt: pairing.expiresAt,
      deviceToken,
      vaultLocked: vault.isLocked(),
      sandbox: { tier: caps.sandboxTier, reason: caps.sandboxReason },
      engine: engineRef,
      transport: transportRef,
      runtimeFile,
      async stop() {
        if (stopped) return;
        stopped = true;
        if (heartbeat) clearInterval(heartbeat);
        try {
          await engineRef.shutdownActiveRuns();
        } catch {
          /* best effort */
        }
        try {
          await transportRef.close();
        } catch {
          /* best effort */
        }
        try {
          rmSync(runtimeFile, { force: true });
        } catch {
          /* ignore */
        }
        try {
          rmSync(lockFile, { force: true });
        } catch {
          /* ignore */
        }
        try {
          dbRef.close();
        } catch {
          /* ignore */
        }
      },
    };
  } catch (err) {
    if (heartbeat) clearInterval(heartbeat);
    if (transport) await transport.close().catch(() => {});
    if (db) db.close();
    rmSync(lockFile, { force: true });
    throw err;
  }
}
