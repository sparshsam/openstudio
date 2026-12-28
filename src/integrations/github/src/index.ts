import { execFileSync } from 'node:child_process';
import type { IntegrationActionResult } from '@openstudio/contracts';

export interface GitHubClientOptions {
  token: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface GitHubClient {
  listPullRequests(input: { owner: string; repo: string }): Promise<IntegrationActionResult>;
  createPullRequest(input: {
    owner: string;
    repo: string;
    title: string;
    body: string;
    head: string;
    base: string;
  }): Promise<IntegrationActionResult>;
  comment(input: { owner: string; repo: string; issueNumber: number; body: string }): Promise<IntegrationActionResult>;
  push(input: { worktreePath: string; remote?: string; branch?: string }): Promise<IntegrationActionResult>;
}

const APPROVAL_ACTIONS = new Set(['push', 'create_pull_request', 'comment']);

export function githubActionRequiresApproval(action: string): boolean {
  return APPROVAL_ACTIONS.has(action);
}

export function createGitHubClient(options: GitHubClientOptions): GitHubClient {
  const baseUrl = options.baseUrl ?? 'https://api.github.com';
  const doFetch = options.fetchImpl ?? fetch;

  async function api(method: string, path: string, body?: unknown): Promise<IntegrationActionResult> {
    if (!options.token) {
      return { ok: false, error: 'GitHub integration is not configured — add a token in Settings' };
    }
    try {
      const res = await doFetch(`${baseUrl}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${options.token}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          'user-agent': 'openstudio',
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const text = await res.text();
      let data: unknown = text;
      try {
        data = JSON.parse(text);
      } catch {
        /* keep text */
      }
      if (!res.ok) return { ok: false, error: `GitHub API ${res.status}: ${text.slice(0, 300)}` };
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: `GitHub API request failed: ${(err as Error).message}` };
    }
  }

  return {
    listPullRequests({ owner, repo }) {
      return api('GET', `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=open&per_page=20`);
    },
    createPullRequest({ owner, repo, title, body, head, base }) {
      return api('POST', `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`, {
        title,
        body,
        head,
        base,
      });
    },
    comment({ owner, repo, issueNumber, body }) {
      return api(
        'POST',
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}/comments`,
        { body },
      );
    },
    async push({ worktreePath, remote, branch }) {
      if (!options.token) {
        return { ok: false, error: 'GitHub integration is not configured — add a token in Settings' };
      }
      if (!worktreePath) return { ok: false, error: 'push requires worktreePath' };
      try {
        // Token is passed through git's env-based config (not argv) so it does not appear in `ps`.
        const basic = Buffer.from(`x-access-token:${options.token}`).toString('base64');
        const out = execFileSync('git', ['-C', worktreePath, 'push', remote ?? 'origin', branch ?? 'HEAD'], {
          encoding: 'utf8',
          timeout: 120_000,
          env: {
            ...process.env,
            GIT_TERMINAL_PROMPT: '0',
            GIT_CONFIG_COUNT: '1',
            GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
            GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return { ok: true, data: { stdout: out.trim() } };
      } catch (err) {
        const e = err as { stderr?: Buffer | string; message?: string };
        const detail = typeof e.stderr === 'string' ? e.stderr : e.stderr?.toString() ?? e.message;
        return { ok: false, error: `git push failed: ${detail}` };
      }
    },
  };
}
