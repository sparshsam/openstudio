import { describe, expect, it } from 'vitest';
import { canTransition, isTerminalRunStatus } from '@openstudio/engine';
import { TERMINAL_RUN_STATUSES } from '@openstudio/contracts';

describe('state machine', () => {
  it('allows legal run transitions and rejects illegal ones', () => {
    expect(canTransition('run', 'queued', 'preparing_worktree')).toBe(true);
    expect(canTransition('run', 'running', 'completed')).toBe(true);
    expect(canTransition('run', 'running', 'needs_commit')).toBe(true);
    expect(canTransition('run', 'running', 'budget_stopped')).toBe(true);
    expect(canTransition('run', 'completed', 'running')).toBe(false);
    expect(canTransition('run', 'queued', 'completed')).toBe(false);
  });

  it('treats terminal run statuses as final', () => {
    for (const s of TERMINAL_RUN_STATUSES) expect(isTerminalRunStatus(s)).toBe(true);
    expect(isTerminalRunStatus('running')).toBe(false);
  });

  it('allows agent lifecycle transitions', () => {
    expect(canTransition('agent', 'idle', 'working')).toBe(true);
    expect(canTransition('agent', 'working', 'waiting_approval')).toBe(true);
    expect(canTransition('agent', 'waiting_approval', 'working')).toBe(true);
    expect(canTransition('agent', 'archived', 'idle')).toBe(false);
  });

  it('validates task transitions', () => {
    expect(canTransition('task', 'backlog', 'ready')).toBe(true);
    expect(canTransition('task', 'in_progress', 'review')).toBe(true);
    expect(canTransition('task', 'done', 'backlog')).toBe(false);
  });
});
