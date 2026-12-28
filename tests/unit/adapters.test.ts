import { describe, expect, it } from 'vitest';
import { createClaudeCodeAdapter } from '@openstudio/adapters-claude-code';
import { createHermesAdapter } from '@openstudio/adapters-hermes';
import { createCodexAdapter } from '@openstudio/adapters-codex';
import { createFixtureAdapter } from '@openstudio/adapters-fixture';
import { createJsonLineParser, providerEnv } from '@openstudio/adapters-sdk';
import type { SessionStartSpec } from '@openstudio/contracts';

const spec = (over: Partial<SessionStartSpec> = {}): SessionStartSpec => ({
  runId: 'r1',
  sessionId: 's1',
  taskId: 't1',
  workspaceId: 'w1',
  agentId: 'a1',
  worktreePath: '/tmp/worktree',
  repoPath: '/tmp/repo',
  gitDir: '/tmp/repo/.git',
  instructions: 'Work carefully.',
  taskTitle: 'Add feature',
  taskDescription: 'Implement it.',
  contextPrompt: '# Task: Add feature\nImplement it.',
  bridgeToken: 'bridge-token',
  apiBaseUrl: 'http://127.0.0.1:4319',
  bridgeServerCommand: { command: process.execPath, args: ['/home/agent/mcp-server.mjs'] },
  bridgeCliPath: '/home/agent/agent-cli.mjs',
  ...over,
});

describe('claude code adapter', () => {
  const adapter = createClaudeCodeAdapter();

  it('builds managed argv with stream-json and the approval bridge — never a bypass flag', () => {
    const proc = adapter.buildStart(spec({ model: 'claude-sonnet-4-6' }), 'managed');
    expect(proc.argv).toContain('--print');
    expect(proc.argv).toContain('stream-json');
    expect(proc.argv).toContain('--mcp-config');
    expect(proc.argv).toContain('--permission-prompt-tool');
    expect(proc.argv).toContain('mcp__openstudio__approve');
    expect(proc.argv).toContain('--model');
    expect(proc.argv.join(' ')).not.toContain('dangerously-skip-permissions');
    expect(proc.argv.join(' ')).not.toContain('bypassPermissions');
    expect(proc.pty).toBeNull();
    expect(proc.cwd).toBe('/tmp/worktree');
    expect(proc.env.OPENSTUDIO_BRIDGE_TOKEN).toBe('bridge-token');
    expect(proc.env.OPENSTUDIO_API_URL).toBe('http://127.0.0.1:4319');
    const initial = adapter.initialInput?.(spec()) ?? '';
    expect(initial).toContain('Add feature');
  });

  it('builds interactive PTY argv and resume arguments', () => {
    const proc = adapter.buildStart(spec(), 'interactive');
    expect(proc.pty).not.toBeNull();
    expect(proc.argv.join(' ')).not.toContain('dangerously-skip-permissions');
    const resumed = adapter.buildResume?.('handle-123', spec(), 'managed');
    expect(resumed?.argv).toContain('--resume');
    expect(resumed?.argv).toContain('handle-123');
  });

  it('normalizes stream-json events: session handle, assistant text, usage and errors', () => {
    const parser = createJsonLineParser((obj) => adapter.parseOutput({ stream: 'stdout', data: JSON.stringify(obj) }));
    const events = [
      ...parser.feed(JSON.stringify({ type: 'system', subtype: 'init', session_id: 'abc' }) + '\n'),
      ...parser.feed(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'hello' }] } }) + '\n'),
      ...parser.feed(JSON.stringify({ type: 'result', subtype: 'success', session_id: 'abc', total_cost_usd: 0.12, usage: { input_tokens: 100, output_tokens: 40 } }) + '\n'),
      ...parser.feed('not json\n'),
    ];
    expect(events.some((e) => e.type === 'session_handle' && e.handle === 'abc')).toBe(true);
    expect(events.some((e) => e.type === 'assistant_message' && e.text === 'hello')).toBe(true);
    const usage = events.find((e) => e.type === 'usage');
    expect(usage).toMatchObject({ inputTokens: 100, outputTokens: 40, costUsd: 0.12, source: 'adapter_reported' });
    expect(events.some((e) => e.type === 'raw_output')).toBe(true);
    const err = adapter.parseOutput({ stream: 'stdout', data: JSON.stringify({ type: 'result', subtype: 'error', is_error: true, result: 'nope' }) });
    expect(err.some((e) => e.type === 'error')).toBe(true);
  });

  it('uses plain PTY input in interactive mode and stream-json only in managed mode', () => {
    const adapter = createClaudeCodeAdapter();
    expect(adapter.initialInput?.(spec({ mode: 'interactive' }))).toBe('# Task: Add feature\nImplement it.\r');
    expect(adapter.initialInput?.(spec({ mode: 'managed' }))).toContain('"type":"user"');
    expect(adapter.encodeInput?.('hello', 'interactive')).toBe('hello\r');
    expect(adapter.encodeInput?.('hello', 'managed')).toContain('"type":"user"');
  });

  it('lists harness config paths', () => {
    expect(adapter.harnessPaths()).toContain('~/.claude');
  });
});

describe('hermes adapter', () => {
  const adapter = createHermesAdapter();

  it('builds an interactive PTY command with provider/model overrides and never uses -z or --yolo', () => {
    const proc = adapter.buildStart(
      spec({
        model: 'anthropic/claude-sonnet-4.6',
        provider: { id: 'p1', name: 'OpenRouter', kind: 'openrouter', credentialRef: 'ref', createdAt: '2026-12-28T00:00:00Z' },
        providerSecrets: { apiKey: 'sk-or-secret' },
      }),
      'interactive',
    );
    expect(proc.pty).not.toBeNull();
    expect(proc.argv).toContain('--provider');
    expect(proc.argv).toContain('openrouter');
    expect(proc.argv).toContain('-m');
    expect(proc.argv).toContain('anthropic/claude-sonnet-4.6');
    const joined = proc.argv.join(' ');
    expect(joined).not.toMatch(/(^|\s)(-z|--oneshot|--yolo)(\s|$)/);
    expect(proc.env.OPENAI_API_KEY).toBe('sk-or-secret');
    expect(proc.env.OPENSTUDIO_BRIDGE_TOKEN).toBe('bridge-token');
    expect(adapter.harnessPaths()).toContain('~/.hermes');
    const resumed = adapter.buildResume?.('hermes-session-1', spec(), 'interactive');
    expect(resumed?.argv).toContain('--resume');
  });

  it('normalizes no structured events (raw terminal is streamed by the engine)', () => {
    expect(adapter.parseOutput({ stream: 'pty', data: 'hello' })).toEqual([]);
  });
});

describe('codex adapter', () => {
  const adapter = createCodexAdapter();
  it('builds exec --json with workspace-write sandboxing', () => {
    const proc = adapter.buildStart(spec(), 'managed');
    expect(proc.argv.slice(1, 3)).toEqual(['exec', '--json']);
    expect(proc.argv).toContain('--sandbox');
    expect(proc.argv).toContain('workspace-write');
    expect(proc.argv).not.toContain('danger-full-access');
    expect(proc.argv.join(' ')).not.toContain('--dangerously-bypass-approvals-and-sandbox');
  });
});

describe('provider env mapping', () => {
  it('maps openrouter/deepseek/local to OpenAI-compatible env', () => {
    expect(providerEnv({ id: 'p', name: 'OR', kind: 'openrouter', createdAt: '' }, { apiKey: 'k' })).toMatchObject({
      OPENAI_API_KEY: 'k',
      OPENAI_BASE_URL: 'https://openrouter.ai/api/v1',
    });
    expect(providerEnv({ id: 'p', name: 'L', kind: 'local', createdAt: '' })).toMatchObject({
      OPENAI_BASE_URL: 'http://127.0.0.1:11434/v1',
    });
    expect(providerEnv({ id: 'p', name: 'A', kind: 'anthropic', createdAt: '' }, { apiKey: 'sk-a' })).toMatchObject({
      ANTHROPIC_API_KEY: 'sk-a',
    });
  });
});

describe('fixture adapter', () => {
  it('builds managed (pipe) and interactive (pty) specs', () => {
    const adapter = createFixtureAdapter({ behavior: 'complete' });
    expect(adapter.buildStart(spec(), 'managed').pty).toBeNull();
    expect(adapter.buildStart(spec(), 'interactive').pty).not.toBeNull();
    expect(adapter.buildStart(spec(), 'managed').env.FIXTURE_BEHAVIOR).toBe('complete');
  });
});
