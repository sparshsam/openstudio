import { execFileSync } from 'node:child_process';
import { accessSync, constants as fsConstants } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { AdapterEvent, AdapterProbe, ProviderProfile, SessionStartSpec } from '@openstudio/contracts';

export type {
  AgentAdapter,
  AdapterEvent,
  AdapterOutputChunk,
  AdapterProbe,
  ProviderProfile,
  SessionStartSpec,
} from '@openstudio/contracts';

export function findExecutable(cmd: string): string | null {
  const pathEnv = process.env.PATH ?? '';
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, cmd);
    try {
      accessSync(candidate, process.platform === 'win32' ? fsConstants.F_OK : fsConstants.X_OK);
      return candidate;
    } catch {
      /* next */
    }
  }
  return null;
}

/** Minimal sanitized base environment shared with every harness process. */
export function baseEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SHELL']) {
    const value = process.env[key];
    if (value) env[key] = value;
  }
  env.TERM = 'xterm-256color';
  return { ...env, ...extra };
}

/** Maps a provider profile + resolved secret into harness-recognized environment variables. */
export function providerEnv(provider?: ProviderProfile, secrets?: Record<string, string>): Record<string, string> {
  if (!provider) return {};
  const apiKey = secrets?.apiKey;
  const env: Record<string, string> = {};
  switch (provider.kind) {
    case 'anthropic':
      if (apiKey) env.ANTHROPIC_API_KEY = apiKey;
      if (provider.baseUrl) env.ANTHROPIC_BASE_URL = provider.baseUrl;
      break;
    case 'openrouter':
      if (apiKey) env.OPENAI_API_KEY = apiKey;
      env.OPENAI_BASE_URL = provider.baseUrl ?? 'https://openrouter.ai/api/v1';
      break;
    case 'deepseek':
      // DeepSeek-native harnesses (e.g. DeepSeek Harness `dsh`) read DEEPSEEK_API_KEY;
      // OpenAI-compatible harnesses read OPENAI_API_KEY + OPENAI_BASE_URL.
      if (apiKey) {
        env.DEEPSEEK_API_KEY = apiKey;
        env.OPENAI_API_KEY = apiKey;
      }
      env.OPENAI_BASE_URL = provider.baseUrl ?? 'https://api.deepseek.com/v1';
      break;
    case 'local':
      env.OPENAI_BASE_URL = provider.baseUrl ?? 'http://127.0.0.1:11434/v1';
      if (apiKey) env.OPENAI_API_KEY = apiKey;
      break;
    case 'openai-compatible':
    case 'custom':
      if (apiKey) env.OPENAI_API_KEY = apiKey;
      if (provider.baseUrl) env.OPENAI_BASE_URL = provider.baseUrl;
      break;
  }
  return env;
}

export function bridgeEnv(spec: SessionStartSpec): Record<string, string> {
  const env: Record<string, string> = {
    OPENSTUDIO_API_URL: spec.apiBaseUrl,
    OPENSTUDIO_BRIDGE_TOKEN: spec.bridgeToken,
    OPENSTUDIO_RUN_ID: spec.runId,
    OPENSTUDIO_SESSION_ID: spec.sessionId,
    OPENSTUDIO_TASK_ID: spec.taskId,
  };
  if (spec.bridgeCliPath) env.OPENSTUDIO_BRIDGE_CLI = spec.bridgeCliPath;
  return env;
}

/** Instructions appended to the system prompt so the harness reports completion through the bridge. */
export function bridgeInstructions(spec: SessionStartSpec): string {
  const cli = spec.bridgeCliPath ?? 'node /home/agent/agent-cli.mjs';
  return [
    'OpenStudio control channel:',
    '- You are running inside an OpenStudio-managed run. Use the `openstudio` MCP tools when available:',
    '  `task_complete`, `request_input`, `propose_task`, `propose_knowledge`, `report_progress`.',
    `- If MCP tools are unavailable, call the same tools via CLI: \`node ${cli} task_complete '{"summary":"..."}'\`.`,
    '- Call `task_complete` with a concise summary when the task is finished, after committing your changes on the current branch.',
    '- Do not push branches, merge, deploy, or modify files outside the current worktree.',
  ].join('\n');
}

export function mcpConfigJson(spec: SessionStartSpec): string | null {
  if (!spec.bridgeServerCommand) return null;
  return JSON.stringify({
    mcpServers: {
      openstudio: {
        command: spec.bridgeServerCommand.command,
        args: spec.bridgeServerCommand.args,
        env: {
          OPENSTUDIO_API_URL: spec.apiBaseUrl,
          OPENSTUDIO_BRIDGE_TOKEN: spec.bridgeToken,
          OPENSTUDIO_RUN_ID: spec.runId,
          OPENSTUDIO_SESSION_ID: spec.sessionId,
        },
      },
    },
  });
}

export interface LineParser {
  feed(chunk: string): AdapterEvent[];
}

/**
 * Splits streamed output into lines (buffering partial lines) and parses each
 * JSON object with the adapter's mapper. Non-JSON output becomes raw_output.
 */
export function createJsonLineParser(mapObject: (obj: Record<string, unknown>, line: string) => AdapterEvent[]): LineParser {
  let buffer = '';
  return {
    feed(chunk: string): AdapterEvent[] {
      buffer += chunk;
      const events: AdapterEvent[] = [];
      let idx: number;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        try {
          const parsed = JSON.parse(line) as Record<string, unknown>;
          events.push(...mapObject(parsed, line));
        } catch {
          events.push({ type: 'raw_output', data: line });
        }
      }
      return events;
    },
  };
}

export function safeProbe(cmd: string, args: string[]): AdapterProbe {
  const exe = findExecutable(cmd);
  if (!exe) return { installed: false, notes: `${cmd} not found on PATH` };
  try {
    const out = execFileSync(exe, args, { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
    const version = String(out).trim().split('\n')[0];
    return { installed: true, version, executablePath: exe };
  } catch (err) {
    return { installed: true, executablePath: exe, notes: `version probe failed: ${(err as Error).message}` };
  }
}
