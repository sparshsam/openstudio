import type { PolicyRule } from '@openstudio/contracts';

export type PolicyAction = 'allow' | 'ask' | 'deny';

export interface ProposedAction {
  kind: PolicyRule['match']['kind'];
  argv?: string[];
  path?: string;
  outsideWorktree?: boolean;
  op?: string;
  action?: string;
  host?: string;
  amountUsd?: number;
}

function basename(cmd: string): string {
  const normalized = cmd.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

export function matchesRule(rule: PolicyRule, action: ProposedAction): boolean {
  const m = rule.match;
  if (m.kind !== action.kind) return false;
  switch (action.kind) {
    case 'command': {
      const argv = action.argv ?? [];
      const base = basename(argv[0] ?? '');
      if (m.argv0?.length) {
        const allowed = m.argv0.map((v) => basename(v));
        if (!allowed.includes(base)) return false;
      }
      if (m.subcommand?.length) {
        if (!m.subcommand.includes(argv[1] ?? '')) return false;
      }
      if (m.matchAny !== undefined && m.matchAny !== '*') {
        if (base !== basename(m.matchAny)) return false;
      }
      return true;
    }
    case 'path_write': {
      if (m.outside?.includes('worktree') && !action.outsideWorktree) return false;
      return true;
    }
    case 'git': {
      if (m.op?.length && !m.op.includes(action.op ?? '')) return false;
      return true;
    }
    case 'integration': {
      if (m.action?.length && !m.action.includes(action.action ?? '')) return false;
      return true;
    }
    case 'network': {
      if (m.host?.length && !m.host.includes(action.host ?? '')) return false;
      return true;
    }
    default:
      return true;
  }
}

/**
 * Classifies an action against an ordered rule set:
 *   1. Any matching `deny` rule wins.
 *   2. Otherwise the first matching rule's action applies (so specific allow rules
 *      listed before a catch-all ask are honoured).
 *   3. Unmatched actions default to `ask` (fail closed).
 */
export function classifyAction(rules: PolicyRule[], action: ProposedAction): PolicyAction {
  let first: PolicyAction | null = null;
  for (const rule of rules) {
    if (!matchesRule(rule, action)) continue;
    if (rule.action === 'deny') return 'deny';
    if (first === null) first = rule.action;
  }
  return first ?? 'ask';
}
