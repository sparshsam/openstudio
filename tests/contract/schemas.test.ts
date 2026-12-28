import { describe, expect, it } from 'vitest';
import { Value } from '@sinclair/typebox/value';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CONTRACT_VERSION,
  EVENT_TYPES,
  EventEnvelopeSchema,
  AgentSchema,
  TaskSchema,
  RunSchema,
  ApprovalSchema,
  PolicySchema,
  PolicyRuleSchema,
  BudgetSchema,
  AdapterEventSchema,
  ProblemSchema,
  validate,
  makeEvent,
  createId,
  SANDBOX_TIERS,
  RUN_STATUSES,
} from '@openstudio/contracts';

describe('contracts', () => {
  it('exposes version 1', () => {
    expect(CONTRACT_VERSION).toBe('1');
  });

  it('validates a well-formed event envelope and rejects a bad contract id', () => {
    const env = makeEvent('engine.halted', { reason: 'operator' }, { seq: 1, ts: '2026-12-28T00:00:00.000Z' });
    expect(Value.Check(EventEnvelopeSchema, env)).toBe(true);
    expect(validate(EventEnvelopeSchema, env)).toBe(true);
    expect(validate(EventEnvelopeSchema, { ...env, contract: 'openstudio.event/2' })).toBe(false);
    expect(validate(EventEnvelopeSchema, { contract: 'openstudio.event/1', seq: -1, ts: 'x', type: 'a', data: {} })).toBe(false);
  });

  it('validates Agent, Task and Run schemas', () => {
    const now = '2026-12-28T00:00:00.000Z';
    const agent = {
      id: createId(),
      name: 'Implementer',
      roleTemplate: 'implementer',
      instructions: 'Work carefully.',
      adapterId: 'claude-code',
      permissionPolicyId: 'pol_default',
      workspaceIds: [],
      status: 'idle',
      createdAt: now,
    };
    expect(validate(AgentSchema, agent)).toBe(true);
    expect(validate(AgentSchema, { ...agent, status: 'flying' })).toBe(false);

    const task = {
      id: createId(),
      workspaceId: createId(),
      title: 'Add feature',
      description: 'Do the thing',
      status: 'backlog',
      priority: 1,
      dependsOn: [],
      createdBy: 'human',
      createdAt: now,
      updatedAt: now,
    };
    expect(validate(TaskSchema, task)).toBe(true);
    expect(validate(TaskSchema, { ...task, priority: 'high' })).toBe(false);

    const run = {
      id: createId(),
      taskId: task.id,
      agentId: agent.id,
      sessionId: createId(),
      workspaceId: task.workspaceId,
      branch: 'openstudio/task-1',
      worktreePath: '/tmp/wt',
      baseRef: 'main',
      status: 'queued',
      sandboxTier: 'linux-namespaces',
      mode: 'managed',
      startedAt: now,
      costUsd: 0,
      inputTokens: 0,
      outputTokens: 0,
      usageSource: 'unavailable',
    };
    expect(validate(RunSchema, run)).toBe(true);
    expect(validate(RunSchema, { ...run, sandboxTier: 'magic' })).toBe(false);
  });

  it('validates approval, policy rule precedence shapes and budget', () => {
    const approval = {
      id: createId(),
      actionType: 'command',
      request: { argv: ['rm', '-rf', 'x'] },
      risk: 'high',
      summary: 'Delete files',
      status: 'pending',
      createdAt: '2026-12-28T00:00:00.000Z',
    };
    expect(validate(ApprovalSchema, approval)).toBe(true);

    const rule = { match: { kind: 'command', argv0: ['git'], subcommand: ['push'] }, action: 'ask' };
    expect(validate(PolicyRuleSchema, rule)).toBe(true);
    expect(validate(PolicyRuleSchema, { ...rule, action: 'maybe' })).toBe(false);

    const policy = { id: 'p', name: 'Default', scope: 'global', rules: [rule], createdAt: '2026-12-28T00:00:00.000Z' };
    expect(validate(PolicySchema, policy)).toBe(true);

    const budget = { id: 'b', scope: 'global', window: 'month', limitUsd: 100, actionOnBreach: 'stop', createdAt: '2026-12-28T00:00:00.000Z' };
    expect(validate(BudgetSchema, budget)).toBe(true);
    expect(validate(BudgetSchema, { ...budget, limitUsd: -1 })).toBe(false);
  });

  it('validates adapter events and problem responses', () => {
    expect(validate(AdapterEventSchema, { type: 'usage', inputTokens: 10, outputTokens: 5, source: 'adapter_reported' })).toBe(true);
    expect(validate(AdapterEventSchema, { type: 'completed', summary: 'done' })).toBe(true);
    expect(validate(AdapterEventSchema, { type: 'bogus' })).toBe(false);
    expect(validate(ProblemSchema, { type: 'about:blank', title: 'Unauthorized', status: 401 })).toBe(true);
  });

  it('exposes stable enums and the OpenAPI document', () => {
    expect(SANDBOX_TIERS).toContain('none');
    expect(RUN_STATUSES).toContain('budget_stopped');
    expect(EVENT_TYPES).toContain('engine.halted');
    expect(EVENT_TYPES).toContain('approval.requested');
    const yaml = readFileSync(resolve('src/contracts/openapi/openstudio-v1.yaml'), 'utf8');
    expect(yaml).toContain('/v1/control/halt');
    expect(yaml).toContain('/v1/approvals/{id}/decide');
    expect(yaml).toContain('/v1/auth/pair');
    for (const path of ['/v1/state', '/v1/version', '/v1/auth/pairing-code', '/v1/auth/sessions', '/v1/pricing', '/v1/runs/{id}/recover', '/v1/runs/{id}/snapshot-commit', '/v1/runs/{id}/diff', '/v1/sessions/{id}/terminal', '/v1/bridge/{tool}']) {
      expect(yaml).toContain(path);
    }
  });
});
