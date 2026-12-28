import type { AdapterInfo, AppData, EngineState, IntegrationInfo, LedgerSummary } from './types.ts';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'x-openstudio-csrf': '1' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const problem = data as { title?: string; code?: string; detail?: string } | undefined;
    throw new ApiError(res.status, problem?.title ?? `Request failed (${res.status})`, problem?.code ?? problem?.detail);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T = unknown>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T = unknown>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T = unknown>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  del: <T = unknown>(path: string) => request<T>('DELETE', path),
};

export async function checkSession(): Promise<boolean> {
  try {
    await api.get('/v1/auth/session');
    return true;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return false;
    throw err;
  }
}

async function safe<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch {
    return fallback;
  }
}

export async function fetchAll(): Promise<AppData> {
  const [
    state,
    workspaces,
    agents,
    tasks,
    runs,
    sessions,
    approvals,
    budgets,
    policies,
    providers,
    knowledge,
    templates,
    layout,
    ledger,
    ledgerSummary,
    pricing,
    secrets,
    github,
    vercel,
  ] = await Promise.all([
    api.get<EngineState>('/v1/state'),
    api.get<AppData['workspaces']>('/v1/workspaces'),
    api.get<AppData['agents']>('/v1/agents'),
    api.get<AppData['tasks']>('/v1/tasks'),
    api.get<AppData['runs']>('/v1/runs'),
    api.get<AppData['sessions']>('/v1/sessions'),
    api.get<AppData['approvals']>('/v1/approvals'),
    api.get<AppData['budgets']>('/v1/budgets'),
    api.get<AppData['policies']>('/v1/policies'),
    api.get<AppData['providers']>('/v1/providers'),
    api.get<AppData['knowledge']>('/v1/knowledge'),
    api.get<AppData['templates']>('/v1/agent-templates'),
    api.get<AppData['layout']>('/v1/layout'),
    api.get<AppData['ledger']>('/v1/ledger'),
    api.get<LedgerSummary>('/v1/ledger/summary'),
    safe<AppData['pricing']>(api.get('/v1/pricing'), {}),
    safe<AppData['secrets']>(api.get('/v1/vault/secrets'), []),
    safe<IntegrationInfo>(api.get('/v1/integrations/github'), { kind: 'github', status: 'disabled', config: {} }),
    safe<IntegrationInfo>(api.get('/v1/integrations/vercel'), { kind: 'vercel', status: 'disabled', config: {} }),
  ]);
  return {
    state,
    workspaces,
    agents,
    tasks,
    runs,
    sessions,
    approvals,
    budgets,
    policies,
    providers,
    knowledge,
    templates,
    layout,
    ledger,
    ledgerSummary,
    pricing,
    secrets,
    github,
    vercel,
  };
}

export async function fetchAdapters(): Promise<AdapterInfo[]> {
  return api.get<AdapterInfo[]>('/v1/adapters');
}
