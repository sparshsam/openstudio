import { spawn as spawnChild, spawnSync, execFileSync } from 'node:child_process';
import { accessSync, constants as fsConstants, existsSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import * as pty from 'node-pty';
import {
  OpenStudioError,
  type ManagedProcessHandle,
  type ProcessExitInfo,
  type ProcessHost,
  type ProcessHostCapabilities,
  type ProcessSample,
  type ProcessSpec,
} from '@openstudio/contracts';
import { buildBwrapArgs } from './sandbox.ts';

export interface ProcessHostOptions {
  bwrapPath?: string;
  platform?: NodeJS.Platform;
}

function findOnPath(cmd: string, platform: NodeJS.Platform): string | null {
  if (cmd.includes('/') || cmd.includes('\\')) {
    return isExecutable(cmd, platform) ? cmd : null;
  }
  const pathEnv = process.env.PATH ?? '';
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, cmd);
    if (isExecutable(candidate, platform)) return candidate;
    if (platform === 'win32') {
      for (const ext of ['.exe', '.cmd', '.bat']) {
        if (isExecutable(candidate + ext, platform)) return candidate + ext;
      }
    }
  }
  return null;
}

function isExecutable(path: string, platform: NodeJS.Platform): boolean {
  try {
    accessSync(path, platform === 'win32' ? fsConstants.F_OK : fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function probeBwrap(bwrapPath: string): { ok: boolean; reason: string } {
  try {
    const res = spawnSync(
      bwrapPath,
      ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp', '--die-with-parent', '/bin/true'],
      { timeout: 5000, stdio: 'ignore' },
    );
    if (res.status === 0) return { ok: true, reason: 'bwrap user namespaces available' };
    return { ok: false, reason: `bwrap probe exited ${res.status ?? 'null'}` };
  } catch (err) {
    return { ok: false, reason: `bwrap probe failed: ${(err as Error).message}` };
  }
}

function sanitizeEnv(env: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

export function createProcessHost(options: ProcessHostOptions = {}): ProcessHost {
  const platform = options.platform ?? process.platform;
  let cachedCaps: ProcessHostCapabilities | null = null;

  function capabilities(): ProcessHostCapabilities {
    if (cachedCaps) return cachedCaps;
    if (platform === 'linux') {
      const bwrapPath = options.bwrapPath ?? process.env.OPENSTUDIO_BWRAP ?? findOnPath('bwrap', platform);
      if (!bwrapPath) {
        cachedCaps = {
          pty: true,
          sandboxTier: 'none',
          sandboxReason: 'bwrap not found on PATH — install bubblewrap for sandboxed runs',
          platform,
        };
      } else {
        const probe = probeBwrap(bwrapPath);
        cachedCaps = probe.ok
          ? { pty: true, sandboxTier: 'linux-namespaces', sandboxReason: probe.reason, platform }
          : { pty: true, sandboxTier: 'none', sandboxReason: probe.reason, platform };
      }
    } else if (platform === 'darwin') {
      cachedCaps = {
        pty: true,
        sandboxTier: 'none',
        sandboxReason: 'macOS sandbox-exec tier is not implemented yet — runs require explicit unsandboxed opt-in',
        platform,
      };
    } else {
      cachedCaps = {
        pty: true,
        sandboxTier: 'none',
        sandboxReason: 'Windows AppContainer tier is not implemented yet — runs require explicit unsandboxed opt-in',
        platform,
      };
    }
    return cachedCaps;
  }

  function spawn(spec: ProcessSpec): ManagedProcessHandle {
    const caps = capabilities();
    let argv = spec.argv;
    const env = sanitizeEnv(spec.env);

    if (spec.sandbox) {
      if (spec.sandbox.tier === 'linux-namespaces') {
        if (caps.sandboxTier !== 'linux-namespaces') {
          throw new OpenStudioError(
            403,
            'sandbox_unavailable',
            `Sandboxed execution requested but unavailable: ${caps.sandboxReason}`,
          );
        }
        const bwrapPath = options.bwrapPath ?? process.env.OPENSTUDIO_BWRAP ?? findOnPath('bwrap', platform)!;
        argv = [bwrapPath, ...buildBwrapArgs(spec.sandbox, spec.argv)];
      } else if (spec.sandbox.tier === 'none') {
        if (spec.sandbox.allowUnsandboxed !== true) {
          throw new OpenStudioError(
            403,
            'sandbox_unavailable',
            'Unsandboxed execution requires explicit operator opt-in (allowUnsandboxed)',
          );
        }
      } else {
        // Other tiers are not implemented on this build; require explicit opt-in to run unsandboxed.
        if (spec.sandbox.allowUnsandboxed !== true) {
          throw new OpenStudioError(
            403,
            'sandbox_unavailable',
            `Sandbox tier ${spec.sandbox.tier} is not available on this platform — explicit opt-in required`,
          );
        }
      }
    }

    const [bin, ...args] = argv;
    if (!bin) throw new OpenStudioError(400, 'bad_request', 'Process argv must not be empty');

    if (spec.pty) {
      const term = pty.spawn(bin, args, {
        name: 'xterm-256color',
        cols: spec.pty.cols,
        rows: spec.pty.rows,
        cwd: spec.cwd,
        env: { ...env, TERM: 'xterm-256color' },
      });
      const dataListeners = new Set<(d: string) => void>();
      const exitListeners = new Set<(info: ProcessExitInfo) => void>();
      term.onData((d) => {
        for (const cb of dataListeners) cb(d);
      });
      term.onExit(({ exitCode, signal }) => {
        const info: ProcessExitInfo = { code: exitCode ?? null, signal: signal !== undefined ? String(signal) : null };
        for (const cb of exitListeners) cb(info);
      });
      return {
        pid: term.pid,
        write: (data) => term.write(data),
        resize: (cols, rows) => term.resize(Math.max(1, cols), Math.max(1, rows)),
        kill: (signal) => {
          try {
            term.kill(signal);
          } catch {
            /* already dead */
          }
        },
        onData: (cb) => {
          dataListeners.add(cb);
          return () => dataListeners.delete(cb);
        },
        onExit: (cb) => {
          exitListeners.add(cb);
          return () => exitListeners.delete(cb);
        },
      };
    }

    const child = spawnChild(bin, args, {
      cwd: spec.cwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: platform !== 'win32',
    });
    const dataListeners = new Set<(d: string) => void>();
    const exitListeners = new Set<(info: ProcessExitInfo) => void>();
    let exited = false;
    const emitData = (chunk: Buffer | string) => {
      const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      for (const cb of dataListeners) cb(text);
    };
    child.stdout?.on('data', emitData);
    child.stderr?.on('data', emitData);
    child.on('error', (err) => {
      emitData(`\n[process error] ${err.message}\n`);
    });
    child.on('exit', (code, signal) => {
      exited = true;
      const info: ProcessExitInfo = { code, signal };
      for (const cb of exitListeners) cb(info);
    });
    const pid = child.pid ?? 0;
    return {
      pid,
      write: (data) => {
        try {
          child.stdin?.write(data);
        } catch {
          /* closed */
        }
      },
      resize: () => {},
      kill: (signal) => {
        if (!pid) return;
        if (platform !== 'win32') {
          try {
            process.kill(-pid, signal ?? 'SIGTERM');
            return;
          } catch {
            /* fall through */
          }
        }
        try {
          child.kill(signal ?? 'SIGTERM');
        } catch {
          /* already dead */
        }
      },
      onData: (cb) => {
        dataListeners.add(cb);
        return () => dataListeners.delete(cb);
      },
      onExit: (cb) => {
        exitListeners.add(cb);
        if (exited) cb({ code: child.exitCode, signal: child.signalCode });
        return () => exitListeners.delete(cb);
      },
    };
  }

  function isAlive(pid: number): boolean {
    if (!pid) return false;
    try {
      process.kill(pid, 0);
      return true;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      return code === 'EPERM';
    }
  }

  async function killTree(pid: number, signal: NodeJS.Signals, opts: { graceMs?: number } = {}): Promise<void> {
    if (!pid) return;
    if (platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
      return;
    }
    const send = (sig: NodeJS.Signals) => {
      try {
        process.kill(-pid, sig);
        return true;
      } catch {
        try {
          process.kill(pid, sig);
          return true;
        } catch {
          return false;
        }
      }
    };
    send(signal);
    if (opts.graceMs && opts.graceMs > 0) {
      await new Promise((r) => setTimeout(r, opts.graceMs));
      if (isAlive(pid)) {
        send('SIGKILL');
      }
    }
  }

  function sample(pid: number): ProcessSample {
    if (platform === 'win32') return { pid, rssMb: 0, cpuPercent: 0 };
    try {
      const out = execFileSync('ps', ['-eo', 'pid=,ppid=,rss=,pcpu='], { encoding: 'utf8', timeout: 3000 });
      const rows: { pid: number; ppid: number; rssKb: number; cpu: number }[] = [];
      for (const line of out.split('\n')) {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 4) continue;
        rows.push({ pid: Number(parts[0]), ppid: Number(parts[1]), rssKb: Number(parts[2]), cpu: Number(parts[3]) });
      }
      const byParent = new Map<number, typeof rows>();
      for (const r of rows) {
        const arr = byParent.get(r.ppid) ?? [];
        arr.push(r);
        byParent.set(r.ppid, arr);
      }
      let rssKb = 0;
      let cpu = 0;
      const seen = new Set<number>();
      const queue = [pid];
      while (queue.length) {
        const cur = queue.shift()!;
        if (seen.has(cur)) continue;
        seen.add(cur);
        const row = rows.find((r) => r.pid === cur);
        if (row) {
          rssKb += row.rssKb;
          cpu += row.cpu;
        }
        for (const child of byParent.get(cur) ?? []) queue.push(child.pid);
      }
      return { pid, rssMb: Math.round((rssKb / 1024) * 10) / 10, cpuPercent: Math.round(cpu * 10) / 10 };
    } catch {
      return { pid, rssMb: 0, cpuPercent: 0 };
    }
  }

  async function which(cmd: string): Promise<string | null> {
    if (isAbsolute(cmd)) return isExecutable(cmd, platform) ? cmd : null;
    return findOnPath(cmd, platform);
  }

  return { capabilities, spawn, killTree, isAlive, sample, which };
}

export function bwrapAvailability(): boolean {
  if (process.platform !== 'linux') return false;
  const path = process.env.OPENSTUDIO_BWRAP ?? findOnPath('bwrap', process.platform);
  if (!path || !existsSync(path)) return false;
  return probeBwrap(path).ok;
}
