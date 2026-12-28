import { TERMINAL_RUN_STATUSES, type RunStatus } from '@openstudio/contracts';

const RUN_TRANSITIONS: Record<string, string[]> = {
  queued: ['preparing_worktree', 'cancelled', 'halted', 'failed'],
  preparing_worktree: ['starting', 'failed', 'cancelled', 'halted'],
  starting: ['running', 'failed', 'cancelled', 'halted'],
  running: [
    'waiting_approval',
    'completed',
    'needs_commit',
    'needs_attention',
    'failed',
    'interrupted',
    'cancelled',
    'halted',
    'budget_stopped',
  ],
  waiting_approval: ['running', 'failed', 'interrupted', 'cancelled', 'halted', 'budget_stopped', 'needs_attention'],
  completed: [],
  needs_commit: ['running', 'completed', 'cancelled', 'halted'],
  needs_attention: ['running', 'completed', 'cancelled', 'halted', 'failed'],
  failed: [],
  interrupted: ['running', 'cancelled', 'failed'],
  cancelled: [],
  halted: [],
  budget_stopped: ['running', 'cancelled'],
};

const AGENT_TRANSITIONS: Record<string, string[]> = {
  draft: ['idle', 'archived'],
  idle: ['working', 'paused', 'error', 'archived'],
  working: ['idle', 'waiting_approval', 'paused', 'stopped', 'error', 'archived'],
  waiting_approval: ['working', 'idle', 'paused', 'stopped', 'error', 'archived'],
  paused: ['idle', 'working', 'stopped', 'archived'],
  stopped: ['idle', 'archived'],
  error: ['idle', 'archived'],
  archived: [],
};

const TASK_TRANSITIONS: Record<string, string[]> = {
  backlog: ['ready', 'assigned', 'blocked', 'cancelled'],
  ready: ['assigned', 'in_progress', 'blocked', 'cancelled'],
  assigned: ['in_progress', 'ready', 'blocked', 'cancelled'],
  in_progress: ['review', 'done', 'blocked', 'failed', 'cancelled', 'assigned'],
  review: ['done', 'in_progress', 'blocked', 'cancelled'],
  blocked: ['ready', 'backlog', 'assigned', 'cancelled'],
  failed: ['backlog', 'ready', 'assigned', 'cancelled'],
  done: [],
  cancelled: [],
};

const SESSION_TRANSITIONS: Record<string, string[]> = {
  connecting: ['live', 'closed', 'interrupted'],
  live: ['detached', 'closed', 'interrupted'],
  detached: ['live', 'closed'],
  interrupted: ['live', 'closed'],
  closed: [],
};

const MAPS: Record<string, Record<string, string[]>> = {
  run: RUN_TRANSITIONS,
  agent: AGENT_TRANSITIONS,
  task: TASK_TRANSITIONS,
  session: SESSION_TRANSITIONS,
};

export type TransitionKind = keyof typeof MAPS;

export function canTransition(kind: TransitionKind, from: string, to: string): boolean {
  if (from === to) return true;
  const map = MAPS[kind];
  if (!map) return false;
  return (map[from] ?? []).includes(to);
}

const TERMINAL_RUN = new Set<string>(TERMINAL_RUN_STATUSES);

export function isTerminalRunStatus(status: RunStatus | string): boolean {
  return TERMINAL_RUN.has(status);
}
