import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildBwrapArgs } from '@openstudio/process-host';

describe('bwrap argument builder', () => {
  it('isolates pid/proc/tmp, binds the worktree and git dir read-write, and never binds / root', () => {
    const root = mkdtempSync(join(tmpdir(), 'os-bwrap-'));
    try {
      const worktree = join(root, 'wt');
      const gitDir = join(root, 'repo', '.git');
      const harness = join(root, 'fakehome', '.claude');
      expect(existsSync(root)).toBe(true);
      mkdirSync(worktree, { recursive: true });
      mkdirSync(gitDir, { recursive: true });
      mkdirSync(harness, { recursive: true });
      writeFileSync(join(harness, 'config.json'), '{}');

      const args = buildBwrapArgs(
        {
          tier: 'linux-namespaces',
          worktreePath: worktree,
          gitDir,
          harnessPaths: [harness],
          allowNetwork: false,
        },
        ['node', '-v'],
      );

      expect(args).toContain('--die-with-parent');
      expect(args).toContain('--unshare-pid');
      expect(args).toContain('--unshare-net');
      expect(args).toContain('--proc');
      expect(args).toContain('--dev');
      expect(args).toContain('--tmpfs');
      // Worktree and git dir bound rw at their host paths.
      const wtIdx = args.indexOf(worktree);
      expect(wtIdx).toBeGreaterThan(0);
      expect(args[wtIdx - 1]).toBe('--bind');
      expect(args).toContain(gitDir);
      // Harness path bound under private home.
      expect(args).toContain('/home/agent/.claude');
      // No full-root bind.
      expect(args.some((a, i) => a === '--ro-bind' && args[i + 1] === '/' && args[i + 2] === '/')).toBe(false);
      // Command follows the separator.
      const sep = args.lastIndexOf('--');
      expect(args.slice(sep + 1)).toEqual(['node', '-v']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('binds readOnlyHostPaths at the same absolute path (e.g. Node/harness binary dirs)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'os-hostro-'));
    try {
      const args = buildBwrapArgs({ tier: 'linux-namespaces', readOnlyHostPaths: [dir] }, ['true']);
      const idx = args.indexOf(dir);
      expect(idx).toBeGreaterThan(0);
      expect(args[idx - 1]).toBe('--ro-bind');
      expect(args[idx + 1]).toBe(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('allows network by default and sets private HOME', () => {
    const args = buildBwrapArgs({ tier: 'linux-namespaces', allowNetwork: true }, ['true']);
    expect(args).not.toContain('--unshare-net');
    expect(args).toContain('HOME');
    const homeIdx = args.indexOf('HOME');
    expect(args[homeIdx - 1]).toBe('--setenv');
    expect(args[homeIdx + 1]).toMatch(/^\//);
  });
});
