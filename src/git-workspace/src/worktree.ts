import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { OpenStudioError, type GitPort, type GitStatus, type GitWorkspaceInfo } from '@openstudio/contracts';

interface GitRunOptions {
  cwd: string;
  allowFailure?: boolean;
  env?: Record<string, string>;
}

function git(args: string[], opts: GitRunOptions): string {
  try {
    return execFileSync('git', args, {
      cwd: opts.cwd,
      encoding: 'utf8',
      timeout: 30_000,
      env: { ...process.env, ...opts.env, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (err) {
    if (opts.allowFailure) return '';
    const e = err as { stderr?: string | Buffer; message?: string };
    const detail = typeof e.stderr === 'string' ? e.stderr.trim() : e.stderr?.toString().trim() ?? e.message ?? '';
    throw new OpenStudioError(500, 'git_failed', `git ${args.join(' ')} failed: ${detail}`);
  }
}

/** Git worktree manager. Always uses argv arrays (never a shell). */
export function createGitPort(): GitPort {
  return {
    isRepo(repoPath: string): boolean {
      try {
        const out = execFileSync('git', ['-C', repoPath, 'rev-parse', '--is-inside-work-tree'], {
          encoding: 'utf8',
          timeout: 10_000,
          stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
        return out === 'true';
      } catch {
        return false;
      }
    },

    info(repoPath: string): GitWorkspaceInfo {
      const headBranch =
        git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoPath, allowFailure: true }) || 'main';
      let defaultBranch = git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], {
        cwd: repoPath,
        allowFailure: true,
      });
      if (defaultBranch.startsWith('origin/')) defaultBranch = defaultBranch.slice('origin/'.length);
      if (!defaultBranch) defaultBranch = headBranch;
      const remoteUrl = git(['remote', 'get-url', 'origin'], { cwd: repoPath, allowFailure: true }) || undefined;
      const info: GitWorkspaceInfo = { defaultBranch, headBranch };
      if (remoteUrl) info.remoteUrl = remoteUrl;
      return info;
    },

    resolveGitDir(repoPath: string): string {
      return git(['rev-parse', '--absolute-git-dir'], { cwd: repoPath });
    },

    createWorktree({ repoPath, worktreePath, branch, baseRef }): void {
      mkdirSync(dirname(worktreePath), { recursive: true });
      const branchExists = (() => {
        try {
          execFileSync('git', ['-C', repoPath, 'show-ref', '--verify', '--quiet', `refs/heads/${branch}`], {
            stdio: 'ignore',
          });
          return true;
        } catch {
          return false;
        }
      })();
      if (branchExists) {
        git(['worktree', 'add', worktreePath, branch], { cwd: repoPath });
      } else {
        git(['worktree', 'add', '-b', branch, worktreePath, baseRef], { cwd: repoPath });
      }
    },

    status(worktreePath: string, baseRef: string): GitStatus {
      const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: worktreePath, allowFailure: true });
      const porcelain = git(['status', '--porcelain'], { cwd: worktreePath, allowFailure: true });
      const countRaw = git(['rev-list', '--count', `${baseRef}..HEAD`], { cwd: worktreePath, allowFailure: true });
      const diffStat = git(['diff', '--stat', `${baseRef}...HEAD`], { cwd: worktreePath, allowFailure: true });
      return {
        branch,
        dirty: porcelain.length > 0,
        porcelain,
        commitsAhead: Number(countRaw) || 0,
        diffStat,
      };
    },

    snapshotCommit(worktreePath: string, message: string): { commit: string } {
      git(['add', '-A'], { cwd: worktreePath });
      git(
        [
          '-c',
          'user.name=OpenStudio',
          '-c',
          'user.email=openstudio@kovina.local',
          'commit',
          '-m',
          message,
        ],
        { cwd: worktreePath },
      );
      const commit = git(['rev-parse', 'HEAD'], { cwd: worktreePath });
      return { commit };
    },

    removeWorktree(repoPath: string, worktreePath: string, opts: { force?: boolean } = {}): void {
      const args = ['worktree', 'remove'];
      if (opts.force) args.push('--force');
      args.push(worktreePath);
      git(args, { cwd: repoPath });
    },

    prune(repoPath: string): void {
      git(['worktree', 'prune'], { cwd: repoPath });
    },

    version(): string {
      return git(['--version'], { cwd: process.cwd(), allowFailure: true });
    },
  };
}
