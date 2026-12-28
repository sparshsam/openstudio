import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import WebSocket from 'ws';
import { startDaemon, type DaemonHandle } from '@openstudio/daemon';
import { makeRepo } from '../fixtures/engine-harness.ts';

let root: string;
let daemon: DaemonHandle;
let base: string;
let repo: string;
let headers: Record<string, string>;

beforeAll(async () => {
  process.env.OPENSTUDIO_STOP_GRACE_MS = '120';
  process.env.OPENSTUDIO_FIXTURE_BEHAVIOR = 'commit';
  root = mkdtempSync(join(tmpdir(), 'os-api-'));
  repo = makeRepo(root);
  daemon = await startDaemon({
    dataDir: join(root, 'data'),
    port: 0,
    vaultPassphrase: 'test-passphrase-1234',
    enableFixture: true,
  });
  base = `http://127.0.0.1:${daemon.port}`;
  headers = { authorization: `Bearer ${daemon.deviceToken}`, 'content-type': 'application/json' };
});

afterAll(async () => {
  await daemon?.stop();
  delete process.env.OPENSTUDIO_FIXTURE_BEHAVIOR;
  rmSync(root, { recursive: true, force: true });
});

async function api<T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, data: (text ? JSON.parse(text) : undefined) as T };
}

async function waitForRun(runId: string, status: string, timeoutMs = 20000): Promise<any> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { data } = await api('GET', `/v1/runs/${runId}`);
    if (data.status === status) return data;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`run ${runId} did not reach ${status}`);
}

describe('OpenStudio HTTP API end-to-end with the fixture adapter', () => {
  it('runs the full flow: workspace → agent → task → run → review → ledger', async () => {
    const ws = await api('POST', '/v1/workspaces', { repoPath: repo, name: 'demo' });
    expect(ws.status).toBe(200);
    expect(ws.data.name).toBe('demo');
    if (daemon.sandbox.tier === 'none') {
      const optIn = await api('PATCH', `/v1/workspaces/${ws.data.id}`, { allowUnsandboxed: true });
      expect(optIn.status).toBe(200);
    }
    const agent = await api('POST', '/v1/agents', {
      name: 'Builder',
      roleTemplate: 'implementer',
      adapterId: 'fixture',
      workspaceIds: [ws.data.id],
    });
    expect(agent.status).toBe(200);
    expect(agent.data.permissionPolicyId).toBeTruthy();
    const task = await api('POST', '/v1/tasks', {
      workspaceId: ws.data.id,
      title: 'Ship fixture change',
      description: 'Write and commit the fixture file',
      assigneeAgentId: agent.data.id,
    });
    expect(task.status).toBe(200);
    const run = await api('POST', '/v1/runs', { taskId: task.data.id });
    expect(run.status).toBe(200);
    const done = await waitForRun(run.data.id, 'completed');
    expect(done.commits).toBe(1);
    expect(done.summary).toContain('fixture');

    const taskAfter = await api('GET', `/v1/tasks/${task.data.id}`);
    expect(taskAfter.data.status).toBe('review');

    const diff = await api('GET', `/v1/runs/${run.data.id}/diff`);
    expect(diff.data.branch).toBe(done.branch);
    expect(diff.data.commitsAhead).toBe(1);
    expect(diff.data.dirty).toBe(false);

    const terminal = await api('GET', `/v1/sessions/${run.data.sessionId}/terminal`);
    expect(terminal.data.history).toContain('fixture: committed the change');

    const ledger = await api('GET', '/v1/ledger');
    expect(ledger.data).toHaveLength(1);
    expect(ledger.data[0].costUsd).toBe(0.25);
    const summary = await api('GET', '/v1/ledger/summary');
    expect(summary.data.totalCostUsd).toBe(0.25);

    const events = await api('GET', '/v1/state');
    expect(events.data.sandbox.tier).toBe(daemon.sandbox.tier);
    expect(events.data.activeRuns).toBe(0);
  }, 30000);

  it('streams events over the authenticated WebSocket and supports halt/resume', async () => {
    const received: string[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${daemon.port}/v1/events?topics=run,engine`, {
      headers: { authorization: `Bearer ${daemon.deviceToken}` },
    });
    await new Promise<void>((res, rej) => {
      ws.on('open', () => res());
      ws.on('error', rej);
    });
    ws.on('message', (d) => received.push(d.toString()));

    const halt = await api('POST', '/v1/control/halt', { reason: 'api test' });
    expect(halt.data.halted).toBe(true);
    const state = await api('GET', '/v1/control/state');
    expect(state.data.halted).toBe(true);
    const resumes = await api('POST', '/v1/control/resume');
    expect(resumes.data.halted).toBe(false);

    const start = Date.now();
    while (!received.some((m) => m.includes('engine.halted')) && Date.now() - start < 5000) {
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(received.some((m) => m.includes('engine.halted'))).toBe(true);
    expect(received.some((m) => m.includes('engine.resumed'))).toBe(true);
    ws.close();
  }, 15000);

  it('lists adapters and probes them, and exposes sandbox state', async () => {
    const adapters = await api('GET', '/v1/adapters');
    const ids = (adapters.data as { id: string }[]).map((a) => a.id);
    expect(ids).toContain('claude-code');
    expect(ids).toContain('hermes');
    expect(ids).toContain('codex');
    expect(ids).toContain('fixture');
    const probe = await api('POST', '/v1/adapters/fixture/probe');
    expect(probe.data.probe.installed).toBe(true);
    const state = await api('GET', '/v1/state');
    expect(state.data.sandbox.tier).toBe(daemon.sandbox.tier);
    expect(typeof state.data.sandbox.reason).toBe('string');
  });

  it('handles vault metadata (write-only secrets) and providers', async () => {
    const lockedBefore = await api('GET', '/v1/state');
    expect(lockedBefore.data.vaultLocked).toBe(false);
    const set = await api('PUT', '/v1/vault/secrets/github.token', { value: 'ghp_supersecret_value_9876' });
    expect(set.status).toBe(200);
    expect(set.data.last4).toBe('9876');
    const metas = await api('GET', '/v1/vault/secrets');
    expect(JSON.stringify(metas.data)).not.toContain('supersecret');
    expect(metas.data.some((m: { ref: string }) => m.ref === 'github.token')).toBe(true);
    const provider = await api('POST', '/v1/providers', {
      name: 'OpenRouter',
      kind: 'openrouter',
      credentialRef: 'openrouter.key',
      defaultModel: 'anthropic/claude-sonnet-4.6',
    });
    expect(provider.status).toBe(200);
    const providers = await api('GET', '/v1/providers');
    expect(providers.data).toHaveLength(1);
  });

  it('configures integrations and gates mutating actions behind approvals', async () => {
    const put = await api('PUT', '/v1/integrations/github', { credentialRef: 'github.token', config: { baseUrl: 'https://api.github.com' } });
    expect(put.data.status).toBe('configured');
    const request = await api('POST', '/v1/integrations/github/actions', {
      action: 'create_pull_request',
      params: { owner: 'o', repo: 'r', title: 't', body: 'b', head: 'h', base: 'main' },
    });
    expect(request.data.status).toBe('pending');
    expect(request.data.approvalId).toBeTruthy();
    const approval = await api('GET', `/v1/approvals/${request.data.approvalId}`);
    expect(approval.data.actionType).toBe('integration');
    // Deny so no external network call is made.
    const decided = await api('POST', `/v1/approvals/${request.data.approvalId}/decide`, { decision: 'deny' });
    expect(decided.data.status).toBe('denied');
  });

  it('exports and imports user data with validation and explicit conflict policy', async () => {
    const exported = await api('POST', '/v1/export');
    expect(existsSync(join(exported.data.dirPath, 'data.json'))).toBe(true);
    const data = JSON.parse(readFileSync(join(exported.data.dirPath, 'data.json'), 'utf8'));
    expect(data.schemaVersion).toBe(1);
    expect(data.data.workspaces.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(data)).not.toContain('supersecret');
    // Non-empty target requires an explicit mode.
    const noMode = await api('POST', '/v1/import', { dirPath: exported.data.dirPath });
    expect(noMode.status).toBe(409);
    expect(noMode.data.code).toBe('import_conflict');
    // Invalid entity payloads are rejected before anything is written.
    const badDir = join(root, 'bad-export');
    mkdirSync(badDir, { recursive: true });
    writeFileSync(join(badDir, 'data.json'), JSON.stringify({ schemaVersion: 1, data: { workspaces: [{ id: 'x' }] } }));
    const bad = await api('POST', '/v1/import', { dirPath: badDir, mode: 'merge' });
    expect(bad.status).toBe(400);
    expect(bad.data.code).toBe('invalid_import');
    const imported = await api('POST', '/v1/import', { dirPath: exported.data.dirPath, mode: 'merge' });
    expect(imported.status).toBe(200);
    expect(imported.data.imported.workspaces).toBeGreaterThanOrEqual(1);
  });

  it('exposes the editable pricing table', async () => {
    const put = await api('PUT', '/v1/pricing', { pricing: { default: { inputPerMillion: 1, outputPerMillion: 2 } } });
    expect(put.status).toBe(200);
    const got = await api('GET', '/v1/pricing');
    expect(got.data.default).toEqual({ inputPerMillion: 1, outputPerMillion: 2 });
  });

  it('serves the CLI against the running daemon', async () => {
    const execFileAsync = promisify(execFile);
    const { stdout: out } = await execFileAsync(
      process.execPath,
      [resolve('bin/openstudio.mjs'), 'status', '--data-dir', join(root, 'data')],
      { env: { ...process.env, OPENSTUDIO_DEVICE_TOKEN: daemon.deviceToken } },
    );
    expect(out).toContain('OpenStudio daemon');
    expect(out).toContain('running');
    const { stdout: help } = await execFileAsync(process.execPath, [resolve('bin/openstudio.mjs'), '--help']);
    expect(help).toContain('start [--port');
  }, 20000);
});
