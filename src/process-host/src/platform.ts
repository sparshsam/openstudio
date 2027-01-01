// Platform-specific helpers for the process host (pure functions, unit-tested on all OSes).

/**
 * Windows processes and ConPTY need a few non-secret system environment variables to start
 * and locate system DLLs/config. The engine's environment allowlist may omit them for tests
 * or minimal specs, so fill in platform essentials from the host environment when absent.
 * Linux/macOS environments are returned unchanged (strict allowlist preserved).
 */
export function ensurePlatformEnv(
  env: Record<string, string>,
  platform: NodeJS.Platform,
  source: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  if (platform !== 'win32') return { ...env };
  const out = { ...env };
  const essentials = [
    'SystemRoot',
    'windir',
    'ComSpec',
    'PATHEXT',
    'TEMP',
    'TMP',
    'ProgramData',
    'ProgramFiles',
    'LOCALAPPDATA',
    'APPDATA',
    'USERPROFILE',
  ];
  for (const key of essentials) {
    const value = source[key];
    if (!out[key] && value) out[key] = value;
  }
  return out;
}

/**
 * Parses the memory column from `tasklist /FI "PID eq <pid>" /FO CSV /NH` output.
 * Returns kilobytes or null when the process is not listed / output is unparseable.
 */
export function parseTasklistMemoryKb(output: string): number | null {
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)[0];
  if (!line || line.startsWith('INFO:')) return null;
  const cols = line.match(/"([^"]*)"/g)?.map((c) => c.slice(1, -1)) ?? [];
  const mem = cols[cols.length - 1] ?? '';
  const digits = mem.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const kb = Number(digits);
  return Number.isFinite(kb) ? kb : null;
}
