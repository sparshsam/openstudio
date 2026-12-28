import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createProcessHost } from '@openstudio/process-host';
import { createGitPort } from '@openstudio/git-workspace';
import { createVault } from '@openstudio/vault';
import { createClaudeCodeAdapter } from '@openstudio/adapters-claude-code';
import { createHermesAdapter } from '@openstudio/adapters-hermes';
import { createCodexAdapter } from '@openstudio/adapters-codex';
import { resolveDataDir, startDaemon, VERSION } from '@openstudio/daemon';

const HELP = `OpenStudio ${VERSION} — local-first operating environment for an AI-native studio

Usage: openstudio <command> [options]

Daemon & system
  start [--port <n>] [--host <addr>] [--data-dir <path>] [--fixture]
  status                       Show daemon state (halted, active runs, sandbox tier, vault)
  doctor                       Check Node, sandbox, keychain, git and agent CLIs
  pair                         Print the local URL and a fresh one-time pairing code
  halt [--reason "<text>"]     Emergency stop: halt all runs and kill process trees
  resume                       Clear the halt state
  unlock [--passphrase <p>]    Unlock or initialize the encrypted vault

Workspace data
  workspaces                   List registered workspaces
  agents                       List agents and their status
  tasks                        List tasks
  runs                         List runs
  approvals                    List pending approvals
  adapters                     Probe adapters (claude-code, hermes, codex, fixture)
  stop <runId>                 Stop a run and kill its process tree
  export                       Export user data to a portable directory
  import <directory>           Import a previously exported directory
  version                      Print version
  help                         Show this help

Environment: OPENSTUDIO_DATA_DIR, OPENSTUDIO_PORT, OPENSTUDIO_VAULT_PASSPHRASE, OPENSTUDIO_DEVICE_TOKEN.
The daemon binds loopback only; the hosted website never connects to it. No telemetry.`;

interface Parsed {
  args: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): Parsed {
  const args: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > 0) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        flags[a.slice(2)] = argv[++i];
      } else {
        flags[a.slice(2)] = true;
      }
    } else if (a === '-h') {
      flags.help = true;
    } else {
      args.push(a);
    }
  }
  return { args, flags };
}

interface RuntimeInfo {
  pid: number;
  port: number;
  host: string;
  url: string;
  version?: string;
  dataDir?: string;
}

function readRuntime(dataDir: string): RuntimeInfo {
  const file = join(dataDir, 'runtime.json');
  if (!existsSync(file)) {
    throw new Error(`OpenStudio daemon is not running (no runtime file in ${dataDir}). Start it with: openstudio start`);
  }
  return JSON.parse(readFileSync(file, 'utf8')) as RuntimeInfo;
}

async function resolveToken(dataDir: string): Promise<string> {
  if (process.env.OPENSTUDIO_DEVICE_TOKEN) return process.env.OPENSTUDIO_DEVICE_TOKEN;
  const vaultPath = join(dataDir, 'vault.json');
  if (existsSync(vaultPath)) {
    try {
      const passphrase = process.env.OPENSTUDIO_VAULT_PASSPHRASE;
      const vault = await createVault({ dataDir, ...(passphrase ? { passphrase } : {}) });
      if (!vault.isLocked()) {
        const token = await vault.getSecret('device_token');
        if (token) return token;
      }
    } catch {
      /* fall through */
    }
  }
  throw new Error(
    'No CLI token available. Set OPENSTUDIO_DEVICE_TOKEN, or start the daemon with OPENSTUDIO_VAULT_PASSPHRASE set so the device token is stored in the unlocked vault.',
  );
}

async function api<T = unknown>(
  runtime: RuntimeInfo,
  token: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`http://127.0.0.1:${runtime.port}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: unknown = undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const err = data as { title?: string; code?: string; detail?: string } | undefined;
    throw new Error(`${method} ${path} failed (${res.status}): ${err?.title ?? text}${err?.code ? ` [${err.code}]` : ''}`);
  }
  return data as T;
}

function printTable(title: string, rows: string[]): void {
  console.log(title);
  if (!rows.length) {
    console.log('  (none)');
    return;
  }
  for (const r of rows) console.log('  ' + r);
}

export async function runCli(argv: string[]): Promise<void> {
  const { args, flags } = parseArgs(argv);
  const command = args[0] ?? 'help';
  if (flags.help && !args[0]) {
    console.log(HELP);
    return;
  }
  if (flags.help && command) {
    console.log(HELP);
    return;
  }
  const dataDir = resolveDataDir(typeof flags['data-dir'] === 'string' ? flags['data-dir'] : undefined);

  try {
    switch (command) {
      case 'help':
      case '--help':
      case '-h':
        console.log(HELP);
        return;
      case 'version':
      case '--version':
      case '-v':
        console.log(VERSION);
        return;
      case 'doctor': {
        const host = createProcessHost();
        const caps = host.capabilities();
        console.log(`OpenStudio doctor ${VERSION}`);
        console.log(`  Node:        ${process.version} (${process.platform}/${process.arch})`);
        console.log(`  Git:         ${createGitPort().version() || 'git not found'}`);
        console.log(`  Data dir:    ${dataDir}${existsSync(dataDir) ? '' : ' (not created yet)'}`);
        console.log(`  Runtime:     ${existsSync(join(dataDir, 'runtime.json')) ? 'daemon running' : 'daemon not running'}`);
        console.log(`  Sandbox:     ${caps.sandboxTier} — ${caps.sandboxReason}`);
        console.log(`  Vault:       ${existsSync(join(dataDir, 'vault.json')) ? 'initialized (unlock per daemon/UI)' : 'not initialized yet'}`);
        for (const adapter of [createClaudeCodeAdapter(), createHermesAdapter(), createCodexAdapter()]) {
          const probe = await adapter.probe();
          console.log(`  Adapter ${adapter.id}: ${probe.installed ? probe.version ?? 'installed' : 'not installed'}${probe.notes ? ' — ' + probe.notes : ''}`);
        }
        return;
      }
      case 'start': {
        const port = typeof flags.port === 'string' ? Number(flags.port) : undefined;
        const host = typeof flags.host === 'string' ? flags.host : undefined;
        const fixture = flags.fixture === true || process.env.OPENSTUDIO_ENABLE_FIXTURE === '1';
        const handle = await startDaemon({
          dataDir,
          ...(port !== undefined && Number.isFinite(port) ? { port } : {}),
          ...(host ? { host } : {}),
          enableFixture: fixture,
        });
        console.log(`OpenStudio ${VERSION} daemon running`);
        console.log(`  URL:          ${handle.url}`);
        console.log(`  Pairing code: ${handle.pairingCode}  (one-time, expires ${handle.pairingCodeExpiresAt})`);
        console.log(`  Data dir:     ${handle.dataDir}`);
        console.log(`  Sandbox:      ${handle.sandbox.tier} — ${handle.sandbox.reason}`);
        console.log(`  Vault:        ${handle.vaultLocked ? 'locked (pair in the browser and unlock in Settings, or restart with OPENSTUDIO_VAULT_PASSPHRASE)' : 'unlocked'}`);
        if (fixture) console.log('  Fixture adapter: enabled (dev/test only — no model calls)');
        console.log('  Stop with Ctrl+C. Emergency stop: openstudio halt');
        await new Promise<void>((resolveStop) => {
          let stopping = false;
          const shutdown = async (signal: string) => {
            if (stopping) return;
            stopping = true;
            console.log(`\nStopping OpenStudio daemon (${signal})…`);
            try {
              await handle.stop();
            } finally {
              resolveStop();
            }
          };
          process.once('SIGINT', () => void shutdown('SIGINT'));
          process.once('SIGTERM', () => void shutdown('SIGTERM'));
        });
        return;
      }
      case 'status': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const health = await api<{ ok: boolean; version: string; contract: string }>(runtime, token, 'GET', '/v1/health');
        const state = await api<{
          halted: boolean;
          haltReason?: string | null;
          activeRuns: number;
          sandbox: { tier: string; reason: string };
          vaultLocked: boolean;
        }>(runtime, token, 'GET', '/v1/state');
        console.log(`OpenStudio daemon v${health.version} — ${runtime.url} (pid ${runtime.pid})`);
        console.log(`  State:       ${state.halted ? `HALTED (${state.haltReason ?? 'no reason'})` : 'running'}`);
        console.log(`  Active runs: ${state.activeRuns}`);
        console.log(`  Sandbox:     ${state.sandbox.tier} — ${state.sandbox.reason}`);
        console.log(`  Vault:       ${state.vaultLocked ? 'locked' : 'unlocked'}`);
        return;
      }
      case 'pair': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const code = await api<{ code: string; expiresAt: string }>(runtime, token, 'GET', '/v1/auth/pairing-code');
        console.log(`Open ${runtime.url}`);
        console.log(`Pairing code: ${code.code}  (one-time, expires ${code.expiresAt})`);
        return;
      }
      case 'halt': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const reason = typeof flags.reason === 'string' ? flags.reason : 'Operator emergency stop';
        const res = await api<{ halted: boolean; stoppedRuns: number }>(runtime, token, 'POST', '/v1/control/halt', { reason });
        console.log(`Engine halted. Stopped runs: ${res.stoppedRuns}. Pending approvals auto-denied.`);
        return;
      }
      case 'resume': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        await api(runtime, token, 'POST', '/v1/control/resume');
        console.log('Engine resumed.');
        return;
      }
      case 'unlock': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const passphrase = typeof flags.passphrase === 'string' ? flags.passphrase : process.env.OPENSTUDIO_VAULT_PASSPHRASE;
        if (!passphrase) throw new Error('Provide --passphrase <p> or OPENSTUDIO_VAULT_PASSPHRASE');
        await api(runtime, token, 'POST', '/v1/vault/unlock', { passphrase });
        console.log('Vault unlocked.');
        return;
      }
      case 'workspaces': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const list = await api<{ id: string; name: string; repoPath: string; defaultBranch: string; allowUnsandboxed: boolean }[]>(runtime, token, 'GET', '/v1/workspaces');
        printTable('Workspaces:', list.map((w) => `${w.id}  ${w.name}  ${w.repoPath}  [${w.defaultBranch}]${w.allowUnsandboxed ? '  (unsandboxed opt-in)' : ''}`));
        return;
      }
      case 'agents': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const list = await api<{ id: string; name: string; roleTemplate: string; adapterId: string; status: string }[]>(runtime, token, 'GET', '/v1/agents');
        printTable('Agents:', list.map((a) => `${a.id}  ${a.name}  [${a.roleTemplate}/${a.adapterId}]  ${a.status}`));
        return;
      }
      case 'tasks': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const list = await api<{ id: string; title: string; status: string; assigneeAgentId?: string }[]>(runtime, token, 'GET', '/v1/tasks');
        printTable('Tasks:', list.map((t) => `${t.id}  ${t.status}  ${t.title}${t.assigneeAgentId ? `  → ${t.assigneeAgentId}` : ''}`));
        return;
      }
      case 'runs': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const list = await api<{ id: string; taskId: string; status: string; branch: string; costUsd: number }[]>(runtime, token, 'GET', '/v1/runs');
        printTable('Runs:', list.map((r) => `${r.id}  ${r.status}  ${r.branch}  $${r.costUsd.toFixed(4)}`));
        return;
      }
      case 'approvals': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const list = await api<{ id: string; summary: string; risk: string; status: string }[]>(runtime, token, 'GET', '/v1/approvals?status=pending');
        printTable('Pending approvals:', list.map((a) => `${a.id}  [${a.risk}]  ${a.summary}`));
        return;
      }
      case 'adapters': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const list = await api<{ id: string; name: string; probe: { installed: boolean; version?: string; notes?: string } }[]>(runtime, token, 'GET', '/v1/adapters');
        printTable('Adapters:', list.map((a) => `${a.id}  ${a.probe.installed ? a.probe.version ?? 'installed' : 'not installed'}${a.probe.notes ? ' — ' + a.probe.notes : ''}`));
        return;
      }
      case 'stop': {
        const runId = args[1];
        if (!runId) throw new Error('Usage: openstudio stop <runId>');
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const run = await api<{ id: string; status: string }>(runtime, token, 'POST', `/v1/runs/${encodeURIComponent(runId)}/stop`);
        console.log(`Run ${run.id}: ${run.status}`);
        return;
      }
      case 'export': {
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const res = await api<{ dirPath: string; files: string[] }>(runtime, token, 'POST', '/v1/export');
        console.log(`Exported to ${res.dirPath} (${res.files.join(', ')})`);
        return;
      }
      case 'import': {
        const dir = args[1];
        if (!dir) throw new Error('Usage: openstudio import <directory>');
        const runtime = readRuntime(dataDir);
        const token = await resolveToken(dataDir);
        const res = await api<{ imported: Record<string, number> }>(runtime, token, 'POST', '/v1/import', { dirPath: dir });
        console.log('Imported: ' + JSON.stringify(res.imported));
        return;
      }
      default:
        console.error(`Unknown command: ${command}\n`);
        console.log(HELP);
        process.exitCode = 1;
    }
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    process.exitCode = 1;
  }
}
