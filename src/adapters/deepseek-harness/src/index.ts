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

function dshBin(): string {
  return process.env.OPENSTUDIO_DSH_BIN || 'dsh';
}

function promptText(spec: SessionStartSpec): string {
  return `${spec.contextPrompt}\n\n${bridgeInstructions(spec)}`;
}

/**
 * DeepSeek Harness (`dsh`) adapter — headless one-shot managed mode.
 *
 * Uses the official `dsh headless --json` profile: isolated workspace-write sandbox,
 * approval-policy `never` (fail-closed: any call needing human approval is rejected, never
 * auto-approved), and newline-delimited JSON events. No permission-bypass flags are ever
 * passed. Provider credentials reach the process only through the sanitized env
 * (`DEEPSEEK_API_KEY` from the resolved provider secret).
 */
export function createDeepSeekHarnessAdapter(): AgentAdapter {
  return {
    id: 'deepseek-harness',
    name: 'DeepSeek Harness (dsh)',
    contractVersion: 1,
    capabilities: {
      structuredEvents: true,
      approvalBridge: 'none',
      usageReporting: false,
      sessionResume: true,
      modelSelection: false,
      providerSelection: false,
      interactivePty: false,
    },

    probe(): AdapterProbe {
      return safeProbe(dshBin(), ['--version']);
    },

    harnessPaths(): string[] {
      return ['~/.dsh'];
    },

    buildStart(spec: SessionStartSpec, mode: AdapterMode): ProcessSpec {
      return build(spec, mode);
    },

    buildResume(handle: string, spec: SessionStartSpec, mode: AdapterMode): ProcessSpec {
      return build(spec, mode, handle);
    },

    initialInput(): string {
      // Managed headless mode receives the task as a positional argv (stdin is not used).
      return '';
    },

    parseOutput(chunk: AdapterOutputChunk): AdapterEvent[] {
      return parseDshLine(chunk);
    },
  };
}

function build(spec: SessionStartSpec, mode: AdapterMode, resumeHandle?: string): ProcessSpec {
  if (mode !== 'managed') {
    throw new Error('DeepSeek Harness adapter supports managed headless mode only');
  }
  const env = baseEnv({
    ...providerEnv(spec.provider, spec.providerSecrets),
    ...bridgeEnv(spec),
    OPENSTUDIO_MODE: mode,
  });
  const argv = [
    dshBin(),
    'headless',
    '--json',
    '--permission-mode',
    'workspace-write',
    '--approval-policy',
    'never',
  ];
  if (spec.gitDir) argv.push('--add-dir', spec.gitDir);
  if (resumeHandle) argv.push('--session-id', resumeHandle);
  // Positional task text: dsh joins remaining words; one argv element preserves the prompt.
  argv.push(promptText(spec));
  return { argv, cwd: spec.worktreePath, env, pty: null };
}

function parseDshLine(chunk: AdapterOutputChunk): AdapterEvent[] {
  const line = chunk.data.trim();
  if (!line) return [];
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return [{ type: 'raw_output', data: chunk.data }];
  }
  const type = typeof obj.type === 'string' ? obj.type : '';
  switch (type) {
    case 'session': {
      const handle = obj.sessionId ?? obj.session_id ?? obj.id;
      return typeof handle === 'string' ? [{ type: 'session_handle', handle }] : [];
    }
    case 'status': {
      const status = typeof obj.status === 'string' ? obj.status : typeof obj.state === 'string' ? obj.state : 'status';
      return [{ type: 'status', status, ...(typeof obj.detail === 'string' ? { detail: obj.detail } : {}) }];
    }
    case 'text':
      return typeof obj.text === 'string' ? [{ type: 'assistant_message', text: obj.text }] : [];
    case 'thinking': {
      const thinking = typeof obj.thinking === 'string' ? obj.thinking : typeof obj.text === 'string' ? obj.text : '';
      return thinking ? [{ type: 'raw_output', data: `[thinking] ${thinking}` }] : [];
    }
    case 'tool_call': {
      const name = String(obj.name ?? obj.tool ?? 'tool');
      const input = obj.input !== undefined ? obj.input : obj.args;
      return [{ type: 'tool_call', name, ...(input !== undefined ? { input } : {}) }];
    }
    case 'tool_result': {
      const name = String(obj.name ?? obj.tool ?? 'tool');
      const output = obj.output !== undefined ? obj.output : obj.result !== undefined ? obj.result : obj.error;
      return [{ type: 'tool_result', name, ...(output !== undefined ? { output } : {}) }];
    }
    case 'final': {
      const reason = obj.reason as { kind?: unknown } | string | undefined;
      const kind = reason && typeof reason === 'object' ? reason.kind : reason;
      const text = typeof obj.text === 'string' ? obj.text : typeof obj.answer === 'string' ? obj.answer : undefined;
      if (kind === 'completed') {
        return [{ type: 'completed', ...(text ? { summary: text } : {}) }];
      }
      return [{ type: 'error', message: String(obj.error ?? obj.message ?? `DeepSeek Harness run ended with reason: ${String(kind ?? 'unknown')}`) }];
    }
    case 'usage': {
      const input = obj.inputTokens ?? obj.input_tokens;
      const output = obj.outputTokens ?? obj.output_tokens;
      if (typeof input === 'number' && typeof output === 'number') {
        return [{ type: 'usage', inputTokens: Math.max(0, Math.round(input)), outputTokens: Math.max(0, Math.round(output)), source: 'adapter_reported' }];
      }
      return [{ type: 'raw_output', data: chunk.data }];
    }
    case 'error':
      return [{ type: 'error', message: String(obj.message ?? obj.error ?? 'DeepSeek Harness reported an error') }];
    default:
      return [{ type: 'raw_output', data: chunk.data }];
  }
}
