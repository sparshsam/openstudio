import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { createHarness, waitFor, type Harness } from '../fixtures/engine-harness.ts';
import { createProcessHost } from '@openstudio/process-host';
import { OpenStudioError, type AgentAdapter } from '@openstudio/contracts';

let prevGrace: string | undefined;
beforeAll(() => {
  prevGrace = process.env.OPENSTUDIO_STOP_GRACE_MS;
  process.env.OPENSTUDIO_STOP_GRACE_MS = '120';
});
afterAll(() => {
  if (prevGrace === undefined) delete process.env.OPENSTUDIO_STOP_GRACE_MS;
  else process.env.OPENSTUDIO_STOP_GRACE_MS = prevGrace;
});

async function maybeOptIn(h: Harness, workspaceId: string) {
  if (h.processHost.capabilities().sandboxTier === 'none') {
    await h.engine.updateWorkspace(workspaceId, { allowUnsandboxed: true });
  }
}

async function setup(h: Harness, opts: { title?: string; description?: string; roleTemplate?: string; autoOptIn?: boolean } = {}) {
  const ws = await h.engine.addWorkspace({ repoPath: h.repo, name: 'demo' });
  if (opts.autoOptIn !== false) await maybeOptIn(h, ws.id);
  const agent = await h.engine.createAgent({
    name: 'Builder',
    roleTemplate: opts.roleTemplate ?? 'implementer',
    adapterId: 'fixture',
    workspaceIds: [ws.id],
  });
  const task = await h.engine.createTask({
    workspaceId: ws.id,
    title: opts.title ?? 'Fixture task',
    description: opts.description ?? 'Do the fixture work',
    assigneeAgentId: agent.id,
  });
  return { ws, agent, task };
}

describe('engine orchestration', () => {
  it('runs a fixture agent in a sandboxed worktree, commits, records usage and completes', async () => {
    const h = await createHarness({ behavior: 'commit' });
    try {
      const { ws, agent, task } = await setup(h);
      const run = await h.engine.startRun({ taskId: task.id });
      expect(run.sandboxTier).toBe(h.processHost.capabilities().sandboxTier);
      const done = await waitFor(() => h.engine.getRun(run.id), (r) => r.status === 'completed', 20000, 'run completed');
      expect(done.commits).toBe(1);
      expect(done.summary).toContain('fixture');
      expect(existsSync(done.worktreePath)).toBe(true);
      expect(existsSync(`${done.worktreePath}/fixture-change.txt`)).toBe(true);

      const taskAfter = await h.engine.getTask(task.id);
      expect(taskAfter.status).toBe('review');
      const ledger = await h.engine.listLedger();
      expect(ledger).toHaveLength(1);
      expect(ledger[0].costUsd).toBe(0.25);
      expect(ledger[0].inputTokens).toBe(120);
      expect(ledger[0].taskId).toBe(task.id);
      const summary = (await h.engine.ledgerSummary()) as { totalCostUsd: number };
      expect(summary.totalCostUsd).toBe(0.25);
      const events = h.engine.listEvents();
      expect(events.some((e) => e.type === 'run.started')).toBe(true);
      expect(events.some((e) => e.type === 'run.completed')).toBe(true);
      const session = await h.engine.getSession(run.sessionId);
      expect(session.status).toBe('closed');
      expect(session.adapterSessionHandle).toBeDefined();
      const agentAfter = (await h.engine.listAgents()).find((a) => a.id === agent.id)!;
      expect(agentAfter.status).toBe('idle');
      const activity = (await h.engine.getState()).activity as Record<string, unknown>;
      expect(activity[agent.id]).toBeUndefined();
      void ws;
    } finally {
      await h.close();
    }
  }, 30000);

  it('marks uncommitted work as needs_commit and completes only after an approved snapshot commit', async () => {
    const h = await createHarness({ behavior: 'dirty' });
    try {
      const { task } = await setup(h);
      const run = await h.engine.startRun({ taskId: task.id });
      const dirty = await waitFor(() => h.engine.getRun(run.id), (r) => r.status === 'needs_commit', 20000, 'needs_commit');
      expect((await h.engine.getTask(task.id)).status).toBe('in_progress');
      const approval = await h.engine.requestSnapshotCommit(dirty.id);
      expect(approval.actionType).toBe('snapshot_commit');
      expect(approval.status).toBe('pending');
      await h.engine.decideApproval(approval.id, { decision: 'approve' });
      const done = await h.engine.getRun(run.id);
      expect(done.status).toBe('completed');
      expect(done.commits).toBe(1);
      expect((await h.engine.getTask(task.id)).status).toBe('review');
      expect(h.engine.listEvents().some((e) => e.type === 'snapshot.commit')).toBe(true);
    } finally {
      await h.close();
    }
  }, 30000);

  it('routes harness approval requests through pending approvals (approve and deny)', async () => {
    const h = await createHarness({ behavior: 'need_approval' });
    try {
      const { task } = await setup(h);
      const run = await h.engine.startRun({ taskId: task.id });
      const pending = await waitFor(() => h.engine.listApprovals({ status: 'pending' }), (list) => list.length === 1, 15000, 'pending approval');
      expect(pending[0].actionType).toBe('command');
      expect(pending[0].request).toMatchObject({ argv: ['npm', 'install', 'lodash'] });
      await h.engine.decideApproval(pending[0].id, { decision: 'approve', note: 'ok' });
      const done = await waitFor(() => h.engine.getRun(run.id), (r) => r.status === 'completed', 20000, 'approved run complete');
      expect(done.summary).toContain('approve');
      const decided = h.engine.getApproval(pending[0].id);
      expect(decided.status).toBe('approved');
      expect(decided.decidedBy).toBe('operator');

      // Second run: deny.
      const task2 = await h.engine.createTask({
        workspaceId: task.workspaceId,
        title: 'Needs denial',
        description: 'second',
        assigneeAgentId: task.assigneeAgentId,
      });
      const run2 = await h.engine.startRun({ taskId: task2.id });
      const pending2 = await waitFor(
        () => h.engine.listApprovals({ status: 'pending' }),
        (list) => list.some((a) => a.runId === run2.id),
        15000,
        'second approval',
      );
      const approval2 = pending2.find((a) => a.runId === run2.id)!;
      await h.engine.decideApproval(approval2.id, { decision: 'deny' });
      const done2 = await waitFor(() => h.engine.getRun(run2.id), (r) => r.status === 'completed', 20000, 'denied run complete');
      expect(done2.summary).toContain('deny');
      expect(h.engine.getApproval(approval2.id).status).toBe('denied');
    } finally {
      await h.close();
    }
  }, 45000);

  it('halts: kills hung process trees, auto-denies approvals and blocks new runs until resumed', async () => {
    const h = await createHarness({ behavior: 'hang' });
    try {
      const { task } = await setup(h);
      const run = await h.engine.startRun({ taskId: task.id });
      const started = await waitFor(
        () => h.engine.listEvents({ type: 'run.started' }),
        (events) => events.some((e) => e.runId === run.id),
        10000,
        'run started',
      );
      const pid = Number(started.find((e) => e.runId === run.id)!.data.pid);
      expect(h.processHost.isAlive(pid)).toBe(true);
      const descendants =
        h.processHost.capabilities().sandboxTier === 'linux-namespaces'
          ? await waitFor(() => h.processHost.descendants(pid), (d) => d.length > 0, 5000, 'sandbox descendants discovered')
          : [];

      const result = await h.engine.halt('test halt');
      expect(result.halted).toBe(true);
      expect(result.stoppedRuns).toBe(1);
      expect(h.engine.isHalted()).toBe(true);
      expect(h.engine.getRun(run.id).status).toBe('halted');
      await waitFor(() => h.processHost.isAlive(pid), (alive) => !alive, 5000, 'pid dead after halt');
      await waitFor(
        () => [pid, ...descendants].every((p) => !h.processHost.isAlive(p)),
        (allDead) => allDead,
        5000,
        'all sandboxed tree processes dead after halt',
      );
      expect(h.engine.listEvents().some((e) => e.type === 'engine.halted')).toBe(true);

      await expect(h.engine.startRun({ taskId: task.id })).rejects.toMatchObject({ code: 'engine_halted' });

      await h.engine.resumeEngine();
      expect(h.engine.isHalted()).toBe(false);
      const rerun = await h.engine.startRun({ taskId: task.id });
      expect(rerun.status).toBe('running');
      await h.engine.stopRun(rerun.id);
      const stopped = h.engine.getRun(rerun.id);
      expect(stopped.status).toBe('cancelled');
    } finally {
      await h.close();
    }
  }, 30000);

  it('auto-denies pending approvals when halted', async () => {
    const h = await createHarness({ behavior: 'need_approval' });
    try {
      const { task } = await setup(h);
      const run = await h.engine.startRun({ taskId: task.id });
      const pending = await waitFor(() => h.engine.listApprovals({ status: 'pending' }), (l) => l.length === 1, 15000, 'pending');
      await h.engine.halt('approval test');
      expect(h.engine.getApproval(pending[0].id).status).toBe('auto_denied');
      expect(h.engine.getRun(run.id).status).toBe('halted');
    } finally {
      await h.close();
    }
  }, 30000);

  it('stops a run on budget breach and blocks further dispatch', async () => {
    const h = await createHarness({ behavior: 'usage' });
    try {
      const { task } = await setup(h);
      await h.engine.createBudget({ scope: 'global', window: 'month', limitUsd: 1, actionOnBreach: 'stop' });
      const run = await h.engine.startRun({ taskId: task.id });
      const stopped = await waitFor(() => h.engine.getRun(run.id), (r) => r.status === 'budget_stopped', 20000, 'budget stopped');
      expect(stopped.error).toContain('Budget breach');
      expect((await h.engine.listLedger()).length).toBeGreaterThanOrEqual(1);
      expect(h.engine.listEvents().some((e) => e.type === 'budget.crossed')).toBe(true);
      expect(h.engine.listEvents().some((e) => e.type === 'run.budget_stopped')).toBe(true);
      // Further dispatch is blocked by the budget pre-check.
      const task2 = await h.engine.createTask({
        workspaceId: task.workspaceId,
        title: 'Blocked by budget',
        description: 'x',
        assigneeAgentId: task.assigneeAgentId,
      });
      await expect(h.engine.startRun({ taskId: task2.id })).rejects.toMatchObject({ code: 'budget_exceeded' });
    } finally {
      await h.close();
    }
  }, 30000);

  it('requires explicit unsandboxed opt-in when no sandbox backend is available', async () => {
    const noSandboxHost = createProcessHost({ bwrapPath: '/nonexistent/bwrap' });
    expect(noSandboxHost.capabilities().sandboxTier).toBe('none');
    const h = await createHarness({ behavior: 'complete', processHost: noSandboxHost });
    try {
      const { ws, task } = await setup(h, { autoOptIn: false });
      await expect(h.engine.startRun({ taskId: task.id })).rejects.toMatchObject({ code: 'sandbox_unavailable' });

      await h.engine.updateWorkspace(ws.id, { allowUnsandboxed: true });
      const approvals = await h.engine.listApprovals();
      expect(approvals.some((a) => a.actionType === 'sandbox_opt_in' && a.status === 'approved')).toBe(true);
      expect(h.engine.listEvents().some((e) => e.type === 'sandbox.opt_in')).toBe(true);

      // Agent-level opt-in is recorded with the same audit trail.
      const direct = await h.engine.createAgent({
        name: 'Direct',
        roleTemplate: 'implementer',
        adapterId: 'fixture',
        workspaceIds: [ws.id],
        allowUnsandboxed: true,
      });
      const allApprovals = await h.engine.listApprovals();
      expect(allApprovals.some((a) => a.actionType === 'sandbox_opt_in' && a.agentId === direct.id && a.status === 'approved')).toBe(true);
      expect(h.engine.listEvents().some((e) => e.type === 'sandbox.opt_in' && e.data.agentId === direct.id)).toBe(true);

      const run = await h.engine.startRun({ taskId: task.id });
      expect(run.sandboxTier).toBe('none');
      const done = await waitFor(() => h.engine.getRun(run.id), (r) => r.status === 'completed', 20000, 'unsandboxed complete');
      expect(done.status).toBe('completed');
    } finally {
      await h.close();
    }
  }, 30000);

  it('runs parallel tasks in separate worktrees and stacks dependent branches', async () => {
    const h = await createHarness({ behavior: 'sleep:400' });
    try {
      const { ws, agent } = await setup(h);
      const a = await h.engine.createTask({ workspaceId: ws.id, title: 'Task A', description: '', assigneeAgentId: agent.id });
      const b = await h.engine.createTask({ workspaceId: ws.id, title: 'Task B', description: '', assigneeAgentId: agent.id });
      const runA = await h.engine.startRun({ taskId: a.id });
      const runB = await h.engine.startRun({ taskId: b.id });
      expect(runA.worktreePath).not.toBe(runB.worktreePath);
      expect(runA.branch).not.toBe(runB.branch);
      expect((await h.engine.getState()).activeRuns).toBe(2);
      await waitFor(() => Promise.all([h.engine.getRun(runA.id), h.engine.getRun(runB.id)]), (runs) => runs.every((r) => r.status === 'completed'), 20000, 'parallel complete');

      // Dependent task C depends on A; its run should branch from A's completed branch.
      const c = await h.engine.createTask({ workspaceId: ws.id, title: 'Task C', description: '', assigneeAgentId: agent.id, dependsOn: [a.id] });
      await h.engine.updateTask(a.id, { status: 'done' });
      const startedC = await waitFor(
        () => h.engine.listRuns(),
        (runs) => runs.some((r) => r.taskId === c.id && r.status !== 'queued'),
        10000,
        'dependent task auto-dispatched',
      );
      const runC = startedC.find((r) => r.taskId === c.id)!;
      expect(runC.baseRef).toBe(runA.branch);
      await waitFor(() => h.engine.getRun(runC.id), (r) => r.status === 'completed', 20000, 'C complete');
    } finally {
      await h.close();
    }
  }, 40000);

  it('validates task dependencies through the API', async () => {
    const h = await createHarness({ behavior: 'complete' });
    try {
      const { ws } = await setup(h);
      const t1 = await h.engine.createTask({ workspaceId: ws.id, title: 'One', description: '' });
      const t2 = await h.engine.createTask({ workspaceId: ws.id, title: 'Two', description: '', dependsOn: [t1.id] });
      await expect(h.engine.createTask({ workspaceId: ws.id, title: 'Bad', description: '', dependsOn: ['missing'] })).rejects.toThrow();
      await expect(h.engine.updateTask(t1.id, { dependsOn: [t2.id] })).rejects.toMatchObject({ code: 'bad_request' });
    } finally {
      await h.close();
    }
  }, 20000);

  it('expires pending approvals after their TTL and refuses late decisions', async () => {
    const prev = process.env.OPENSTUDIO_APPROVAL_TTL_MS;
    process.env.OPENSTUDIO_APPROVAL_TTL_MS = '120';
    const h = await createHarness({ behavior: 'dirty' });
    try {
      const { task } = await setup(h);
      const run = await h.engine.startRun({ taskId: task.id });
      const dirty = await waitFor(() => h.engine.getRun(run.id), (r) => r.status === 'needs_commit', 20000, 'needs_commit');
      const approval = await h.engine.requestSnapshotCommit(dirty.id);
      const expired = await waitFor(() => h.engine.getApproval(approval.id), (a) => a.status === 'expired', 5000, 'approval expired');
      expect(expired.status).toBe('expired');
      await expect(h.engine.decideApproval(approval.id, { decision: 'approve' })).rejects.toMatchObject({ code: 'conflict' });
      expect(h.engine.listEvents().some((e) => e.type === 'approval.expired')).toBe(true);
    } finally {
      await h.close();
      if (prev === undefined) delete process.env.OPENSTUDIO_APPROVAL_TTL_MS;
      else process.env.OPENSTUDIO_APPROVAL_TTL_MS = prev;
    }
  }, 30000);

  it('auto-denies pending approvals when a run is stopped', async () => {
    const h = await createHarness({ behavior: 'need_approval' });
    try {
      const { task } = await setup(h);
      const run = await h.engine.startRun({ taskId: task.id });
      const pending = await waitFor(() => h.engine.listApprovals({ status: 'pending' }), (l) => l.length === 1, 15000, 'pending');
      await h.engine.stopRun(run.id);
      expect(h.engine.getApproval(pending[0].id).status).toBe('auto_denied');
      expect(h.engine.getRun(run.id).status).toBe('cancelled');
    } finally {
      await h.close();
    }
  }, 30000);

  it('rejects startRun while dependencies are unfinished and auto-dispatches onto the dependency branch once done', async () => {
    const h = await createHarness({ behavior: 'complete' });
    try {
      const { ws, agent } = await setup(h);
      const a = await h.engine.createTask({ workspaceId: ws.id, title: 'Task A', description: '', assigneeAgentId: agent.id });
      const b = await h.engine.createTask({ workspaceId: ws.id, title: 'Task B', description: '', assigneeAgentId: agent.id, dependsOn: [a.id] });
      await expect(h.engine.startRun({ taskId: b.id })).rejects.toMatchObject({ code: 'dependency_not_done' });
      const runA = await h.engine.startRun({ taskId: a.id });
      await waitFor(() => h.engine.getRun(runA.id), (r) => r.status === 'completed', 20000, 'A complete');
      await h.engine.updateTask(a.id, { status: 'done' });
      const runs = await waitFor(() => h.engine.listRuns(), (list) => list.some((r) => r.taskId === b.id), 10000, 'B auto-dispatched');
      const runB = runs.find((r) => r.taskId === b.id)!;
      expect(runB.baseRef).toBe(runA.branch);
      await waitFor(() => h.engine.getRun(runB.id), (r) => r.status === 'completed', 20000, 'B complete');
    } finally {
      await h.close();
    }
  }, 40000);

  it('allows only one concurrent startRun per task while provider credentials are being resolved', async () => {
    const h = await createHarness({ behavior: 'sleep:250' });
    try {
      const ws = await h.engine.addWorkspace({ repoPath: h.repo, name: 'demo' });
      await maybeOptIn(h, ws.id);
      const provider = await h.engine.createProvider({ name: 'OR', kind: 'openrouter', credentialRef: 'prov.key' });
      await h.engine.setSecret('prov.key', 'sk-test-secret');
      const agent = await h.engine.createAgent({
        name: 'Builder',
        roleTemplate: 'implementer',
        adapterId: 'fixture',
        workspaceIds: [ws.id],
        providerProfileId: provider.id,
      });
      const task = await h.engine.createTask({ workspaceId: ws.id, title: 'Race', description: '', assigneeAgentId: agent.id });
      const results = await Promise.allSettled([h.engine.startRun({ taskId: task.id }), h.engine.startRun({ taskId: task.id })]);
      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ code: 'conflict' });
      const run = (fulfilled[0] as PromiseFulfilledResult<{ id: string }>).value;
      expect((await h.engine.listRuns()).filter((r) => r.taskId === task.id)).toHaveLength(1);
      await waitFor(() => h.engine.getRun(run.id), (r) => r.status === 'completed', 20000, 'race run complete');
    } finally {
      await h.close();
    }
  }, 40000);

  it('settles a run as failed when the adapter binary cannot be spawned', async () => {
    const missingAdapter: AgentAdapter = {
      id: 'missing',
      name: 'Missing harness',
      contractVersion: 1,
      capabilities: {
        structuredEvents: true,
        approvalBridge: 'none',
        usageReporting: false,
        sessionResume: false,
        modelSelection: false,
        providerSelection: false,
        interactivePty: false,
      },
      probe: () => ({ installed: true, version: 'missing' }),
      buildStart: () => ({ argv: ['/nonexistent/os-missing-binary'], cwd: '/tmp', env: { PATH: process.env.PATH ?? '' }, pty: null }),
      parseOutput: () => [],
      harnessPaths: () => [],
    };
    const h = await createHarness({ behavior: 'complete', extraAdapters: [missingAdapter] });
    try {
      const ws = await h.engine.addWorkspace({ repoPath: h.repo, name: 'demo' });
      await maybeOptIn(h, ws.id);
      const agent = await h.engine.createAgent({ name: 'Ghost', roleTemplate: 'implementer', adapterId: 'missing', workspaceIds: [ws.id] });
      const task = await h.engine.createTask({ workspaceId: ws.id, title: 'No binary', description: '', assigneeAgentId: agent.id });
      const run = await h.engine.startRun({ taskId: task.id });
      const failed = await waitFor(() => h.engine.getRun(run.id), (r) => r.status === 'failed', 10000, 'spawn failure settled');
      expect(failed.error).toBeTruthy();
      expect((await h.engine.getState()).activeRuns).toBe(0);
      expect((await h.engine.listAgents()).find((a) => a.id === agent.id)!.status).toBe('idle');
      expect((await h.engine.getTask(task.id)).status).toBe('failed');
    } finally {
      await h.close();
    }
  }, 20000);

  it('marks locally calculated costs as estimated and uses the editable pricing table', async () => {
    const h = await createHarness({ behavior: 'usage_tokens_only' });
    try {
      const { task } = await setup(h);
      await h.engine.setPricing({ default: { inputPerMillion: 1, outputPerMillion: 2 } });
      const run = await h.engine.startRun({ taskId: task.id });
      await waitFor(() => h.engine.getRun(run.id), (r) => r.status === 'completed', 20000, 'usage run complete');
      const ledger = await h.engine.listLedger();
      expect(ledger).toHaveLength(1);
      expect(ledger[0].costUsd).toBe(0.002);
      expect(ledger[0].source).toBe('estimated');
      expect((await h.engine.getPricing()).default.inputPerMillion).toBe(1);
    } finally {
      await h.close();
    }
  }, 30000);

  it('persists the device token into the vault when a locked vault is unlocked later', async () => {
    const h = await createHarness({ behavior: 'complete', lockedVault: true, deviceToken: 'device-token-xyz' });
    try {
      expect((await h.engine.vaultStatus()).locked).toBe(true);
      await h.engine.unlockVault('passphrase-for-test');
      expect((await h.engine.vaultStatus()).locked).toBe(false);
      expect(await h.vault.getSecret('device_token')).toBe('device-token-xyz');
    } finally {
      await h.close();
    }
  }, 15000);

  it('exposes sandbox opt-in error type and guards', async () => {
    const h = await createHarness({ behavior: 'complete' });
    try {
      await expect(h.engine.addWorkspace({ repoPath: h.dataDir })).rejects.toBeInstanceOf(OpenStudioError);
    } finally {
      await h.close();
    }
  }, 15000);
});
