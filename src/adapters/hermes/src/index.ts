import { baseEnv, bridgeEnv, bridgeInstructions, providerEnv, safeProbe } from '@openstudio/adapters-sdk';
import {
  OpenStudioError,
  type AdapterEvent,
  type AdapterMode,
  type AdapterProbe,
  type AgentAdapter,
  type ProcessSpec,
  type SessionStartSpec,
} from '@openstudio/contracts';

function providerName(kind: string): string {
  if (kind === 'openai-compatible') return 'openai';
  return kind;
}

export function createHermesAdapter(): AgentAdapter {
  return {
    id: 'hermes',
    name: 'Hermes Agent',
    contractVersion: 1,
    capabilities: {
      structuredEvents: false,
      // Hermes has no native permission-prompt hook wired here; approvals are enforced
      // by the engine gates and the agent bridge CLI. PTY prompts are surfaced as raw output.
      approvalBridge: 'hook',
      usageReporting: false,
      sessionResume: true,
      modelSelection: true,
      providerSelection: true,
      interactivePty: true,
    },

    probe(): AdapterProbe {
      return safeProbe('hermes', ['--version']);
    },

    harnessPaths(): string[] {
      return ['~/.hermes'];
    },

    buildStart(spec: SessionStartSpec, mode: AdapterMode): ProcessSpec {
      return build(spec, mode);
    },

    buildResume(handle: string, spec: SessionStartSpec, mode: AdapterMode): ProcessSpec {
      return build(spec, mode, handle);
    },

    initialInput(spec: SessionStartSpec): string {
      return `${spec.contextPrompt}\n\n${bridgeInstructions(spec)}\r`;
    },

    encodeInput(message: string): string {
      return message + '\r';
    },

    parseOutput(): AdapterEvent[] {
      return [];
    },
  };
}

function build(spec: SessionStartSpec, mode: AdapterMode, resumeHandle?: string): ProcessSpec {
  if (mode !== 'interactive') {
    throw new OpenStudioError(
      400,
      'unsupported_mode',
      'Hermes adapter supports interactive PTY mode only (structured/ACP mode is a planned evaluation)',
    );
  }
  const argv = ['hermes', '--tui'];
  if (spec.model) argv.push('-m', spec.model);
  if (spec.provider) argv.push('--provider', providerName(spec.provider.kind));
  if (resumeHandle) argv.push('--resume', resumeHandle);
  const env = baseEnv({
    ...providerEnv(spec.provider, spec.providerSecrets),
    ...bridgeEnv(spec),
    OPENSTUDIO_MODE: mode,
  });
  return { argv, cwd: spec.worktreePath, env, pty: { cols: 120, rows: 32 } };
}
