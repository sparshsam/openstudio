// Engine ports and injection contracts. Infrastructure implements these; the
// engine never imports infrastructure packages directly (enforced by scripts/check-boundaries.mjs).
export type {
  AgentAdapter,
  AdapterOutputChunk,
  EventBus,
  GitPort,
  GitStatus,
  GitWorkspaceInfo,
  IntegrationActionRequest,
  IntegrationActionResult,
  IntegrationPort,
  ManagedProcessHandle,
  ProcessExitInfo,
  ProcessHost,
  ProcessHostCapabilities,
  ProcessSample,
  ProcessSpec,
  SecretMeta,
  SessionStartSpec,
  Store,
  VaultPort,
  EntityCollection,
  EventEnvelope,
  SandboxSpec,
  ProcessLimits,
  IntegrationKind,
} from '@openstudio/contracts';

import type {
  AgentAdapter,
  EventBus,
  GitPort,
  IntegrationPort,
  ProcessHost,
  Store,
  VaultPort,
} from '@openstudio/contracts';

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface Clock {
  now(): number;
  iso(): string;
}

export interface EngineDeps {
  store: Store;
  processHost: ProcessHost;
  vault: VaultPort;
  git: GitPort;
  adapters: Map<string, AgentAdapter>;
  integration: IntegrationPort;
  bus: EventBus;
  dataDir: string;
  apiBaseUrl: string;
  bridgeServerCommand?: { command: string; args: string[] };
  /** Device token to persist into the vault once it is unlocked by a UI passphrase. */
  deviceToken?: string;
  /** Absolute path to the repository `src` root (for resolving fixture/bridge scripts). */
  repoRoot?: string;
  logger?: Logger;
  clock?: Clock;
  /** Default port/CLI defaults */
  env?: Record<string, string | undefined>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  iso: () => new Date().toISOString(),
};
