import type { Budget, LedgerEntry } from '@openstudio/contracts';

export interface BudgetContext {
  runId?: string;
  taskId?: string;
  agentId?: string;
  workspaceId?: string;
}

function inWindow(entry: LedgerEntry, window: Budget['window'], now: number, context: BudgetContext): boolean {
  const ts = Date.parse(entry.ts);
  switch (window) {
    case 'run':
      return !!context.runId && entry.runId === context.runId;
    case 'day':
      return ts >= now - 24 * 60 * 60 * 1000 && ts <= now;
    case 'month': {
      const d = new Date(now);
      const e = new Date(ts);
      return e.getUTCFullYear() === d.getUTCFullYear() && e.getUTCMonth() === d.getUTCMonth();
    }
    case 'total':
    default:
      return true;
  }
}

function matchesScope(entry: LedgerEntry, budget: Budget, context: BudgetContext): boolean {
  switch (budget.scope) {
    case 'global':
      return true;
    case 'agent':
      if (budget.scopeId) return entry.agentId === budget.scopeId;
      return context.agentId ? entry.agentId === context.agentId : true;
    case 'workspace':
      if (budget.scopeId) return entry.workspaceId === budget.scopeId;
      return context.workspaceId ? entry.workspaceId === context.workspaceId : true;
    case 'task':
      if (!budget.scopeId) return context.taskId ? entry.taskId === context.taskId : true;
      return entry.taskId === budget.scopeId;
    case 'run':
      return !!context.runId && entry.runId === context.runId;
    default:
      return false;
  }
}

function budgetApplies(budget: Budget, context: BudgetContext): boolean {
  switch (budget.scope) {
    case 'global':
      return true;
    case 'agent':
      return !!context.agentId && (!budget.scopeId || budget.scopeId === context.agentId);
    case 'workspace':
      return !!context.workspaceId && (!budget.scopeId || budget.scopeId === context.workspaceId);
    case 'task':
      return !!context.taskId && (!budget.scopeId || budget.scopeId === context.taskId);
    case 'run':
      return !!context.runId;
    default:
      return false;
  }
}

export function spentForBudget(entries: LedgerEntry[], budget: Budget, now: number, context: BudgetContext = {}): number {
  let total = 0;
  for (const entry of entries) {
    if (!inWindow(entry, budget.window, now, context)) continue;
    if (!matchesScope(entry, budget, context)) continue;
    total += entry.costUsd;
  }
  return total;
}

export interface BudgetEvaluation {
  level: 'ok' | 'threshold' | 'breach';
  breached: Budget[];
  thresholds: Budget[];
  spent: Record<string, number>;
}

const THRESHOLD_RATIO = 0.8;

export function evaluateBudgets(input: {
  entries: LedgerEntry[];
  budgets: Budget[];
  now: number;
  context: BudgetContext;
}): BudgetEvaluation {
  const breached: Budget[] = [];
  const thresholds: Budget[] = [];
  const spent: Record<string, number> = {};
  for (const budget of input.budgets) {
    if (!budgetApplies(budget, input.context)) continue;
    const used = spentForBudget(input.entries, budget, input.now, input.context);
    spent[budget.id] = used;
    const isBreached = budget.limitUsd === 0 ? used > 0 : used >= budget.limitUsd;
    if (isBreached) breached.push(budget);
    else if (budget.limitUsd > 0 && used >= budget.limitUsd * THRESHOLD_RATIO) thresholds.push(budget);
  }
  const level: BudgetEvaluation['level'] = breached.length ? 'breach' : thresholds.length ? 'threshold' : 'ok';
  return { level, breached, thresholds, spent };
}
