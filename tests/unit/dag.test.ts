import { describe, expect, it } from 'vitest';
import { isTaskReady, topoOrder, validateDependencies } from '@openstudio/engine';
import type { Task } from '@openstudio/contracts';

function task(id: string, dependsOn: string[] = [], status: Task['status'] = 'backlog'): Task {
  const now = '2026-12-28T00:00:00.000Z';
  return {
    id,
    workspaceId: 'w1',
    title: id,
    description: '',
    status,
    priority: 1,
    dependsOn,
    createdBy: 'human',
    createdAt: now,
    updatedAt: now,
  };
}

describe('task DAG', () => {
  it('detects direct and transitive cycles', () => {
    const tasks = [task('a'), task('b', ['a']), task('c', ['b'])];
    const direct = validateDependencies(tasks, 'a', ['c']);
    expect(direct.ok).toBe(false);
    const self = validateDependencies(tasks, 'a', ['a']);
    expect(self.ok).toBe(false);
    const missing = validateDependencies(tasks, 'd', ['nope']);
    expect(missing.ok).toBe(false);
  });

  it('accepts a valid dependency set', () => {
    const tasks = [task('a'), task('b')];
    expect(validateDependencies(tasks, 'c', ['a', 'b']).ok).toBe(true);
  });

  it('marks a task ready only when all dependencies are done', () => {
    const tasks = [task('a', [], 'done'), task('b', ['a'], 'backlog'), task('c', ['b'], 'backlog')];
    expect(isTaskReady(tasks[1], tasks)).toBe(true);
    expect(isTaskReady(tasks[2], tasks)).toBe(false);
    const blocked = task('d', ['missing'], 'backlog');
    expect(isTaskReady(blocked, tasks)).toBe(false);
  });

  it('produces a topological order and returns null on a cycle', () => {
    const order = topoOrder([task('c', ['b']), task('b', ['a']), task('a')]);
    expect(order?.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(topoOrder([task('a', ['b']), task('b', ['a'])])).toBeNull();
  });
});
