import { baseEnv, bridgeEnv, bridgeInstructions, providerEnv, safeProbe } from '@openstudio/adapters-sdk';
import type {
  AdapterEvent,
  AdapterMode,
  AdapterOutputChunk,
  AdapterProbe,
  AgentAdapter,
  ProcessSpec,
  SessionStartSpec,
} from '@openstudio/contracts';

function promptText(spec: SessionStartSpec): string {
  return `${spec.contextPrompt}\n\n${bridgeInstructions(spec)}`;
}

export function createCodexAdapter(): AgentAdapter {
  return {
    id: 'codex',
    name: 'Codex CLI',
    contractVersion: 1,
    capabilities: {
      structuredEvents: true,
      approvalBridge: 'none',
      usageReporting: true,
      sessionResume: true,
      modelSelection: true,
      providerSelection: false,
      interactivePty: true,
    },

    probe(): AdapterProbe {
      return safeProbe('codex', ['--version']);
    },

    harnessPaths(): string[] {
      return ['~/.codex'];
    },

    buildStart(spec: SessionStartSpec, mode: AdapterMode): ProcessSpec {
      return build(spec, mode);
    },

    buildResume(handle: string, spec: SessionStartSpec, mode: AdapterMode): ProcessSpec {
      return build(spec, mode, handle);
    },

    initialInput(spec: SessionStartSpec): string {
      // Managed mode passes the prompt as argv; only interactive PTY needs it written to stdin.
      return spec.mode === 'managed' ? '' : `${promptText(spec)}\r`;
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
      const events: AdapterEvent[] = [];
      const type = typeof obj.type === 'string' ? obj.type : '';
      if ((type === 'thread.started' || type === 'session.created') && typeof (obj.thread_id ?? obj.session_id) === 'string') {
        events.push({ type: 'session_handle', handle: String(obj.thread_id ?? obj.session_id) });
      } else if (type === 'turn.completed') {
        const usage = obj.usage as { input_tokens?: number; output_tokens?: number } | undefined;
        if (usage && typeof usage.input_tokens === 'number' && typeof usage.output_tokens === 'number') {
          events.push({
            type: 'usage',
            inputTokens: Math.max(0, Math.round(usage.input_tokens)),
            outputTokens: Math.max(0, Math.round(usage.output_tokens)),
            source: 'adapter_reported',
          });
        }
      } else if (type === 'item.completed') {
        const item = obj.item as Record<string, unknown> | undefined;
        if (item && item.type === 'agent_message' && typeof item.text === 'string') {
          events.push({ type: 'assistant_message', text: item.text });
        }
      } else if (type === 'error' || type === 'turn.failed') {
        events.push({ type: 'error', message: String(obj.message ?? obj.error ?? 'Codex reported an error') });
      }
      return events;
    },
  };
}

function build(spec: SessionStartSpec, mode: AdapterMode, resumeHandle?: string): ProcessSpec {
  const env = baseEnv({
    ...providerEnv(spec.provider, spec.providerSecrets),
    ...bridgeEnv(spec),
    OPENSTUDIO_MODE: mode,
  });
  if (mode === 'managed') {
    const argv = ['codex', 'exec', '--json', '--sandbox', 'workspace-write', '--cd', spec.worktreePath];
    if (resumeHandle) {
      argv.push('resume', resumeHandle);
    }
    if (spec.model) argv.push('--model', spec.model);
    if (!resumeHandle) argv.push(promptText(spec));
    return { argv, cwd: spec.worktreePath, env, pty: null };
  }
  const argv = ['codex', '--cd', spec.worktreePath];
  if (spec.model) argv.push('--model', spec.model);
  if (resumeHandle) argv.push('resume', resumeHandle);
  return { argv, cwd: spec.worktreePath, env, pty: { cols: 120, rows: 32 } };
}
