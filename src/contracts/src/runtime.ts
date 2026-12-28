import type {
  AdapterCapabilities,
  AdapterEvent,
  AdapterProbe,
  EventEnvelope,
  ProviderProfile,
} from './schemas.ts';
import type { AdapterMode, SandboxTier } from './version.ts';

// ---- Process host ---------------------------------------------------------

export interface SandboxSpec {
  tier: SandboxTier;
  /** When tier is 'none', the caller must have obtained explicit operator opt-in. */
  allowUnsandboxed?: boolean;
  worktreePath?: string;
  gitDir?: string;
  /** Host paths the harness needs (e.g. ~/.claude, ~/.hermes), mounted read-write. */
  harnessPaths?: string[];
  /** Extra read-write directories (rare). */
  allowedWritablePaths?: string[];
  /** Files mounted read-only into the private home (e.g. the agent bridge scripts). */
  readOnlyPaths?: string[];
  /** Host paths mounted read-only at the same path (e.g. Node install dir, harness binary dirs). */
  readOnlyHostPaths?: string[];
  /** False => --unshare-net (no network). Default true (model APIs need network). */
  allowNetwork?: boolean;
  /** Private home directory inside sandbox. */
  homeDir?: string;
}

export interface ProcessLimits {
  wallClockMs?: number;
  idleMs?: number;
  memoryMb?: number;
  cpuPercent?: number;
  outputRateBytesPerSec?: number;
  maxOutputBytes?: number;
}

export interface ProcessSpec {
  argv: string[];
  cwd: string;
  env: Record<string, string>;
  pty: { cols: number; rows: number } | null;
  runtimeTarget?: string;
  sandbox?: SandboxSpec;
  limits?: ProcessLimits;
}

export interface ProcessSample {
  pid: number;
  rssMb: number;
  cpuPercent: number;
}

export interface ProcessExitInfo {
  code: number | null;
  signal: string | null;
  /** Set when the process could not be started or emitted an error event. */
  error?: string;
}

export interface ManagedProcessHandle {
  pid: number;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(signal?: NodeJS.Signals): void;
  onData(cb: (data: string) => void): () => void;
  onExit(cb: (info: ProcessExitInfo) => void): () => void;
}

export interface ProcessHostCapabilities {
  pty: boolean;
  sandboxTier: SandboxTier;
  sandboxReason: string;
  platform: string;
}

export interface ProcessHost {
  capabilities(): ProcessHostCapabilities;
  spawn(spec: ProcessSpec): ManagedProcessHandle;
  killTree(
    pid: number,
    signal: NodeJS.Signals,
    opts?: { graceMs?: number; include?: number[] },
  ): Promise<void>;
  isAlive(pid: number): boolean;
  /** All descendant PIDs of `pid` (recursive). Empty when unsupported. */
  descendants(pid: number): number[];
  /** Opaque process start-time token used to detect PID reuse across crashes, or null if unsupported. */
  processStartTime(pid: number): string | null;
  sample(pid: number): ProcessSample;
  which(cmd: string): Promise<string | null>;
}

// ---- Adapters -------------------------------------------------------------

export interface AdapterOutputChunk {
  stream: 'stdout' | 'stderr' | 'pty';
  data: string;
}

export interface SessionStartSpec {
  runId: string;
  sessionId: string;
  taskId: string;
  workspaceId: string;
  agentId: string;
  worktreePath: string;
  repoPath: string;
  gitDir: string;
  instructions: string;
  taskTitle: string;
  taskDescription: string;
  /** Assembled context (task + handoffs + knowledge) appended as system/context. */
  contextPrompt: string;
  model?: string;
  provider?: ProviderProfile;
  /** Resolved provider secret values (memory only). */
  providerSecrets?: Record<string, string>;
  bridgeToken: string;
  apiBaseUrl: string;
  /** Command that launches the MCP bridge server inside the run's execution environment. */
  bridgeServerCommand?: { command: string; args: string[] };
  /** Path to the bridge CLI wrapper as visible inside the run's execution environment. */
  bridgeCliPath?: string;
  resumeHandle?: string;
  /** Execution mode chosen for this run (managed pipes or interactive PTY). */
  mode?: AdapterMode;
  /** True when the run executes inside an OS sandbox (paths must refer to sandbox-visible locations). */
  sandboxed?: boolean;
}

export interface AgentAdapter {
  id: string;
  name: string;
  contractVersion: 1;
  capabilities: AdapterCapabilities;
  probe(): Promise<AdapterProbe> | AdapterProbe;
  buildStart(spec: SessionStartSpec, mode: AdapterMode): ProcessSpec;
  buildResume?(handle: string, spec: SessionStartSpec, mode: AdapterMode): ProcessSpec;
  parseOutput(chunk: AdapterOutputChunk): AdapterEvent[];
  encodeInput?(message: string, mode?: AdapterMode): string;
  /** Text written to the process's stdin/PTY immediately after spawn (e.g. initial prompt). */
  initialInput?(spec: SessionStartSpec): string;
  /** Host paths (absolute, may contain ~) the harness needs mounted read-write in sandbox. */
  harnessPaths(): string[];
  /** Additional host files that must be readable inside the sandbox (e.g. fixture scripts). */
  supportFiles?(): string[];
  /** Extra env required by the harness for the bridge (MCP config file etc.). */
  bridgeEnv?(spec: SessionStartSpec): Record<string, string>;
}

// ---- Vault ----------------------------------------------------------------

export interface SecretMeta {
  ref: string;
  last4: string;
  createdAt: string;
  updatedAt: string;
}

export interface VaultPort {
  isLocked(): boolean;
  unlock(passphrase?: string): Promise<void>;
  setSecret(ref: string, value: string): Promise<void>;
  getSecret(ref: string): Promise<string | undefined>;
  listMeta(): Promise<SecretMeta[]>;
  deleteSecret(ref: string): Promise<void>;
  redactText(text: string): string;
}

// ---- Git ------------------------------------------------------------------

export interface GitWorkspaceInfo {
  defaultBranch: string;
  headBranch: string;
  remoteUrl?: string;
}

export interface GitStatus {
  branch: string;
  dirty: boolean;
  porcelain: string;
  commitsAhead: number;
  diffStat: string;
}

export interface GitPort {
  isRepo(repoPath: string): boolean;
  info(repoPath: string): GitWorkspaceInfo;
  resolveGitDir(repoPath: string): string;
  createWorktree(input: { repoPath: string; worktreePath: string; branch: string; baseRef: string }): void;
  status(worktreePath: string, baseRef: string): GitStatus;
  snapshotCommit(worktreePath: string, message: string): { commit: string };
  removeWorktree(repoPath: string, worktreePath: string, opts?: { force?: boolean }): void;
  prune(repoPath: string): void;
  version(): string;
}

// ---- Store ----------------------------------------------------------------

export type EntityCollection =
  | 'workspaces'
  | 'agents'
  | 'workstations'
  | 'sessions'
  | 'tasks'
  | 'runs'
  | 'approvals'
  | 'policies'
  | 'budgets'
  | 'ledger'
  | 'knowledge'
  | 'contextBundles'
  | 'providers'
  | 'integrations'
  | 'processes'
  | 'authSessions'
  | 'layout';

export interface ListEventsOptions {
  sinceSeq?: number;
  limit?: number;
  type?: string;
  runId?: string;
  sessionId?: string;
  taskId?: string;
  agentId?: string;
  workspaceId?: string;
}

export interface Store {
  list<T = unknown>(collection: EntityCollection): T[];
  get<T = unknown>(collection: EntityCollection, id: string): T | undefined;
  put<T extends object>(collection: EntityCollection, entity: T): void;
  delete(collection: EntityCollection, id: string): boolean;
  appendEvent(event: EventEnvelope): EventEnvelope;
  listEvents(opts?: ListEventsOptions): EventEnvelope[];
  transaction<T>(fn: () => T): T;
  getSetting(key: string): string | undefined;
  setSetting(key: string, value: string): void;
  close?(): void;
}

export interface EventBus {
  publish(event: EventEnvelope): void;
  subscribe(listener: (event: EventEnvelope) => void): () => void;
}

// ---- Integrations -----------------------------------------------------------

export type IntegrationKind = 'github' | 'vercel';

export interface IntegrationActionRequest {
  kind: IntegrationKind;
  action: string;
  params: Record<string, unknown>;
  token?: string;
  config?: Record<string, unknown>;
}

export interface IntegrationActionResult {
  ok: boolean;
  data?: unknown;
  error?: string;
}

export interface IntegrationPort {
  execute(request: IntegrationActionRequest): Promise<IntegrationActionResult>;
}
