/** Contract major version for the local REST/WS API. Breaking changes bump this. */
export const CONTRACT_VERSION = '1';

export const EVENT_CONTRACT = 'openstudio.event/1';

export const SANDBOX_TIERS = [
  'linux-namespaces',
  'macos-sandbox-exec',
  'windows-appcontainer',
  'none',
] as const;
export type SandboxTier = (typeof SANDBOX_TIERS)[number];

export const RUN_STATUSES = [
  'queued',
  'preparing_worktree',
  'starting',
  'running',
  'waiting_approval',
  'completed',
  'needs_commit',
  'needs_attention',
  'failed',
  'interrupted',
  'cancelled',
  'halted',
  'budget_stopped',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const TERMINAL_RUN_STATUSES: readonly RunStatus[] = [
  'completed',
  'needs_commit',
  'needs_attention',
  'failed',
  'interrupted',
  'cancelled',
  'halted',
  'budget_stopped',
];

export const AGENT_STATUSES = [
  'draft',
  'idle',
  'working',
  'waiting_approval',
  'paused',
  'stopped',
  'error',
  'archived',
] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number];

export const TASK_STATUSES = [
  'backlog',
  'ready',
  'assigned',
  'in_progress',
  'review',
  'done',
  'blocked',
  'failed',
  'cancelled',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const SESSION_STATUSES = ['connecting', 'live', 'detached', 'interrupted', 'closed'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const APPROVAL_STATUSES = ['pending', 'approved', 'denied', 'expired', 'auto_denied'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const ADAPTER_MODES = ['managed', 'interactive'] as const;
export type AdapterMode = (typeof ADAPTER_MODES)[number];
