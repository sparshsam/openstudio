// Deterministic fixture agent for tests/dev demo (OPENSTUDIO_ENABLE_FIXTURE=1 only).
// Exercises the real bridge endpoints, worktree, usage reporting and approval/stop paths
// without making any model calls.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const behavior = process.env.FIXTURE_BEHAVIOR ?? 'complete';
const apiUrl = process.env.OPENSTUDIO_API_URL ?? '';
const token = process.env.OPENSTUDIO_BRIDGE_TOKEN ?? '';

function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

async function post(tool, body) {
  if (!apiUrl || !token) throw new Error('bridge env missing');
  const res = await fetch(`${apiUrl}/v1/bridge/${tool}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body ?? {}),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`bridge ${tool} failed: ${res.status} ${text}`);
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function main() {
  emit({ type: 'session_handle', handle: `fixture-${process.env.OPENSTUDIO_RUN_ID ?? 'run'}` });
  if (behavior === 'hang') {
    emit({ type: 'assistant_message', text: 'fixture: hanging (ignores SIGTERM)' });
    writeFileSync('fixture-change.txt', 'hanging\n');
    process.on('SIGTERM', () => {});
    process.on('SIGINT', () => {});
    setInterval(() => {}, 1000);
    return;
  }

  if (behavior === 'fail') {
    emit({ type: 'error', message: 'fixture failure' });
    process.exit(1);
  }

  if (behavior === 'dirty') {
    writeFileSync('fixture-change.txt', 'uncommitted work\n');
    emit({ type: 'assistant_message', text: 'fixture: wrote changes without committing' });
    await post('task_complete', { summary: 'fixture done (uncommitted)' });
    process.exit(0);
  }

  if (behavior === 'commit') {
    writeFileSync('fixture-change.txt', 'committed work\n');
    execFileSync('git', ['add', '-A'], { cwd: process.cwd(), stdio: 'ignore' });
    execFileSync(
      'git',
      ['-c', 'user.name=Fixture Agent', '-c', 'user.email=fixture@kovina.local', 'commit', '-m', 'test: fixture agent change'],
      { cwd: process.cwd(), stdio: 'ignore' },
    );
    emit({ type: 'usage', inputTokens: 120, outputTokens: 60, costUsd: 0.25, source: 'adapter_reported' });
    emit({ type: 'assistant_message', text: 'fixture: committed the change' });
    await post('task_complete', { summary: 'fixture committed a change' });
    process.exit(0);
  }

  if (behavior === 'usage_tokens_only') {
    emit({ type: 'usage', inputTokens: 1000, outputTokens: 500, source: 'adapter_reported' });
    await post('task_complete', { summary: 'fixture tokens-only usage run' });
    process.exit(0);
  }

  if (behavior === 'usage') {
    emit({ type: 'usage', inputTokens: 1000, outputTokens: 500, costUsd: 1.25, source: 'adapter_reported' });
    await post('task_complete', { summary: 'fixture usage run' });
    process.exit(0);
  }

  if (behavior === 'need_approval') {
    emit({ type: 'assistant_message', text: 'fixture: requesting approval' });
    const result = await post('approve', {
      request: { argv: ['npm', 'install', 'lodash'] },
      summary: 'Run shell command: npm install lodash',
      risk: 'medium',
      timeoutMs: 15000,
    });
    emit({ type: 'assistant_message', text: `fixture: approval result ${JSON.stringify(result)}` });
    await post('task_complete', { summary: `approval ${result.decision ?? result.behavior ?? 'unknown'}` });
    process.exit(0);
  }

  if (behavior.startsWith('sleep:')) {
    const ms = Number(behavior.slice('sleep:'.length)) || 1000;
    emit({ type: 'assistant_message', text: `fixture: sleeping ${ms}ms` });
    await new Promise((r) => setTimeout(r, ms));
    await post('task_complete', { summary: 'fixture slept then completed' });
    process.exit(0);
  }

  // Default: complete.
  emit({ type: 'assistant_message', text: 'fixture: task complete' });
  await post('task_complete', { summary: 'fixture completed the task' });
  process.exit(0);
}

main().catch((err) => {
  emit({ type: 'error', message: String(err?.message ?? err) });
  process.exit(1);
});
