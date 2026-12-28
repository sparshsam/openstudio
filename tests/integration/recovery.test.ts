import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHarness, waitFor } from '../fixtures/engine-harness.ts';
import type { Approval, Run, Session, Task } from '@openstudio/contracts';

let prevGrace: string | undefined;
beforeAll(() => {
  prevGrace = process.env.OPENSTUDIO_STOP_GRACE_MS;
  process.env.OPENSTUDIO_STOP_GRACE_MS = '120';
});
afterAll(() => {
  if (prevGrace === undefined) delete process.env.OPENSTUDIO_STOP_GRACE_MS;
  else process.env.OPENSTUDIO_STOP_GRACE_MS = prevGrace;
});

describe('crash recovery', () => {
  it('kills orphaned processes, marks active runs interrupted, auto-denies approvals and never auto-restarts', async () => {
    const h = await createHarness({ behavior: 'complete' });
    const orphan = spawn(process.execPath, ['-e', 'process.on("SIGTERM",()=>{});setInterval(()=>{},1000)'], {
      detached: true,
      stdio: 'ignore',
    });
    orphan.unref();
    try {
      const ws = await h.engine.addWorkspace({ repoPath: h.repo, name: 'demo' });
      const agent = await h.engine.createAgent({ name: 'Builder', roleTemplate: 'implementer', adapterId: 'fixture', workspaceIds: [ws.id] });
      const task = await h.engine.createTask({ workspaceId: ws.id, title: 'Interrupted task', description: '', assigneeAgentId: agent.id });
      const now = new Date().toISOString();
      const sessionId = 'sess-orphan';
      const runId = 'run-orphan';
      const worktree = join(h.dataDir, 'worktrees', ws.id, runId);
      mkdirSync(worktree, { recursive: true });
      writeFileSync(join(worktree, 'partial.txt'), 'partial work');
      const session: Session = {
        id: sessionId,
        agentId: agent.id,
        workspaceId: ws.id,
        runId,
        adapterId: 'fixture',
        mode: 'managed',
        adapterSessionHandle: 'fixture-handle-1',
        status: 'live',
        cwd: worktree,
        sandboxTier: 'linux-namespaces',
        recoveryState: 'none',
        startedAt: now,
      };
      const run: Run = {
        id: runId,
        taskId: task.id,
        agentId: agent.id,
        sessionId,
        workspaceId: ws.id,
        branch: 'openstudio/interrupted-task',
        worktreePath: worktree,
        baseRef: 'main',
        status: 'running',
        sandboxTier: 'linux-namespaces',
        mode: 'managed',
        startedAt: now,
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        usageSource: 'unavailable',
      };
      const approval: Approval = {
        id: 'approval-orphan',
        runId,
        agentId: agent.id,
        workspaceId: ws.id,
        actionType: 'command',
        request: { argv: ['npm', 'install'] },
        risk: 'medium',
        summary: 'Install dependency',
        status: 'pending',
        createdAt: now,
      };
      h.store.put('sessions', session);
      h.store.put('runs', run);
      h.store.put('approvals', approval);
      h.store.put('processes', { id: runId, pid: orphan.pid, sessionId, runId, startedAt: now });
      const activeTask = { ...task, status: 'in_progress' as const };
      h.store.put('tasks', activeTask);
      h.store.put('agents', { ...agent, status: 'working' });
      expect(h.processHost.isAlive(orphan.pid!)).toBe(true);

      const recovery = await h.engine.recoverOnStartup();
      expect(recovery.interruptedRuns).toContain(runId);
      expect(recovery.orphanPids).toContain(orphan.pid);
      await waitFor(() => h.processHost.isAlive(orphan.pid!), (alive) => !alive, 5000, 'orphan killed');

      const runAfter = h.engine.getRun(runId);
      expect(runAfter.status).toBe('interrupted');
      expect(runAfter.error).toContain('stopped unexpectedly');
      const sessionAfter = h.engine.getSession(sessionId);
      expect(sessionAfter.status).toBe('interrupted');
      expect(sessionAfter.recoveryState).toBe('recoverable');
      expect(h.engine.getTask(task.id).status).toBe('blocked');
      expect(h.engine.getApproval('approval-orphan').status).toBe('auto_denied');
      const events = h.engine.listEvents();
      expect(events.some((e) => e.type === 'recovery.completed')).toBe(true);
      expect(events.some((e) => e.type === 'run.interrupted' && e.runId === runId)).toBe(true);
      // Nothing was auto-restarted: the only run is the interrupted one.
      expect((await h.engine.listRuns()).filter((r) => r.taskId === task.id)).toHaveLength(1);

      // Recovery action: cancel.
      const cancelled = await h.engine.recoverRun(runId, 'cancel');
      expect(cancelled.status).toBe('cancelled');
      expect(h.engine.getTask(task.id).status).toBe('cancelled');
    } finally {
      try {
        process.kill(orphan.pid!, 'SIGKILL');
      } catch {
        /* already dead */
      }
      await h.close();
    }
  }, 30000);

  it('re-runs an interrupted task as a new run with a fresh worktree', async () => {
    const h = await createHarness({ behavior: 'complete' });
    try {
      const ws = await h.engine.addWorkspace({ repoPath: h.repo, name: 'demo' });
      if (h.processHost.capabilities().sandboxTier === 'none') {
        await h.engine.updateWorkspace(ws.id, { allowUnsandboxed: true });
      }
      const agent = await h.engine.createAgent({ name: 'Builder', roleTemplate: 'implementer', adapterId: 'fixture', workspaceIds: [ws.id] });
      const task: Task = await h.engine.createTask({ workspaceId: ws.id, title: 'Rerun me', description: '', assigneeAgentId: agent.id });
      const now = new Date().toISOString();
      const sessionId = 'sess-rerun';
      const runId = 'run-rerun';
      const worktree = join(h.dataDir, 'worktrees', ws.id, runId);
      mkdirSync(worktree, { recursive: true });
      h.store.put('sessions', {
        id: sessionId,
        agentId: agent.id,
        workspaceId: ws.id,
        runId,
        adapterId: 'fixture',
        mode: 'managed',
        status: 'interrupted',
        cwd: worktree,
        sandboxTier: 'linux-namespaces',
        recoveryState: 'needs_attention',
        startedAt: now,
      } satisfies Session);
      h.store.put('runs', {
        id: runId,
        taskId: task.id,
        agentId: agent.id,
        sessionId,
        workspaceId: ws.id,
        branch: 'openstudio/rerun-me-old',
        worktreePath: worktree,
        baseRef: 'main',
        status: 'interrupted',
        sandboxTier: 'linux-namespaces',
        mode: 'managed',
        startedAt: now,
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        usageSource: 'unavailable',
      } satisfies Run);
      h.store.put('tasks', { ...task, status: 'blocked' });
      h.store.put('agents', { ...agent, status: 'idle' });

      // Resume refuses: no adapter session handle on the interrupted session.
      await expect(h.engine.recoverRun(runId, 'resume')).rejects.toMatchObject({ code: 'bad_request' });

      const rerun = await h.engine.recoverRun(runId, 'rerun');
      expect(rerun.id).not.toBe(runId);
      const done = await waitFor(() => h.engine.getRun(rerun.id), (r) => r.status === 'completed', 20000, 'rerun complete');
      expect(done.status).toBe('completed');
      expect(h.engine.getRun(runId).recoveryOutcome).toBe('rerun');
      expect((await h.engine.getTask(task.id)).status).toBe('review');
    } finally {
      await h.close();
    }
  }, 30000);

  it('does not kill a process whose PID was reused by an unrelated program after a crash', async () => {
    const h = await createHarness({ behavior: 'complete' });
    const orphan = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { detached: true, stdio: 'ignore' });
    orphan.unref();
    try {
      const ws = await h.engine.addWorkspace({ repoPath: h.repo, name: 'demo' });
      const agent = await h.engine.createAgent({ name: 'Builder', roleTemplate: 'implementer', adapterId: 'fixture', workspaceIds: [ws.id] });
      const task = await h.engine.createTask({ workspaceId: ws.id, title: 'Reused PID', description: '', assigneeAgentId: agent.id });
      const now = new Date().toISOString();
      const worktree = join(h.dataDir, 'worktrees', ws.id, 'run-reused');
      mkdirSync(worktree, { recursive: true });
      h.store.put('sessions', {
        id: 'sess-reused',
        agentId: agent.id,
        workspaceId: ws.id,
        runId: 'run-reused',
        adapterId: 'fixture',
        mode: 'managed',
        status: 'live',
        cwd: worktree,
        sandboxTier: 'linux-namespaces',
        recoveryState: 'none',
        startedAt: now,
      } satisfies Session);
      h.store.put('runs', {
        id: 'run-reused',
        taskId: task.id,
        agentId: agent.id,
        sessionId: 'sess-reused',
        workspaceId: ws.id,
        branch: 'openstudio/reused',
        worktreePath: worktree,
        baseRef: 'main',
        status: 'running',
        sandboxTier: 'linux-namespaces',
        mode: 'managed',
        startedAt: now,
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        usageSource: 'unavailable',
      } satisfies Run);
      h.store.put('processes', {
        id: 'run-reused',
        pid: orphan.pid,
        sessionId: 'sess-reused',
        runId: 'run-reused',
        startedAt: now,
        startTime: 'linux:not-the-same-start-time',
      });
      const recovery = await h.engine.recoverOnStartup();
      expect(recovery.interruptedRuns).toContain('run-reused');
      expect(recovery.orphanPids).not.toContain(orphan.pid);
      expect(h.processHost.isAlive(orphan.pid!)).toBe(true);
      expect(h.store.get('processes', 'run-reused')).toBeUndefined();
      expect(h.engine.getRun('run-reused').status).toBe('interrupted');
    } finally {
      try {
        process.kill(orphan.pid!, 'SIGKILL');
      } catch {
        /* already dead */
      }
      await h.close();
    }
  }, 20000);
});
