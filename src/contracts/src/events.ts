import { EVENT_CONTRACT } from './version.ts';
import type { EventEnvelope } from './schemas.ts';

export const EVENT_TYPES = [
  'workspace.created',
  'workspace.updated',
  'workspace.removed',
  'agent.created',
  'agent.updated',
  'agent.archived',
  'agent.message',
  'task.created',
  'task.updated',
  'task.completed',
  'task.cancelled',
  'run.queued',
  'run.started',
  'run.output',
  'run.status',
  'run.completed',
  'run.failed',
  'run.cancelled',
  'run.halted',
  'run.needs_commit',
  'run.needs_attention',
  'run.interrupted',
  'run.budget_stopped',
  'session.started',
  'session.output',
  'session.ended',
  'session.interrupted',
  'session.recovered',
  'terminal.data',
  'approval.requested',
  'approval.decided',
  'approval.expired',
  'ledger.entry',
  'budget.threshold',
  'budget.crossed',
  'knowledge.created',
  'knowledge.updated',
  'knowledge.deleted',
  'context.bundle_created',
  'integration.updated',
  'integration.action',
  'vault.secret_set',
  'vault.secret_deleted',
  'vault.unlocked',
  'engine.halted',
  'engine.resumed',
  'recovery.completed',
  'adapter.probed',
  'sandbox.opt_in',
  'workstation.updated',
  'layout.updated',
  'snapshot.commit',
  'agent.activity',
  'data.imported',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export interface EventActorContext {
  seq?: number;
  ts?: string;
  sessionId?: string;
  runId?: string;
  taskId?: string;
  agentId?: string;
  workspaceId?: string;
}

/** Builds an event envelope. `seq` is assigned by the persistence layer when omitted. */
export function makeEvent(
  type: EventType | string,
  data: Record<string, unknown>,
  ctx: EventActorContext = {},
): EventEnvelope {
  const env: EventEnvelope = {
    contract: EVENT_CONTRACT,
    seq: ctx.seq ?? 0,
    ts: ctx.ts ?? new Date().toISOString(),
    type,
    data,
  };
  if (ctx.sessionId) env.sessionId = ctx.sessionId;
  if (ctx.runId) env.runId = ctx.runId;
  if (ctx.taskId) env.taskId = ctx.taskId;
  if (ctx.agentId) env.agentId = ctx.agentId;
  if (ctx.workspaceId) env.workspaceId = ctx.workspaceId;
  return env;
}
