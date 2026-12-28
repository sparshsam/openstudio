import type {
  AdapterInfo,
  Agent,
  Approval,
  Budget,
  EventEnvelope,
  KnowledgeEntry,
  LedgerEntry,
  Policy,
  ProviderProfile,
  Run,
  SecretMeta,
  Session,
  Task,
  Workspace,
  Workstation,
} from '@openstudio/contracts';

export type { AdapterInfo, Agent, Approval, Budget, EventEnvelope, KnowledgeEntry, LedgerEntry, Policy, ProviderProfile, Run, SecretMeta, Session, Task, Workspace, Workstation };

export interface AgentTemplate {
  id: string;
  name: string;
  description: string;
  defaultInstructions: string;
  preferredAdapter?: string;
}

export interface EngineState {
  halted: boolean;
  haltReason: string | null;
  haltedAt: string | null;
  activeRuns: number;
  sandbox: { tier: string; reason: string; platform: string; pty: boolean };
  vaultLocked: boolean;
  platform: string;
  activity: Record<string, { status: string; note: string; at: string }>;
}

export interface LedgerSummary {
  totalCostUsd: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  entryCount: number;
  byAgent: { agentId: string; costUsd: number; inputTokens: number; outputTokens: number }[];
  byDay: { day: string; costUsd: number }[];
  budgets: { budget: Budget; spentUsd: number; level: string }[];
}

export interface IntegrationInfo {
  id?: string;
  kind: string;
  status: string;
  credentialRef?: string | null;
  config?: Record<string, unknown>;
  updatedAt?: string;
}

export interface AppData {
  state: EngineState;
  workspaces: Workspace[];
  agents: Agent[];
  tasks: Task[];
  runs: Run[];
  sessions: Session[];
  approvals: Approval[];
  budgets: Budget[];
  policies: Policy[];
  providers: ProviderProfile[];
  knowledge: KnowledgeEntry[];
  templates: AgentTemplate[];
  layout: Workstation[];
  ledger: LedgerEntry[];
  ledgerSummary: LedgerSummary;
  pricing: Record<string, { inputPerMillion: number; outputPerMillion: number }>;
  secrets: SecretMeta[];
  github: IntegrationInfo;
  vercel: IntegrationInfo;
}

export interface ViewProps {
  data: AppData;
  adapters: AdapterInfo[];
  refresh: () => Promise<void>;
  refreshAdapters: () => Promise<void>;
  runAction: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
  notify: (message: string | null) => void;
  navigate: (hash: string) => void;
}

export const TERMINAL_RUN_STATUSES = new Set([
  'completed',
  'needs_commit',
  'needs_attention',
  'failed',
  'interrupted',
  'cancelled',
  'halted',
  'budget_stopped',
]);
