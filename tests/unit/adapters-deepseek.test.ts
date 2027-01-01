import { describe, expect, it } from 'vitest';
import { createDeepSeekHarnessAdapter } from '@openstudio/adapters-deepseek-harness';
import { providerEnv } from '@openstudio/adapters-sdk';
import type { SessionStartSpec } from '@openstudio/contracts';

function spec(overrides: Partial<SessionStartSpec> = {}): SessionStartSpec {
  return {
    runId: 'run-1',
    sessionId: 'session-1',
    taskId: 'task-1',
    workspaceId: 'ws-1',
    agentId: 'agent-1',
    worktreePath: '/tmp/worktree',
    repoPath: '/tmp/repo',
    gitDir: '/tmp/repo/.git',
    contextPrompt: 'Fix the failing test in module X.',
    apiBaseUrl: 'http://127.0.0.1:9',
    bridgeToken: 'bridge-token',
    mode: 'managed',
    sandboxed: false,
    provider: { id: 'deepseek', name: 'DeepSeek', kind: 'deepseek', createdAt: '2027-01-01T00:00:00Z' },
    providerSecrets: { apiKey: 'sk-deepseek-test' },
    ...overrides,
  } as SessionStartSpec;
}

describe('DeepSeek Harness adapter', () => {
  const adapter = createDeepSeekHarnessAdapter();

  it('builds fail-closed headless argv and never uses bypass flags', () => {
    const out = adapter.buildStart(spec(), 'managed');
    expect(out.pty).toBeNull();
    expect(out.argv.slice(0, 2)).toEqual(['dsh', 'headless']);
    expect(out.argv).toContain('--json');
    expect(out.argv).toContain('--permission-mode');
    expect(out.argv[out.argv.indexOf('--permission-mode') + 1]).toBe('workspace-write');
    expect(out.argv).toContain('--approval-policy');
    expect(out.argv[out.argv.indexOf('--approval-policy') + 1]).toBe('never');
    expect(out.argv).toContain('--add-dir');
    expect(out.argv[out.argv.indexOf('--add-dir') + 1]).toBe('/tmp/repo/.git');
    const joined = out.argv.join(' ');
    for (const banned of ['--dangerously-skip-permissions', 'bypassPermissions', 'danger-full-access', '--yolo', '--approval-policy ask']) {
      expect(joined).not.toContain(banned);
    }
    expect(out.argv[out.argv.length - 1]).toContain('Fix the failing test in module X.');
    expect(out.env.DEEPSEEK_API_KEY).toBe('sk-deepseek-test');
    expect(out.env.OPENSTUDIO_BRIDGE_TOKEN).toBe('bridge-token');
  });

  it('resumes with --session-id and keeps the same policy', () => {
    const out = adapter.buildResume!('session-abc', spec(), 'managed');
    expect(out.argv).toContain('--session-id');
    expect(out.argv[out.argv.indexOf('--session-id') + 1]).toBe('session-abc');
    expect(out.argv[out.argv.indexOf('--approval-policy') + 1]).toBe('never');
  });

  it('rejects interactive mode', () => {
    expect(() => adapter.buildStart(spec(), 'interactive')).toThrow(/managed headless mode only/);
  });

  it('parses headless NDJSON events into normalized adapter events', () => {
    expect(adapter.parseOutput({ stream: 'stdout', data: JSON.stringify({ type: 'session', sessionId: 's-1' }) })).toEqual([{ type: 'session_handle', handle: 's-1' }]);
    expect(adapter.parseOutput({ stream: 'stdout', data: JSON.stringify({ type: 'text', text: 'Working on it' }) })).toEqual([{ type: 'assistant_message', text: 'Working on it' }]);
    expect(adapter.parseOutput({ stream: 'stdout', data: JSON.stringify({ type: 'tool_call', name: 'shell', input: { command: 'npm test' } }) })).toEqual([{ type: 'tool_call', name: 'shell', input: { command: 'npm test' } }]);
    expect(adapter.parseOutput({ stream: 'stdout', data: JSON.stringify({ type: 'tool_result', name: 'shell', output: 'ok' }) })).toEqual([{ type: 'tool_result', name: 'shell', output: 'ok' }]);
    expect(adapter.parseOutput({ stream: 'stdout', data: JSON.stringify({ type: 'final', reason: { kind: 'completed' }, text: 'Done' }) })).toEqual([{ type: 'completed', summary: 'Done' }]);
    expect(adapter.parseOutput({ stream: 'stdout', data: JSON.stringify({ type: 'final', reason: { kind: 'failed' }, error: 'boom' }) })).toEqual([{ type: 'error', message: 'boom' }]);
    expect(adapter.parseOutput({ stream: 'stdout', data: JSON.stringify({ type: 'error', message: 'bad' }) })).toEqual([{ type: 'error', message: 'bad' }]);
    expect(adapter.parseOutput({ stream: 'stdout', data: 'not json' })).toEqual([{ type: 'raw_output', data: 'not json' }]);
    expect(adapter.parseOutput({ stream: 'stdout', data: JSON.stringify({ type: 'unknown_event', foo: 1 }) })).toEqual([{ type: 'raw_output', data: JSON.stringify({ type: 'unknown_event', foo: 1 }) }]);
  });

  it('maps DeepSeek provider secrets to DEEPSEEK_API_KEY (and OpenAI-compatible env for other harnesses)', () => {
    const env = providerEnv({ id: 'p', name: 'DS', kind: 'deepseek', createdAt: '' }, { apiKey: 'k' });
    expect(env.DEEPSEEK_API_KEY).toBe('k');
    expect(env.OPENAI_API_KEY).toBe('k');
  });
});
