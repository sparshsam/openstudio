import { createGitHubClient } from '@openstudio/integration-github';
import { createVercelClient } from '@openstudio/integration-vercel';
import type { IntegrationActionResult, IntegrationPort } from '@openstudio/contracts';

/** Routes engine integration actions to the GitHub/Vercel clients. Tokens come from the vault per call. */
export function createIntegrationRouter(): IntegrationPort {
  return {
    async execute(request): Promise<IntegrationActionResult> {
      const config = (request.config ?? {}) as Record<string, unknown>;
      const baseUrl = typeof config.baseUrl === 'string' ? config.baseUrl : undefined;
      const token = request.token ?? '';
      if (request.kind === 'github') {
        const client = createGitHubClient({ token, baseUrl });
        const p = request.params;
        switch (request.action) {
          case 'list_pulls':
            return client.listPullRequests({ owner: String(p.owner ?? ''), repo: String(p.repo ?? '') });
          case 'create_pull_request':
            return client.createPullRequest({
              owner: String(p.owner ?? ''),
              repo: String(p.repo ?? ''),
              title: String(p.title ?? ''),
              body: String(p.body ?? ''),
              head: String(p.head ?? ''),
              base: String(p.base ?? 'main'),
            });
          case 'comment':
            return client.comment({
              owner: String(p.owner ?? ''),
              repo: String(p.repo ?? ''),
              issueNumber: Number(p.issueNumber ?? 0),
              body: String(p.body ?? ''),
            });
          case 'push':
            return client.push({
              worktreePath: String(p.worktreePath ?? ''),
              ...(typeof p.remote === 'string' ? { remote: p.remote } : {}),
              ...(typeof p.branch === 'string' ? { branch: p.branch } : {}),
            });
          default:
            return { ok: false, error: `Unknown GitHub action: ${request.action}` };
        }
      }
      if (request.kind === 'vercel') {
        const client = createVercelClient({
          token,
          baseUrl,
          ...(typeof config.teamId === 'string' ? { teamId: config.teamId } : {}),
        });
        const p = request.params;
        switch (request.action) {
          case 'list_projects':
            return client.listProjects();
          case 'list_deployments':
            return client.listDeployments(
              typeof p.projectId === 'string' ? { projectId: p.projectId } : undefined,
            );
          case 'deploy':
            return client.triggerDeploy(p as { name: string });
          case 'rollback':
            return client.rollback({ projectId: String(p.projectId ?? ''), deploymentId: String(p.deploymentId ?? '') });
          case 'promote':
            return client.promote({ projectId: String(p.projectId ?? ''), deploymentId: String(p.deploymentId ?? '') });
          default:
            return { ok: false, error: `Unknown Vercel action: ${request.action}` };
        }
      }
      return { ok: false, error: `Unknown integration: ${String(request.kind)}` };
    },
  };
}
