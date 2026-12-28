import type { Task } from '@openstudio/contracts';

export type DependencyValidation = { ok: true } | { ok: false; error: string };

/** Validates that adding `dependsOn` to `taskId` keeps the task graph acyclic and references real tasks. */
export function validateDependencies(tasks: Task[], taskId: string, dependsOn: string[]): DependencyValidation {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const dep of dependsOn) {
    if (dep === taskId) return { ok: false, error: 'A task cannot depend on itself' };
    if (!byId.has(dep)) return { ok: false, error: `Unknown dependency: ${dep}` };
  }
  // Walk existing dependency graph from each new dependency; reaching taskId means a cycle.
  const seen = new Set<string>();
  const stack = [...dependsOn];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return { ok: false, error: 'Dependency would create a cycle' };
    if (seen.has(id)) continue;
    seen.add(id);
    const t = byId.get(id);
    if (t) stack.push(...t.dependsOn);
  }
  return { ok: true };
}

/** A task is ready when its status allows execution and all dependencies are done. */
export function isTaskReady(task: Task, tasks: Task[]): boolean {
  if (!['backlog', 'ready', 'assigned'].includes(task.status)) return false;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const depId of task.dependsOn) {
    const dep = byId.get(depId);
    if (!dep) return false;
    if (dep.status !== 'done') return false;
  }
  return true;
}

/** Kahn topological order; null when the graph contains a cycle. */
export function topoOrder(tasks: Task[]): Task[] | null {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const t of tasks) {
    indegree.set(t.id, 0);
    dependents.set(t.id, []);
  }
  for (const t of tasks) {
    for (const dep of t.dependsOn) {
      if (!byId.has(dep)) continue;
      indegree.set(t.id, (indegree.get(t.id) ?? 0) + 1);
      dependents.get(dep)!.push(t.id);
    }
  }
  const queue = tasks.filter((t) => (indegree.get(t.id) ?? 0) === 0).map((t) => t.id);
  const out: Task[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    out.push(byId.get(id)!);
    for (const next of dependents.get(id) ?? []) {
      const d = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, d);
      if (d === 0) queue.push(next);
    }
  }
  return out.length === tasks.length ? out : null;
}
