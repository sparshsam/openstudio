import { fileURLToPath } from 'node:url';
import { baseEnv, bridgeEnv } from '@openstudio/adapters-sdk';
import type {
  AdapterEvent,
  AdapterMode,
  AdapterOutputChunk,
  AdapterProbe,
  AgentAdapter,
  ProcessSpec,
  SessionStartSpec,
} from '@openstudio/contracts';

export interface FixtureAdapterOptions {
  /** complete | dirty | commit | usage | need_approval | fail | hang | sleep:<ms> */
  behavior?: string;
}

const AGENT_SCRIPT = fileURLToPath(new URL('./agent.mjs', import.meta.url));

/** Deterministic local test adapter. Enable only with OPENSTUDIO_ENABLE_FIXTURE=1 (dev/tests). */
export function createFixtureAdapter(options: FixtureAdapterOptions = {}): AgentAdapter {
  const behavior = options.behavior ?? 'complete';
  return {
    id: 'fixture',
    name: 'Fixture Agent (dev/test only)',
    contractVersion: 1,
    capabilities: {
      structuredEvents: true,
      approvalBridge: 'hook',
      usageReporting: true,
      sessionResume: true,
      modelSelection: false,
      providerSelection: false,
      interactivePty: true,
    },

    probe(): AdapterProbe {
      return { installed: true, version: 'fixture-1', executablePath: process.execPath, notes: 'Deterministic test adapter — no model calls' };
    },

    harnessPaths(): string[] {
      return [];
    },

    supportFiles(): string[] {
      return [AGENT_SCRIPT];
    },

    buildStart(spec: SessionStartSpec, mode: AdapterMode): ProcessSpec {
      return {
        argv: [process.execPath, spec.sandboxed ? '/home/agent/agent.mjs' : AGENT_SCRIPT],
        cwd: spec.worktreePath,
        env: baseEnv({ ...bridgeEnv(spec), FIXTURE_BEHAVIOR: behavior }),
        pty: mode === 'interactive' ? { cols: 100, rows: 30 } : null,
      };
    },

    buildResume(_handle: string, spec: SessionStartSpec, mode: AdapterMode): ProcessSpec {
      return this.buildStart(spec, mode);
    },

    encodeInput(message: string): string {
      return message + '\n';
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
      const type = obj.type;
      if (type === 'session_handle' && typeof obj.handle === 'string') {
        return [{ type: 'session_handle', handle: obj.handle }];
      }
      if (type === 'assistant_message' && typeof obj.text === 'string') {
        return [{ type: 'assistant_message', text: obj.text }];
      }
      if (type === 'usage') {
        return [
          {
            type: 'usage',
            inputTokens: Number(obj.inputTokens ?? 0),
            outputTokens: Number(obj.outputTokens ?? 0),
            costUsd: typeof obj.costUsd === 'number' ? obj.costUsd : undefined,
            source: obj.source === 'estimated' ? 'estimated' : 'adapter_reported',
          },
        ];
      }
      if (type === 'error') return [{ type: 'error', message: String(obj.message ?? 'fixture error') }];
      return [{ type: 'raw_output', data: chunk.data }];
    },
  };
}
