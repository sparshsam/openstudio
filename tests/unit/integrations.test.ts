import { describe, expect, it } from 'vitest';
import { createGitHubClient, githubActionRequiresApproval } from '@openstudio/integration-github';
import { createVercelClient, vercelActionRequiresApproval } from '@openstudio/integration-vercel';

interface Captured {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: unknown;
}

function fakeFetch(captured: Captured[], response: unknown = { ok: true }) {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    captured.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return new Response(JSON.stringify(response), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
}

describe('github integration', () => {
  it('calls the GitHub API with bearer auth and lists pulls', async () => {
    const captured: Captured[] = [];
    const client = createGitHubClient({ token: 'ghp_test', fetchImpl: fakeFetch(captured, [{ number: 1 }]) });
    const result = await client.listPullRequests({ owner: 'sparshsam', repo: 'openstudio' });
    expect(result.ok).toBe(true);
    expect(captured[0].url).toBe('https://api.github.com/repos/sparshsam/openstudio/pulls?state=open&per_page=20');
    expect(captured[0].headers.authorization).toBe('Bearer ghp_test');
    expect(captured[0].headers.accept).toContain('application/vnd.github+json');
  });

  it('creates a pull request and comment with POST bodies', async () => {
    const captured: Captured[] = [];
    const client = createGitHubClient({ token: 't', fetchImpl: fakeFetch(captured) });
    await client.createPullRequest({ owner: 'o', repo: 'r', title: 'T', body: 'B', head: 'feature', base: 'main' });
    expect(captured[0].method).toBe('POST');
    expect(captured[0].body).toMatchObject({ title: 'T', head: 'feature', base: 'main' });
    await client.comment({ owner: 'o', repo: 'r', issueNumber: 5, body: 'hi' });
    expect(captured[1].url).toContain('/issues/5/comments');
  });

  it('refuses to call without a token', async () => {
    const captured: Captured[] = [];
    const client = createGitHubClient({ token: '', fetchImpl: fakeFetch(captured) });
    const result = await client.listPullRequests({ owner: 'o', repo: 'r' });
    expect(result.ok).toBe(false);
    expect(captured).toHaveLength(0);
  });

  it('marks mutating actions as approval-requiring', () => {
    expect(githubActionRequiresApproval('push')).toBe(true);
    expect(githubActionRequiresApproval('create_pull_request')).toBe(true);
    expect(githubActionRequiresApproval('list_pulls')).toBe(false);
  });
});

describe('vercel integration', () => {
  it('calls Vercel API with bearer auth and teamId', async () => {
    const captured: Captured[] = [];
    const client = createVercelClient({ token: 'v_tok', teamId: 'team_1', fetchImpl: fakeFetch(captured, { deployments: [] }) });
    const result = await client.listDeployments({ projectId: 'prj_1' });
    expect(result.ok).toBe(true);
    expect(captured[0].url).toContain('https://api.vercel.com/v6/deployments?');
    expect(captured[0].url).toContain('teamId=team_1');
    expect(captured[0].headers.authorization).toBe('Bearer v_tok');
  });

  it('triggers a deployment with POST and marks mutating actions approval-gated', async () => {
    const captured: Captured[] = [];
    const client = createVercelClient({ token: 'v', fetchImpl: fakeFetch(captured) });
    await client.triggerDeploy({ name: 'site', target: 'production' });
    expect(captured[0].method).toBe('POST');
    expect(captured[0].url).toContain('/v13/deployments');
    expect(vercelActionRequiresApproval('deploy')).toBe(true);
    expect(vercelActionRequiresApproval('rollback')).toBe(true);
    expect(vercelActionRequiresApproval('promote')).toBe(true);
    expect(vercelActionRequiresApproval('list_deployments')).toBe(false);
  });

  it('returns an error result without a token and does not call fetch', async () => {
    const captured: Captured[] = [];
    const client = createVercelClient({ token: '', fetchImpl: fakeFetch(captured) });
    const res = await client.listProjects();
    expect(res.ok).toBe(false);
    expect(captured).toHaveLength(0);
  });
});
