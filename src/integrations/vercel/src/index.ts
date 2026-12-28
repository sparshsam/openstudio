import type { IntegrationActionResult } from '@openstudio/contracts';

export interface VercelClientOptions {
  token: string;
  teamId?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface VercelClient {
  listProjects(): Promise<IntegrationActionResult>;
  listDeployments(input?: { projectId?: string }): Promise<IntegrationActionResult>;
  triggerDeploy(input: { name: string; target?: 'production' | 'preview'; [key: string]: unknown }): Promise<IntegrationActionResult>;
  rollback(input: { projectId: string; deploymentId: string }): Promise<IntegrationActionResult>;
  promote(input: { projectId: string; deploymentId: string }): Promise<IntegrationActionResult>;
}

const APPROVAL_ACTIONS = new Set(['deploy', 'rollback', 'promote']);

export function vercelActionRequiresApproval(action: string): boolean {
  return APPROVAL_ACTIONS.has(action);
}

export function createVercelClient(options: VercelClientOptions): VercelClient {
  const baseUrl = options.baseUrl ?? 'https://api.vercel.com';
  const doFetch = options.fetchImpl ?? fetch;

  function url(path: string, query: Record<string, string | undefined> = {}): string {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v) params.set(k, v);
    if (options.teamId) params.set('teamId', options.teamId);
    const qs = params.toString();
    return `${baseUrl}${path}${qs ? `?${qs}` : ''}`;
  }

  async function api(method: string, target: string, body?: unknown): Promise<IntegrationActionResult> {
    if (!options.token) {
      return { ok: false, error: 'Vercel integration is not configured — add a token in Settings' };
    }
    try {
      const res = await doFetch(target, {
        method,
        headers: {
          authorization: `Bearer ${options.token}`,
          accept: 'application/json',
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
      if (!res.ok) return { ok: false, error: `Vercel API ${res.status}: ${text.slice(0, 300)}` };
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: `Vercel API request failed: ${(err as Error).message}` };
    }
  }

  return {
    listProjects() {
      return api('GET', url('/v9/projects'));
    },
    listDeployments({ projectId } = {}) {
      return api('GET', url('/v6/deployments', { projectId }));
    },
    triggerDeploy(input) {
      return api('POST', url('/v13/deployments'), input);
    },
    rollback({ projectId, deploymentId }) {
      return api('POST', url(`/v9/projects/${encodeURIComponent(projectId)}/rollback/${encodeURIComponent(deploymentId)}`));
    },
    promote({ projectId, deploymentId }) {
      return api('POST', url(`/v9/projects/${encodeURIComponent(projectId)}/promote/${encodeURIComponent(deploymentId)}`));
    },
  };
}
