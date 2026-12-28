import {
  baseEnv,
  bridgeEnv,
  bridgeInstructions,
  mcpConfigJson,
  providerEnv,
  safeProbe,
} from '@openstudio/adapters-sdk';
import type {
  AdapterEvent,
  AdapterMode,
  AdapterOutputChunk,
  AdapterProbe,
  AgentAdapter,
  ProcessSpec,
  SessionStartSpec,
} from '@openstudio/contracts';

function systemPrompt(spec: SessionStartSpec): string {
  return `${spec.instructions}\n\n${bridgeInstructions(spec)}`;
}

export function createClaudeCodeAdapter(): AgentAdapter {
  return {
    id: 'claude-code',
    name: 'Claude Code',
    contractVersion: 1,
    capabilities: {
      structuredEvents: true,
      approvalBridge: 'native',
      usageReporting: true,
      sessionResume: true,
      modelSelection: true,
      providerSelection: true,
      interactivePty: true,
    },

    probe(): AdapterProbe {
      return safeProbe('claude', ['--version']);
    },

    harnessPaths(): string[] {
      return ['~/.claude', '~/.claude.json'];
    },

    buildStart(spec: SessionStartSpec, mode: AdapterMode): ProcessSpec {
      return build(spec, mode);
    },

    buildResume(handle: string, spec: SessionStartSpec, mode: AdapterMode): ProcessSpec {
      return build(spec, mode, handle);
    },

    initialInput(spec: SessionStartSpec): string {
      if (spec.mode === 'interactive') return `${spec.contextPrompt}\r`;
      // Managed stream-json expects user messages as newline-delimited JSON.
      const message = { type: 'user', message: { role: 'user', content: [{ type: 'text', text: spec.contextPrompt }] } };
      return JSON.stringify(message) + '\n';
    },

    encodeInput(message: string, mode = 'managed'): string {
      if (mode === 'interactive') return `${message}\r`;
      const payload = { type: 'user', message: { role: 'user', content: [{ type: 'text', text: message }] } };
      return JSON.stringify(payload) + '\n';
    },

    parseOutput(chunk: AdapterOutputChunk): AdapterEvent[] {
      const line = chunk.data.trim();
      if (!line) return [];
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(line) as Record<string, unknown>;
      } catch {
        return [{ type: 'raw_output', data: chunk.data }];
      }
      return mapClaudeEvent(obj);
    },
  };
}

function build(spec: SessionStartSpec, mode: AdapterMode, resumeHandle?: string): ProcessSpec {
  const mcpConfig = mcpConfigJson(spec);
  const env = baseEnv({
    ...providerEnv(spec.provider, spec.providerSecrets),
    ...bridgeEnv(spec),
    OPENSTUDIO_MODE: mode,
  });
  const argv = ['claude'];
  if (mode === 'managed') {
    argv.push(
      '--print',
      '--verbose',
      '--output-format',
      'stream-json',
      '--input-format',
      'stream-json',
      '--permission-mode',
      'default',
      '--permission-prompt-tool',
      'mcp__openstudio__approve',
      '--append-system-prompt',
      systemPrompt(spec),
    );
    if (mcpConfig) argv.push('--mcp-config', mcpConfig);
    if (spec.model) argv.push('--model', spec.model);
    if (resumeHandle) argv.push('--resume', resumeHandle);
    else argv.push('--session-id', spec.sessionId);
    return { argv, cwd: spec.worktreePath, env, pty: null };
  }
  // Interactive PTY mode: full terminal for hands-on work; bridge tools still available.
  argv.push('--permission-mode', 'default', '--append-system-prompt', systemPrompt(spec));
  if (mcpConfig) argv.push('--mcp-config', mcpConfig);
  if (spec.model) argv.push('--model', spec.model);
  if (resumeHandle) argv.push('--resume', resumeHandle);
  return { argv, cwd: spec.worktreePath, env, pty: { cols: 120, rows: 32 } };
}

function mapClaudeEvent(obj: Record<string, unknown>): AdapterEvent[] {
  const type = typeof obj.type === 'string' ? obj.type : '';
  const events: AdapterEvent[] = [];
  if (type === 'system') {
    if (obj.subtype === 'init' && typeof obj.session_id === 'string') {
      events.push({ type: 'session_handle', handle: obj.session_id });
    }
    return events;
  }
  if (type === 'assistant') {
    const message = obj.message as { content?: unknown[] } | undefined;
    const content = Array.isArray(message?.content) ? message!.content : [];
    for (const item of content) {
      const block = item as Record<string, unknown>;
      if (block.type === 'text' && typeof block.text === 'string') {
        events.push({ type: 'assistant_message', text: block.text });
      } else if (block.type === 'tool_use' && typeof block.name === 'string') {
        events.push({ type: 'tool_call', name: block.name, input: block.input });
      }
    }
    return events;
  }
  if (type === 'user') {
    const message = obj.message as { content?: unknown[] } | undefined;
    const content = Array.isArray(message?.content) ? message!.content : [];
    for (const item of content) {
      const block = item as Record<string, unknown>;
      if (block.type === 'tool_result') {
        events.push({ type: 'tool_result', name: typeof block.tool_use_id === 'string' ? block.tool_use_id : 'tool', output: block.content });
      }
    }
    return events;
  }
  if (type === 'result') {
    if (typeof obj.session_id === 'string') events.push({ type: 'session_handle', handle: obj.session_id });
    if (obj.is_error === true || obj.subtype === 'error') {
      const msg = typeof obj.result === 'string' ? obj.result : typeof obj.error === 'string' ? obj.error : 'Claude Code reported an error';
      events.push({ type: 'error', message: msg });
      return events;
    }
    const usage = obj.usage as { input_tokens?: number; output_tokens?: number } | undefined;
    if (usage && typeof usage.input_tokens === 'number' && typeof usage.output_tokens === 'number') {
      const usageEvent: AdapterEvent = {
        type: 'usage',
        inputTokens: Math.max(0, Math.round(usage.input_tokens)),
        outputTokens: Math.max(0, Math.round(usage.output_tokens)),
        source: 'adapter_reported',
      };
      if (typeof obj.total_cost_usd === 'number') usageEvent.costUsd = Math.max(0, obj.total_cost_usd);
      events.push(usageEvent);
    }
    return events;
  }
  return events;
}
