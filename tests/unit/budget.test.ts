import { describe, expect, it } from 'vitest';
import { evaluateBudgets, spentForBudget } from '@openstudio/engine';
import type { Budget, LedgerEntry } from '@openstudio/contracts';

const now = Date.parse('2026-12-28T12:00:00.000Z');
const entry = (costUsd: number, ts: string, extra: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: Math.random().toString(36),
  agentId: 'a1',
  workspaceId: 'w1',
  inputTokens: 100,
  outputTokens: 50,
  costUsd,
  source: 'adapter_reported',
  ts,
  ...extra,
});
const budget = (b: Partial<Budget>): Budget => ({
  id: 'b1',
  scope: 'global',
  window: 'month',
  limitUsd: 10,
  actionOnBreach: 'stop',
  createdAt: '2026-12-28T00:00:00.000Z',
  ...b,
});

describe('budgets', () => {
  it('sums global spend within the current UTC month only', () => {
    const entries = [
      entry(3, '2026-12-28T01:00:00.000Z'),
      entry(4, '2026-12-02T01:00:00.000Z'),
      entry(9, '2026-11-30T23:59:00.000Z'),
    ];
    expect(spentForBudget(entries, budget({ window: 'month' }), now)).toBe(7);
  });

  it('scopes by agent, workspace and run', () => {
    const entries = [
      entry(2, '2026-12-28T01:00:00.000Z', { agentId: 'a1', workspaceId: 'w1', runId: 'r1' }),
      entry(5, '2026-12-28T01:00:00.000Z', { agentId: 'a2', workspaceId: 'w1', runId: 'r2' }),
      entry(1, '2026-12-28T01:00:00.000Z', { agentId: 'a1', workspaceId: 'w2' }),
    ];
    expect(spentForBudget(entries, budget({ scope: 'agent', scopeId: 'a1' }), now)).toBe(3);
    expect(spentForBudget(entries, budget({ scope: 'workspace', scopeId: 'w1' }), now)).toBe(7);
    expect(spentForBudget(entries, budget({ scope: 'run', window: 'run', limitUsd: 2 }), now, { runId: 'r1' })).toBe(2);
  });

  it('reports threshold at 80% and breach at or over the limit', () => {
    const entries = [entry(8.5, '2026-12-28T01:00:00.000Z')];
    const threshold = evaluateBudgets({
      entries,
      budgets: [budget({ limitUsd: 10 })],
      now,
      context: {},
    });
    expect(threshold.level).toBe('threshold');
    expect(threshold.thresholds).toHaveLength(1);
    expect(threshold.breached).toHaveLength(0);

    const breach = evaluateBudgets({
      entries: [entry(10.2, '2026-12-28T01:00:00.000Z')],
      budgets: [budget({ limitUsd: 10 })],
      now,
      context: {},
    });
    expect(breach.level).toBe('breach');
    expect(breach.breached).toHaveLength(1);
  });

  it('does not breach a zero limit with zero spend, but breaches once spend occurs', () => {
    const b = budget({ limitUsd: 0 });
    expect(evaluateBudgets({ entries: [], budgets: [b], now, context: {} }).level).toBe('ok');
    expect(evaluateBudgets({ entries: [entry(0.01, '2026-12-28T01:00:00Z')], budgets: [b], now, context: {} }).level).toBe('breach');
  });

  it('treats blank-scope agent/workspace budgets as applying to every agent/workspace', () => {
    const entries = [
      entry(2, '2026-12-28T01:00:00.000Z', { agentId: 'a1', workspaceId: 'w1' }),
      entry(5, '2026-12-28T01:00:00.000Z', { agentId: 'a2', workspaceId: 'w2' }),
    ];
    const agentBudget = budget({ scope: 'agent', window: 'day', limitUsd: 20 });
    expect(spentForBudget(entries, agentBudget, now, { agentId: 'a1' })).toBe(2);
    const workspaceBudget = budget({ scope: 'workspace', window: 'day', limitUsd: 20 });
    expect(spentForBudget(entries, workspaceBudget, now, { workspaceId: 'w2' })).toBe(5);
    const evalRes = evaluateBudgets({ entries, budgets: [agentBudget], now, context: { agentId: 'a2' } });
    expect(evalRes.spent[agentBudget.id]).toBe(5);
  });

  it('uses rolling 24h for day window', () => {
    const entries = [entry(4, '2026-12-27T13:00:00.000Z'), entry(2, '2026-12-27T10:00:00.000Z')];
    expect(spentForBudget(entries, budget({ window: 'day' }), now)).toBe(4);
  });
});
