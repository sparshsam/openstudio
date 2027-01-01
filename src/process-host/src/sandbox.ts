import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, posix as pathPosix } from 'node:path';
import type { SandboxSpec } from '@openstudio/contracts';

const SYSTEM_RO_DIRS = ['/usr', '/bin', '/sbin', '/lib', '/lib64', '/lib32', '/etc', '/opt', '/home/linuxbrew', '/snap', '/nix'];

export function expandHome(p: string): string {
  if (p === '~') return homedir();
  if (p.startsWith('~/')) return join(homedir(), p.slice(2));
  return p;
}

/**
 * Builds the argv for launching `argv` inside a bubblewrap user namespace.
 * Only system dirs (ro), the run worktree (rw), the repo .git (rw), the harness's
 * own config paths (rw, mapped into the private home) and explicit writable paths
 * are visible. The OpenStudio data dir, vault, ~/.ssh, ~/.aws and other repos are
 * never mounted.
 */
export function buildBwrapArgs(spec: SandboxSpec, argv: string[]): string[] {
  const home = spec.homeDir ?? '/home/agent';
  const args: string[] = ['--die-with-parent', '--new-session', '--unshare-pid', '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp'];

  if (spec.allowNetwork === false) args.push('--unshare-net');

  for (const dir of SYSTEM_RO_DIRS) {
    if (existsSync(dir)) args.push('--ro-bind', dir, dir);
  }
  // Ensure the Node executable's directory is visible even if installed under $HOME (nvm/fnm/volta).
  const nodeDir = dirname(process.execPath);
  if (!SYSTEM_RO_DIRS.some((d) => nodeDir === d || nodeDir.startsWith(d + '/'))) {
    if (existsSync(nodeDir)) args.push('--ro-bind', nodeDir, nodeDir);
  }

  // Private home inside the sandbox.
  args.push('--dir', home, '--setenv', 'HOME', home);
  args.push('--setenv', 'USER', 'agent', '--setenv', 'LOGNAME', 'agent');

  // Harness config paths (e.g. ~/.claude, ~/.claude.json, ~/.hermes) bound rw into the private home.
  for (const hp of spec.harnessPaths ?? []) {
    const src = expandHome(hp);
    if (!existsSync(src)) continue;
    const dest = pathPosix.join(home, basename(src));
    args.push('--bind', src, dest);
  }

  // Git identity config (read-only) so agents can commit inside the sandbox.
  const gitconfig = join(homedir(), '.gitconfig');
  if (existsSync(gitconfig)) {
    args.push('--ro-bind', gitconfig, pathPosix.join(home, '.gitconfig'));
  }

  if (spec.worktreePath && existsSync(spec.worktreePath)) {
    args.push('--bind', spec.worktreePath, spec.worktreePath, '--chdir', spec.worktreePath);
  }
  if (spec.gitDir && existsSync(spec.gitDir)) {
    args.push('--bind', spec.gitDir, spec.gitDir);
  }
  for (const p of spec.allowedWritablePaths ?? []) {
    const abs = expandHome(p);
    if (existsSync(abs) && statSync(abs)) args.push('--bind', abs, abs);
  }
  for (const p of spec.readOnlyPaths ?? []) {
    const abs = expandHome(p);
    if (existsSync(abs)) args.push('--ro-bind', abs, pathPosix.join(home, basename(abs)));
  }
  // Host paths that must remain at their original location (Node install dir, harness binary dirs).
  for (const p of spec.readOnlyHostPaths ?? []) {
    const abs = expandHome(p);
    if (existsSync(abs)) args.push('--ro-bind', abs, abs);
  }

  args.push('--', ...argv);
  return args;
}
