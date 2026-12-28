import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGitPort } from '@openstudio/git-workspace';

function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim();
}

describe('git workspace port', () => {
  const gitPort = createGitPort();
  const root = mkdtempSync(join(tmpdir(), 'os-git-'));
  const repo = join(root, 'repo');

  function setupRepo(): void {
    mkdirSync(repo, { recursive: true });
    git(repo, ['init', '-b', 'main']);
    writeFileSync(join(repo, 'README.md'), '# demo\n');
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-m', 'init']);
  }

  it('detects repos and reads info', () => {
    setupRepo();
    expect(gitPort.isRepo(repo)).toBe(true);
    expect(gitPort.isRepo(root)).toBe(false);
    const info = gitPort.info(repo);
    expect(info.defaultBranch).toBe('main');
    expect(info.headBranch).toBe('main');
    expect(gitPort.version()).toContain('git version');
    expect(gitPort.resolveGitDir(repo)).toContain('.git');
  });

  it('creates a worktree, reports dirty status, snapshots a commit and cleans up safely', () => {
    const worktree = join(root, 'worktrees', 'r1');
    gitPort.createWorktree({ repoPath: repo, worktreePath: worktree, branch: 'openstudio/task-1', baseRef: 'main' });
    expect(existsSync(worktree)).toBe(true);

    // Main working tree stays untouched.
    expect(gitPort.status(repo, 'main').dirty).toBe(false);

    writeFileSync(join(worktree, 'feature.txt'), 'hello\n');
    const dirty = gitPort.status(worktree, 'main');
    expect(dirty.branch).toBe('openstudio/task-1');
    expect(dirty.dirty).toBe(true);
    expect(dirty.porcelain).toContain('feature.txt');
    expect(dirty.commitsAhead).toBe(0);

    // Refuses to remove a dirty worktree unless forced.
    expect(() => gitPort.removeWorktree(repo, worktree)).toThrow();

    const { commit } = gitPort.snapshotCommit(worktree, 'chore: snapshot');
    expect(commit).toMatch(/^[0-9a-f]{7,}$/);
    const clean = gitPort.status(worktree, 'main');
    expect(clean.dirty).toBe(false);
    expect(clean.commitsAhead).toBe(1);

    // Dependent worktree stacked on the completed branch sees the commit.
    const stacked = join(root, 'worktrees', 'r2');
    gitPort.createWorktree({ repoPath: repo, worktreePath: stacked, branch: 'openstudio/task-2', baseRef: 'openstudio/task-1' });
    expect(existsSync(join(stacked, 'feature.txt'))).toBe(true);

    gitPort.removeWorktree(repo, stacked);
    gitPort.removeWorktree(repo, worktree);
    gitPort.prune(repo);
    expect(existsSync(worktree)).toBe(false);
  });

  it('cleans up temp dir', () => {
    rmSync(root, { recursive: true, force: true });
  });
});
