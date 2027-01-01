import { describe, expect, it } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createProcessHost } from '@openstudio/process-host';
import { OpenStudioError } from '@openstudio/contracts';

const fixture = (name: string) => resolve('tests/fixtures', name);

function waitFor(condition: () => boolean, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  return new Promise((res, rej) => {
    const tick = () => {
      if (condition()) return res();
      if (Date.now() - start > timeoutMs) return rej(new Error('timeout waiting for condition'));
      setTimeout(tick, 25);
    };
    tick();
  });
}

describe('process host', () => {
  const host = createProcessHost();

  it('runs a real PTY process, echoes input and returns exit', async () => {
    let out = '';
    let exited = false;
    const handle = host.spawn({
      argv: [process.execPath, fixture('echo-agent.mjs')],
      cwd: process.cwd(),
      env: { PATH: process.env.PATH ?? '' },
      pty: { cols: 80, rows: 24 },
    });
    handle.onData((d) => (out += d));
    handle.onExit(() => (exited = true));
    // Real terminals (including Windows ConPTY) deliver Enter as CR; a bare LF does not
    // submit a line on ConPTY. Send CRLF so the fixture's newline parser works on all OSes.
    const enter = process.platform === 'win32' ? '\r\n' : '\n';
    await waitFor(() => out.includes('ready')).catch(() => {
      throw new Error(`PTY did not emit ready; output=${JSON.stringify(out)}`);
    });
    handle.write(`hello pty${enter}`);
    await waitFor(() => out.includes('echo: hello pty')).catch(() => {
      throw new Error(`PTY did not echo input; output=${JSON.stringify(out)}`);
    });
    handle.kill('SIGTERM');
    await waitFor(() => exited).catch(() => {
      throw new Error(`PTY did not exit; output=${JSON.stringify(out)}`);
    });
    expect(out).toContain('echo: hello pty');
  });

  it('runs a pipe process with stdin/stdout', async () => {
    let out = '';
    const handle = host.spawn({
      argv: [process.execPath, fixture('echo-agent.mjs')],
      cwd: process.cwd(),
      env: { PATH: process.env.PATH ?? '' },
      pty: null,
    });
    handle.onData((d) => (out += d));
    await waitFor(() => out.includes('ready'));
    handle.write('ping\n');
    await waitFor(() => out.includes('echo: ping'));
    handle.write('exit\n');
    await waitFor(() => out.includes('bye'));
    handle.kill('SIGKILL');
  });

  it('kills a process tree that ignores SIGTERM (child included)', async () => {
    let out = '';
    const handle = host.spawn({
      argv: [process.execPath, fixture('ignore-term.mjs')],
      cwd: process.cwd(),
      env: { PATH: process.env.PATH ?? '' },
      pty: null,
    });
    handle.onData((d) => (out += d));
    await waitFor(() => out.includes('child'));
    const parsed = JSON.parse(out.trim().split('\n')[0]) as { pid: number; child: number };
    expect(host.isAlive(parsed.pid)).toBe(true);
    expect(host.isAlive(parsed.child)).toBe(true);
    if (process.platform === 'win32') {
      // Windows has no POSIX signal escalation; taskkill /T /F terminates the tree immediately.
      await host.killTree(parsed.pid, 'SIGKILL');
      await waitFor(() => !host.isAlive(parsed.pid) && !host.isAlive(parsed.child));
      return;
    }
    // Graceful SIGINT/SIGTERM are ignored by the fixture; then escalate to SIGKILL.
    await host.killTree(parsed.pid, 'SIGINT');
    await host.killTree(parsed.pid, 'SIGTERM');
    await new Promise((r) => setTimeout(r, 200));
    expect(host.isAlive(parsed.pid)).toBe(true);
    await host.killTree(parsed.pid, 'SIGKILL');
    await waitFor(() => !host.isAlive(parsed.pid) && !host.isAlive(parsed.child));
  });

  it('requires explicit opt-in when the sandbox tier is none, and blocks unavailable T1', async () => {
    const caps = host.capabilities();
    const specBase = {
      argv: [process.execPath, '-e', 'process.exit(0)'],
      cwd: process.cwd(),
      env: { PATH: process.env.PATH ?? '' },
      pty: null,
    };
    // Requesting T1 on a host without it must throw.
    if (caps.sandboxTier !== 'linux-namespaces') {
      expect(() => host.spawn({ ...specBase, sandbox: { tier: 'linux-namespaces' } })).toThrow(OpenStudioError);
    }
    // T0 without explicit opt-in always throws.
    expect(() =>
      host.spawn({ ...specBase, sandbox: { tier: 'none', allowUnsandboxed: false } }),
    ).toThrowError(/sandbox/i);
    // With explicit opt-in it runs.
    const h = host.spawn({ ...specBase, sandbox: { tier: 'none', allowUnsandboxed: true } });
    await new Promise<void>((res) => h.onExit(() => res()));
  });

  it('resolves binaries and samples processes', async () => {
    expect(await host.which('node')).toBeTruthy();
    expect(await host.which('definitely-not-a-real-binary-xyz')).toBeNull();
    const sample = host.sample(process.pid);
    expect(sample.pid).toBe(process.pid);
    expect(sample.rssMb).toBeGreaterThan(0);
  });

  it('sandboxes a real process with bwrap: outside files unreadable, worktree writable', async (ctx) => {
    const caps = host.capabilities();
    if (caps.sandboxTier !== 'linux-namespaces') {
      ctx.skip('bwrap sandbox not available on this host');
      return;
    }
    const root = mkdtempSync(join(tmpdir(), 'os-sbx-'));
    try {
      const worktree = join(root, 'worktree');
      const secretDir = join(root, 'outside');
      mkdirSync(worktree, { recursive: true });
      mkdirSync(secretDir, { recursive: true });
      const marker = join(secretDir, 'marker.txt');
      writeFileSync(marker, 'TOP-SECRET-MARKER');

      const script = `
        const fs = require('node:fs');
        let read = 'blocked';
        try { const v = fs.readFileSync(process.env.MARKER, 'utf8'); read = v; } catch (e) { read = 'blocked:' + e.code; }
        let write = 'fail';
        try { fs.writeFileSync('written-by-sandbox.txt', 'ok'); write = 'ok'; } catch (e) { write = 'fail:' + e.code; }
        process.stdout.write(JSON.stringify({ read, write }) + '\\n');
      `;
      let out = '';
      const handle = host.spawn({
        argv: [process.execPath, '-e', script],
        cwd: worktree,
        env: { PATH: process.env.PATH ?? '', MARKER: marker },
        pty: null,
        sandbox: { tier: 'linux-namespaces', worktreePath: worktree, gitDir: null as unknown as string, harnessPaths: [], allowNetwork: true },
      });
      handle.onData((d) => (out += d));
      await new Promise<void>((res, rej) => {
        handle.onExit(() => res());
        setTimeout(() => rej(new Error('sandbox run timeout')), 8000);
      });
      const result = JSON.parse(out.trim()) as { read: string; write: string };
      expect(result.read).toContain('blocked');
      expect(result.write).toBe('ok');
      expect(readFileSync(marker, 'utf8')).toBe('TOP-SECRET-MARKER');
      expect(existsSync(join(worktree, 'written-by-sandbox.txt'))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('emits an exit with an error when the binary does not exist', async () => {
    const handle = host.spawn({
      argv: ['/nonexistent/os-missing-binary'],
      cwd: process.cwd(),
      env: { PATH: process.env.PATH ?? '' },
      pty: null,
    });
    const info = await new Promise<{ code: number | null; signal: string | null; error?: string }>((resolveInfo) => {
      handle.onExit((i) => resolveInfo(i));
    });
    expect(info.error).toMatch(/ENOENT|missing/i);
  });

  it('kills a sandboxed process tree (outer bwrap, inner bwrap and agent) when descendants are included', async (ctx) => {
    if (host.capabilities().sandboxTier !== 'linux-namespaces') {
      ctx.skip('bwrap sandbox not available on this host');
      return;
    }
    const root = mkdtempSync(join(tmpdir(), 'os-sbxkill-'));
    try {
      const worktree = join(root, 'wt');
      mkdirSync(worktree, { recursive: true });
      let out = '';
      const handle = host.spawn({
        argv: [process.execPath, fixture('ignore-term.mjs')],
        cwd: worktree,
        env: { PATH: process.env.PATH ?? '' },
        pty: null,
        sandbox: { tier: 'linux-namespaces', worktreePath: worktree, harnessPaths: [], readOnlyHostPaths: [resolve('tests/fixtures')] },
      });
      handle.onData((d) => (out += d));
      await waitFor(() => out.includes('child'));
      const tree = host.descendants(handle.pid);
      expect(tree.length).toBeGreaterThan(0);
      const all = [handle.pid, ...tree];
      await host.killTree(handle.pid, 'SIGKILL', { include: tree });
      await waitFor(() => all.every((p) => !host.isAlive(p)));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('binds readOnlyHostPaths inside the sandbox at their original paths', async (ctx) => {
    if (host.capabilities().sandboxTier !== 'linux-namespaces') {
      ctx.skip('bwrap sandbox not available on this host');
      return;
    }
    const root = mkdtempSync(join(tmpdir(), 'os-hostro-'));
    try {
      const worktree = join(root, 'wt');
      const tools = join(root, 'tools');
      mkdirSync(worktree, { recursive: true });
      mkdirSync(tools, { recursive: true });
      const script = join(tools, 'tool.sh');
      writeFileSync(script, '#!/bin/sh\necho tool-ok\n');
      chmodSync(script, 0o755);
      let out = '';
      const handle = host.spawn({
        argv: [
          process.execPath,
          '-e',
          "const { execFileSync } = require('node:child_process'); process.stdout.write(execFileSync(process.env.TOOL_PATH, { encoding: 'utf8' }));",
        ],
        cwd: worktree,
        env: { PATH: process.env.PATH ?? '', TOOL_PATH: script },
        pty: null,
        sandbox: { tier: 'linux-namespaces', worktreePath: worktree, harnessPaths: [], readOnlyHostPaths: [tools] },
      });
      handle.onData((d) => (out += d));
      await new Promise<void>((res, rej) => {
        handle.onExit(() => res());
        setTimeout(() => rej(new Error('timeout')), 8000);
      });
      expect(out).toContain('tool-ok');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
