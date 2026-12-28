import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import {
  OpenStudioError,
  badRequest,
  conflict,
  createId,
  forbidden,
  makeEvent,
  notFound,
  policyBlocked,
  shortId,
  unauthorized,
  validate,
  type AdapterEvent,
  type AdapterMode,
  type Agent,
  type Approval,
  type Budget,
  type ContextBundle,
  type EntityCollection,
  type EventEnvelope,
  type KnowledgeEntry,
  type LedgerEntry,
  type ListEventsOptions,
  type Policy,
  type PolicyRule,
  type ProviderProfile,
  type Run,
  type Session,
  type Task,
  type Workspace,
  type Workstation,
} from '@openstudio/contracts';
import type { Static, TSchema } from '@sinclair/typebox';
import {
  AgentSchema,
  ApprovalSchema,
  BudgetSchema,
  ContextBundleSchema,
  CreateAgentRequestSchema,
  CreateBudgetRequestSchema,
  CreateKnowledgeRequestSchema,
  CreatePolicyRequestSchema,
  CreateProviderRequestSchema,
  CreateTaskRequestSchema,
  CreateWorkspaceRequestSchema,
  DecideApprovalRequestSchema,
  ImportRequestSchema,
  IntegrationSchema,
  KnowledgeEntrySchema,
  LayoutUpdateSchema,
  LedgerEntrySchema,
  PolicyRuleSchema,
  PolicySchema,
  ProviderProfileSchema,
  RunSchema,
  SessionSchema,
  SetPricingRequestSchema,
  TaskSchema,
  UpdateAgentRequestSchema,
  UpdateKnowledgeRequestSchema,
  UpdateTaskRequestSchema,
  UpdateWorkspaceRequestSchema,
  WorkspaceSchema,
  WorkstationSchema,
  type PricingTable,
} from '@openstudio/contracts';
import { buildContextBundle } from './context.ts';
import { isTaskReady, validateDependencies } from './dag.ts';
import { evaluateBudgets } from './budget.ts';
import { classifyAction, type ProposedAction } from './policy.ts';
import { canTransition, isTerminalRunStatus } from './state.ts';
import { ROLE_TEMPLATES, getRoleTemplate } from './templates.ts';
import { systemClock, type Clock, type EngineDeps, type Logger } from './ports.ts';
import type { SessionStartSpec } from '@openstudio/contracts';

type EmitFn = (
  type: string,
  data: Record<string, unknown>,
  ctx?: Record<string, string | undefined>,
) => EventEnvelope;

interface ApprovalDecisionNotice {
  id: string;
  decision: 'approve' | 'deny' | 'expired';
  note?: string;
}

/** Splits a shell-like command string into argv tokens without invoking a shell. */
export function tokenizeCommand(command: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  let has = false;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === '\\' && quote === '"' && i + 1 < command.length) {
        cur += command[++i];
      } else {
        cur += ch;
      }
      has = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      has = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (has) {
        out.push(cur);
        cur = '';
        has = false;
      }
      continue;
    }
    cur += ch;
    has = true;
  }
  if (has) out.push(cur);
  return out;
}

/**
 * Normalizes bridge approval arguments. Supports both OpenStudio's fixture/generic
 * shape ({request, summary, risk}) and Claude Code's --permission-prompt-tool payload
 * ({tool_name, input, tool_use_id}).
 */
export function normalizeBridgeApprovalArgs(
  args: Record<string, unknown>,
  worktreePath?: string,
): { request: Record<string, unknown>; summary: string; risk: Approval['risk'] } {
  if (typeof args.tool_name === 'string') {
    const toolName = args.tool_name;
    const input = (args.input && typeof args.input === 'object' ? args.input : {}) as Record<string, unknown>;
    const request: Record<string, unknown> = { tool_name: toolName, input };
    let summary = `Claude Code requests permission: ${toolName}`;
    if (typeof input.command === 'string') {
      const argv = tokenizeCommand(input.command);
      if (argv.length) request.argv = argv;
      summary = `Run command: ${input.command.slice(0, 200)}`;
    } else if (typeof input.file_path === 'string') {
      const outside = !!worktreePath && !input.file_path.startsWith(worktreePath);
      request.path = input.file_path;
      request.outsideWorktree = outside;
      summary = `${toolName} ${input.file_path}${outside ? ' (outside worktree)' : ''}`;
    } else if (typeof input.url === 'string') {
      summary = `Fetch ${input.url}`;
    }
    return { request, summary, risk: 'medium' };
  }
  const request = (args.request && typeof args.request === 'object' ? args.request : {}) as Record<string, unknown>;
  const summary = String(args.summary ?? 'Approve action');
  const risk: Approval['risk'] = args.risk === 'low' || args.risk === 'medium' || args.risk === 'high' ? args.risk : 'medium';
  return { request, summary, risk };
}

interface ProcessRecordDoc {
  id: string;
  pid: number;
  sessionId: string;
  runId: string;
  startedAt: string;
  startTime?: string;
}

interface ActiveProc {
  runId: string;
  sessionId: string;
  agentId: string;
  taskId: string;
  workspaceId: string;
  handle: ReturnType<EngineDeps['processHost']['spawn']>;
  adapterId: string;
  pty: boolean;
  buffer: string;
  completionRequested: boolean;
  completionSummary?: string;
  bridgeTokenHash: string;
  timer?: NodeJS.Timeout;
  killing?: boolean;
  killPromise?: Promise<void>;
}

interface ActivityItem {
  status: string;
  note: string;
  at: string;
}

interface ApprovalInput {
  actionType: Approval['actionType'];
  runId?: string;
  agentId?: string;
  workspaceId?: string;
  request: Record<string, unknown>;
  risk: Approval['risk'];
  summary: string;
  ttlMs?: number;
  expiresAt?: string;
}

const MUTATING_INTEGRATION_ACTIONS: Record<string, Set<string>> = {
  github: new Set(['push', 'create_pull_request', 'comment']),
  vercel: new Set(['deploy', 'rollback', 'promote']),
};

const MAX_TERMINAL_MEMORY_BYTES = 256 * 1024;
const MAX_TERMINAL_LOG_BYTES = 2 * 1024 * 1024;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function slugify(text: string): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (s || 'task').slice(0, 24);
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

function camelToEnv(key: string): string {
  return 'OPENSTUDIO_' + key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
}

function eventForStop(status: string): string {
  switch (status) {
    case 'cancelled':
      return 'run.cancelled';
    case 'halted':
      return 'run.halted';
    case 'budget_stopped':
      return 'run.budget_stopped';
    case 'failed':
      return 'run.failed';
    default:
      return 'run.status';
  }
}

export class Engine {
  private readonly store: EngineDeps['store'];
  private readonly processHost: EngineDeps['processHost'];
  private readonly vault: EngineDeps['vault'];
  private readonly git: EngineDeps['git'];
  private readonly adapters: EngineDeps['adapters'];
  private readonly integration: EngineDeps['integration'];
  private readonly bus: EngineDeps['bus'];
  private readonly dataDir: string;
  private readonly apiBaseUrl: string;
  private readonly repoRoot: string;
  private readonly clock: Clock;
  private readonly logger: Logger;
  private readonly activeProcs = new Map<string, ActiveProc>();
  private readonly bridgeTokens = new Map<string, { runId: string; sessionId: string; agentId: string; taskId: string; workspaceId: string }>();
  private readonly activity = new Map<string, ActivityItem>();
  private readonly terminalBuffers = new Map<string, { chunks: string[]; bytes: number; logPath: string }>();
  private readonly approvalResolvers = new Map<string, (decision: 'approve' | 'deny' | 'expired', note?: string) => void>();
  private readonly approvalTimers = new Map<string, NodeJS.Timeout>();
  private readonly thresholdNotified = new Set<string>();
  private readonly startingTasks = new Set<string>();

  constructor(private readonly deps: EngineDeps) {
    this.store = deps.store;
    this.processHost = deps.processHost;
    this.vault = deps.vault;
    this.git = deps.git;
    this.adapters = deps.adapters;
    this.integration = deps.integration;
    this.bus = deps.bus;
    this.dataDir = deps.dataDir;
    this.apiBaseUrl = deps.apiBaseUrl;
    this.repoRoot = deps.repoRoot ?? process.cwd();
    this.logger = deps.logger ?? { debug() {}, info() {}, warn() {}, error() {} };
    this.clock = deps.clock ?? systemClock;
    mkdirSync(join(this.dataDir, 'logs'), { recursive: true });
    mkdirSync(join(this.dataDir, 'worktrees'), { recursive: true });
    mkdirSync(join(this.dataDir, 'exports'), { recursive: true });
  }

  // ---- helpers ------------------------------------------------------------

  private numSetting(key: string, fallback: number): number {
    const envValue = process.env[camelToEnv(key)];
    if (envValue !== undefined && envValue !== '' && !Number.isNaN(Number(envValue))) return Number(envValue);
    const stored = this.store.getSetting(key);
    if (stored !== undefined && !Number.isNaN(Number(stored))) return Number(stored);
    return fallback;
  }

  private jsonSetting<T>(key: string): T | undefined {
    const raw = this.store.getSetting(key);
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }

  private isHaltedState(): boolean {
    const state = this.jsonSetting<{ halted?: boolean; reason?: string }>('engine.halted');
    return state?.halted === true;
  }

  private commit<T>(fn: (emit: EmitFn) => T): T {
    const pending: EventEnvelope[] = [];
    const emit = (
      type: string,
      data: Record<string, unknown>,
      ctx: Record<string, string | undefined> = {},
    ): EventEnvelope => {
      const env = makeEvent(type, data, { ...ctx, ts: this.clock.iso() });
      const stored = this.store.appendEvent(env);
      pending.push(stored);
      return stored;
    };
    const result = this.store.transaction(() => fn(emit));
    for (const ev of pending) this.bus.publish(ev);
    return result;
  }

  private publishTransient(type: string, data: Record<string, unknown>, ctx: Record<string, string | undefined> = {}): void {
    this.bus.publish(makeEvent(type, data, { ...ctx, ts: this.clock.iso() }));
  }

  private clearApprovalTimer(id: string): void {
    const timer = this.approvalTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.approvalTimers.delete(id);
    }
  }

  /** Lazily expires a pending approval whose TTL has elapsed. Returns true if it is (now) expired. */
  private expireApprovalIfDue(id: string): boolean {
    const approval = this.store.get<Approval>('approvals', id);
    if (!approval) return false;
    if (approval.status === 'expired') return true;
    if (approval.status !== 'pending') return false;
    if (!approval.expiresAt || Date.parse(approval.expiresAt) > this.clock.now()) return false;
    this.clearApprovalTimer(id);
    this.commit((emit) => {
      const current = this.store.get<Approval>('approvals', id);
      if (!current || current.status !== 'pending') return;
      current.status = 'expired';
      current.decidedAt = this.clock.iso();
      current.note = current.note ?? 'Expired before a decision';
      this.store.put('approvals', current);
      emit('approval.expired', { approvalId: id }, { runId: current.runId, agentId: current.agentId });
    });
    const resolver = this.approvalResolvers.get(id);
    if (resolver) {
      this.approvalResolvers.delete(id);
      resolver('expired', 'Approval expired');
    }
    return true;
  }

  private autoDenyPendingApprovals(
    emit: EmitFn,
    filter: (approval: Approval) => boolean,
    reason: string,
    decisions: ApprovalDecisionNotice[],
    decidedBy = 'system',
  ): void {
    const now = this.clock.iso();
    for (const approval of this.store.list<Approval>('approvals')) {
      if (approval.status !== 'pending' || !filter(approval)) continue;
      approval.status = 'auto_denied';
      approval.decidedBy = decidedBy;
      approval.decidedAt = now;
      approval.note = reason;
      this.store.put('approvals', approval);
      this.clearApprovalTimer(approval.id);
      decisions.push({ id: approval.id, decision: 'deny', note: reason });
      emit('approval.decided', { approvalId: approval.id, status: 'auto_denied', decidedBy }, { runId: approval.runId, agentId: approval.agentId });
    }
  }

  private resolveApprovalDecisions(decisions: ApprovalDecisionNotice[]): void {
    for (const d of decisions) {
      const resolver = this.approvalResolvers.get(d.id);
      if (resolver) {
        this.approvalResolvers.delete(d.id);
        resolver(d.decision, d.note);
      }
    }
  }

  private recordSandboxOptIn(
    emit: EmitFn,
    subject: { workspaceId?: string; agentId?: string; label: string },
  ): void {
    const now = this.clock.iso();
    const caps = this.processHost.capabilities();
    const approval: Approval = {
      id: createId(),
      actionType: 'sandbox_opt_in',
      request: {
        kind: 'sandbox_opt_in',
        workspaceId: subject.workspaceId ?? null,
        agentId: subject.agentId ?? null,
        reason: caps.sandboxReason,
      },
      risk: 'high',
      summary: `Unsandboxed execution enabled for ${subject.label}`,
      status: 'approved',
      decidedBy: 'operator',
      decidedAt: now,
      note: 'Explicit operator opt-in to run without an OS-enforced sandbox',
      createdAt: now,
    };
    if (subject.workspaceId) approval.workspaceId = subject.workspaceId;
    if (subject.agentId) approval.agentId = subject.agentId;
    this.store.put('approvals', approval);
    emit(
      'sandbox.opt_in',
      { workspaceId: subject.workspaceId ?? null, agentId: subject.agentId ?? null, approvalId: approval.id },
      { workspaceId: subject.workspaceId, agentId: subject.agentId },
    );
  }

  // ---- system state ---------------------------------------------------------

  async getState(): Promise<Record<string, unknown>> {
    const halt = this.jsonSetting<{ halted?: boolean; reason?: string; at?: string }>('engine.halted');
    const caps = this.processHost.capabilities();
    return {
      halted: halt?.halted === true,
      haltReason: halt?.reason ?? null,
      haltedAt: halt?.at ?? null,
      activeRuns: this.activeProcs.size,
      sandbox: {
        tier: caps.sandboxTier,
        reason: caps.sandboxReason,
        platform: caps.platform,
        pty: caps.pty,
      },
      vaultLocked: this.vault.isLocked(),
      platform: process.platform,
      activity: Object.fromEntries(this.activity),
    };
  }

  isHalted(): boolean {
    return this.isHaltedState();
  }

  async halt(reason = 'Operator emergency stop'): Promise<{ halted: true; stoppedRuns: number }> {
    const at = this.clock.iso();
    this.commit((emit) => {
      this.store.setSetting('engine.halted', JSON.stringify({ halted: true, reason, at }));
      emit('engine.halted', { reason });
      for (const approval of this.store.list<Approval>('approvals')) {
        if (approval.status !== 'pending') continue;
        approval.status = 'auto_denied';
        approval.decidedAt = at;
        approval.note = 'Auto-denied by emergency halt';
        approval.decidedBy = 'halt';
        this.store.put('approvals', approval);
        this.clearApprovalTimer(approval.id);
        emit('approval.decided', { approvalId: approval.id, status: 'auto_denied', decidedBy: 'halt' }, { runId: approval.runId });
        const resolver = this.approvalResolvers.get(approval.id);
        if (resolver) {
          this.approvalResolvers.delete(approval.id);
          resolver('deny', 'Engine halted');
        }
      }
    });
    const runIds = [...this.activeProcs.keys()];
    for (const runId of runIds) {
      this.stopRunInternal(runId, 'halted', `Engine halted: ${reason}`);
    }
    await Promise.all(runIds.map((runId) => this.activeProcs.get(runId)?.killPromise ?? Promise.resolve()));
    return { halted: true, stoppedRuns: runIds.length };
  }

  async resumeEngine(): Promise<Record<string, unknown>> {
    this.commit((emit) => {
      this.store.setSetting('engine.halted', JSON.stringify({ halted: false }));
      emit('engine.resumed', {});
    });
    return this.getState();
  }

  // ---- workspaces -----------------------------------------------------------

  async listWorkspaces(): Promise<Workspace[]> {
    return this.store.list<Workspace>('workspaces');
  }

  getWorkspace(id: string): Workspace {
    const ws = this.store.get<Workspace>('workspaces', id);
    if (!ws) throw notFound('Workspace');
    return ws;
  }

  async addWorkspace(input: { name?: string; repoPath: string; runtimeTarget?: string }): Promise<Workspace> {
    const parsed = parseWith(CreateWorkspaceRequestSchema, input);
    const repoPath = resolve(parsed.repoPath);
    if (!this.git.isRepo(repoPath)) throw badRequest(`Not a git repository: ${repoPath}`);
    if (this.store.list<Workspace>('workspaces').some((w) => w.repoPath === repoPath)) {
      throw conflict('A workspace already exists for this repository path');
    }
    const info = this.git.info(repoPath);
    const now = this.clock.iso();
    const workspace: Workspace = {
      id: createId(),
      name: parsed.name?.trim() || repoPath.split(/[\\/]/).filter(Boolean).pop() || 'workspace',
      repoPath,
      defaultBranch: info.defaultBranch,
      runtimeTarget: parsed.runtimeTarget ?? 'native',
      allowUnsandboxed: false,
      createdAt: now,
      updatedAt: now,
    };
    if (info.remoteUrl) workspace.repoUrl = info.remoteUrl;
    return this.commit((emit) => {
      this.store.put('workspaces', workspace);
      emit('workspace.created', { workspace }, { workspaceId: workspace.id });
      return workspace;
    });
  }

  async updateWorkspace(id: string, patch: Record<string, unknown>): Promise<Workspace> {
    const workspace = this.getWorkspace(id);
    const parsed = parseWith(UpdateWorkspaceRequestSchema, patch);
    const before = workspace.allowUnsandboxed;
    return this.commit((emit) => {
      if (parsed.name !== undefined) workspace.name = parsed.name;
      if (parsed.runtimeTarget !== undefined) workspace.runtimeTarget = parsed.runtimeTarget;
      if (parsed.allowUnsandboxed !== undefined) workspace.allowUnsandboxed = parsed.allowUnsandboxed;
      workspace.updatedAt = this.clock.iso();
      this.store.put('workspaces', workspace);
      emit('workspace.updated', { workspace }, { workspaceId: workspace.id });
      if (!before && workspace.allowUnsandboxed) {
        this.recordSandboxOptIn(emit, { workspaceId: workspace.id, label: `workspace "${workspace.name}"` });
      }
      return workspace;
    });
  }

  async removeWorkspace(id: string): Promise<void> {
    const workspace = this.getWorkspace(id);
    if ([...this.activeProcs.values()].some((p) => p.workspaceId === id)) {
      throw conflict('Workspace has active runs');
    }
    this.commit((emit) => {
      for (const ws of this.store.list<Workstation>('workstations')) {
        if (ws.workspaceId === id) this.store.delete('workstations', ws.id);
      }
      this.store.delete('workspaces', id);
      emit('workspace.removed', { workspaceId: id, name: workspace.name }, { workspaceId: id });
    });
  }

  // ---- agents ---------------------------------------------------------------

  listAgentTemplates() {
    return ROLE_TEMPLATES;
  }

  async listAgents(): Promise<Agent[]> {
    return this.store.list<Agent>('agents');
  }

  getAgent(id: string): Agent {
    const agent = this.store.get<Agent>('agents', id);
    if (!agent) throw notFound('Agent');
    return agent;
  }

  async createAgent(input: Record<string, unknown>): Promise<Agent> {
    const parsed = parseWith(CreateAgentRequestSchema, input);
    const template = getRoleTemplate(parsed.roleTemplate);
    if (!template) throw badRequest(`Unknown role template: ${parsed.roleTemplate}`);
    const adapter = this.adapters.get(parsed.adapterId);
    if (!adapter) throw badRequest(`Unknown adapter: ${parsed.adapterId}`);
    if (parsed.providerProfileId && !this.store.get('providers', parsed.providerProfileId)) {
      throw badRequest(`Unknown provider profile: ${parsed.providerProfileId}`);
    }
    const workspaceIds = parsed.workspaceIds ?? [];
    for (const wsId of workspaceIds) this.getWorkspace(wsId);
    const now = this.clock.iso();
    const agentId = createId();
    let policyId = parsed.permissionPolicyId;
    if (policyId) {
      if (!this.store.get('policies', policyId)) throw badRequest(`Unknown policy: ${policyId}`);
    } else {
      policyId = createId();
    }
    const agent: Agent = {
      id: agentId,
      name: parsed.name,
      roleTemplate: template.id,
      instructions: parsed.instructions?.trim() ? parsed.instructions : template.defaultInstructions,
      adapterId: parsed.adapterId,
      permissionPolicyId: policyId,
      workspaceIds,
      status: 'idle',
      createdAt: now,
    };
    if (parsed.providerProfileId) agent.providerProfileId = parsed.providerProfileId;
    if (parsed.model) agent.model = parsed.model;
    if (parsed.allowUnsandboxed !== undefined) agent.allowUnsandboxed = parsed.allowUnsandboxed;

    return this.commit((emit) => {
      if (!parsed.permissionPolicyId) {
        const policy: Policy = {
          id: policyId!,
          name: `${parsed.name} policy`,
          scope: 'agent',
          rules: template.defaultPolicyRules.map((r) => ({ ...r })),
          createdAt: now,
        };
        this.store.put('policies', policy);
      }
      this.store.put('agents', agent);
      emit('agent.created', { agent }, { agentId });
      if (agent.allowUnsandboxed === true) {
        this.recordSandboxOptIn(emit, { agentId, workspaceId: workspaceIds[0], label: `agent "${agent.name}"` });
      }
      if (workspaceIds[0]) {
        const existing = this.store.list<Workstation>('workstations');
        const workstation: Workstation = {
          id: createId(),
          workspaceId: workspaceIds[0],
          agentId,
          label: parsed.name,
          x: (existing.length % 3) * 320,
          y: Math.floor(existing.length / 3) * 220,
          createdAt: now,
        };
        this.store.put('workstations', workstation);
        emit('layout.updated', { workstation }, { workspaceId: workspaceIds[0], agentId });
      }
      return agent;
    });
  }

  async updateAgent(id: string, patch: Record<string, unknown>): Promise<Agent> {
    const agent = this.getAgent(id);
    const parsed = parseWith(UpdateAgentRequestSchema, patch);
    if (parsed.adapterId && !this.adapters.has(parsed.adapterId)) throw badRequest(`Unknown adapter: ${parsed.adapterId}`);
    if (parsed.permissionPolicyId && !this.store.get('policies', parsed.permissionPolicyId)) {
      throw badRequest(`Unknown policy: ${parsed.permissionPolicyId}`);
    }
    if (parsed.workspaceIds) for (const wsId of parsed.workspaceIds) this.getWorkspace(wsId);
    if (parsed.status && parsed.status !== agent.status && !canTransition('agent', agent.status, parsed.status)) {
      throw conflict(`Invalid agent transition ${agent.status} → ${parsed.status}`);
    }
    const beforeAllowUnsandboxed = agent.allowUnsandboxed === true;
    return this.commit((emit) => {
      if (parsed.name !== undefined) agent.name = parsed.name;
      if (parsed.instructions !== undefined) agent.instructions = parsed.instructions;
      if (parsed.adapterId !== undefined) agent.adapterId = parsed.adapterId;
      if (parsed.providerProfileId !== undefined) agent.providerProfileId = parsed.providerProfileId;
      if (parsed.model !== undefined) agent.model = parsed.model;
      if (parsed.permissionPolicyId !== undefined) agent.permissionPolicyId = parsed.permissionPolicyId;
      if (parsed.workspaceIds !== undefined) agent.workspaceIds = parsed.workspaceIds;
      if (parsed.allowUnsandboxed !== undefined) agent.allowUnsandboxed = parsed.allowUnsandboxed;
      if (parsed.status !== undefined) agent.status = parsed.status;
      this.store.put('agents', agent);
      emit('agent.updated', { agent }, { agentId: id });
      if (agent.allowUnsandboxed === true && !beforeAllowUnsandboxed) {
        this.recordSandboxOptIn(emit, { agentId: id, workspaceId: agent.workspaceIds[0], label: `agent "${agent.name}"` });
      }
      return agent;
    });
  }

  async archiveAgent(id: string): Promise<Agent> {
    const agent = this.getAgent(id);
    if ([...this.activeProcs.values()].some((p) => p.agentId === id)) throw conflict('Agent has an active run');
    return this.commit((emit) => {
      agent.status = 'archived';
      agent.archivedAt = this.clock.iso();
      this.store.put('agents', agent);
      emit('agent.archived', { agent }, { agentId: id });
      return agent;
    });
  }

  async deleteAgent(id: string): Promise<void> {
    this.getAgent(id);
    if ([...this.activeProcs.values()].some((p) => p.agentId === id)) throw conflict('Agent has an active run');
    this.commit((emit) => {
      this.store.delete('agents', id);
      emit('agent.updated', { id, deleted: true }, { agentId: id });
    });
  }

  async sendAgentMessage(agentId: string, message: string): Promise<{ delivered: true; sessionId: string; runId: string }> {
    const entry = [...this.activeProcs.values()].find((p) => p.agentId === agentId);
    if (!entry) throw conflict('Agent has no live session');
    const adapter = this.adapters.get(entry.adapterId);
    const payload = adapter?.encodeInput
      ? adapter.encodeInput(message, entry.pty ? 'interactive' : 'managed')
      : message + (entry.pty ? '\r' : '\n');
    entry.handle.write(payload);
    this.commit((emit) => {
      emit('agent.message', { agentId, message, sessionId: entry.sessionId, runId: entry.runId }, { agentId, sessionId: entry.sessionId, runId: entry.runId });
    });
    return { delivered: true, sessionId: entry.sessionId, runId: entry.runId };
  }

  // ---- tasks ----------------------------------------------------------------

  async listTasks(): Promise<Task[]> {
    return this.store.list<Task>('tasks');
  }

  getTask(id: string): Task {
    const task = this.store.get<Task>('tasks', id);
    if (!task) throw notFound('Task');
    return task;
  }

  async createTask(input: Record<string, unknown>, opts: { createdBy?: 'human' | 'agent' } = {}): Promise<Task> {
    const parsed = parseWith(CreateTaskRequestSchema, input);
    this.getWorkspace(parsed.workspaceId);
    const tasks = this.store.list<Task>('tasks');
    const dependsOn = parsed.dependsOn ?? [];
    const id = createId();
    const depCheck = validateDependencies(tasks, id, dependsOn);
    if (!depCheck.ok) throw badRequest(depCheck.error);
    if (parsed.assigneeAgentId) {
      const agent = this.getAgent(parsed.assigneeAgentId);
      if (!agent.workspaceIds.includes(parsed.workspaceId)) {
        throw badRequest('Agent is not assigned to this workspace');
      }
    }
    const now = this.clock.iso();
    const task: Task = {
      id,
      workspaceId: parsed.workspaceId,
      title: parsed.title,
      description: parsed.description ?? '',
      status: parsed.assigneeAgentId ? 'assigned' : 'backlog',
      priority: parsed.priority ?? 1,
      dependsOn,
      createdBy: opts.createdBy ?? 'human',
      createdAt: now,
      updatedAt: now,
    };
    if (parsed.acceptanceCriteria) task.acceptanceCriteria = parsed.acceptanceCriteria;
    if (parsed.assigneeAgentId) task.assigneeAgentId = parsed.assigneeAgentId;
    if (parsed.budgetLimitUsd !== undefined) task.budgetLimitUsd = parsed.budgetLimitUsd;
    return this.commit((emit) => {
      this.store.put('tasks', task);
      emit('task.created', { task }, { taskId: id, workspaceId: task.workspaceId });
      return task;
    });
  }

  async updateTask(id: string, patch: Record<string, unknown>): Promise<Task> {
    const task = this.getTask(id);
    const parsed = parseWith(UpdateTaskRequestSchema, patch);
    if (parsed.dependsOn) {
      const others = this.store.list<Task>('tasks').filter((t) => t.id !== id);
      const check = validateDependencies(others, id, parsed.dependsOn);
      if (!check.ok) throw badRequest(check.error);
    }
    if (parsed.assigneeAgentId && typeof parsed.assigneeAgentId === 'string') {
      const agent = this.getAgent(parsed.assigneeAgentId);
      if (!agent.workspaceIds.includes(task.workspaceId)) throw badRequest('Agent is not assigned to this workspace');
    }
    if (parsed.status && parsed.status !== task.status && !canTransition('task', task.status, parsed.status)) {
      throw conflict(`Invalid task transition ${task.status} → ${parsed.status}`);
    }
    const becameDone = parsed.status === 'done' && task.status !== 'done';
    const updated = this.commit((emit) => {
      if (parsed.title !== undefined) task.title = parsed.title;
      if (parsed.description !== undefined) task.description = parsed.description;
      if (parsed.acceptanceCriteria !== undefined) task.acceptanceCriteria = parsed.acceptanceCriteria;
      if (parsed.priority !== undefined) task.priority = parsed.priority;
      if (parsed.dependsOn !== undefined) task.dependsOn = parsed.dependsOn;
      if (parsed.budgetLimitUsd !== undefined) task.budgetLimitUsd = parsed.budgetLimitUsd;
      if (parsed.assigneeAgentId === null) delete task.assigneeAgentId;
      else if (parsed.assigneeAgentId !== undefined) task.assigneeAgentId = parsed.assigneeAgentId;
      if (parsed.status !== undefined) {
        task.status = parsed.status;
        if (parsed.status === 'done') task.completedAt = this.clock.iso();
      }
      task.updatedAt = this.clock.iso();
      this.store.put('tasks', task);
      emit('task.updated', { task }, { taskId: id, workspaceId: task.workspaceId });
      if (becameDone) emit('task.completed', { taskId: id }, { taskId: id, workspaceId: task.workspaceId });
      return task;
    });
    if (becameDone && this.numSetting('autoDispatch', 1) === 1) {
      await this.dispatchReady().catch((err) => this.logger.warn('auto-dispatch failed', { error: String(err) }));
    }
    return updated;
  }

  async assignTask(id: string, agentId: string): Promise<Task> {
    const task = this.getTask(id);
    const agent = this.getAgent(agentId);
    if (!agent.workspaceIds.includes(task.workspaceId)) throw badRequest('Agent is not assigned to this workspace');
    if (agent.status === 'archived') throw conflict('Agent is archived');
    if ([...this.activeProcs.values()].some((p) => p.taskId === id)) throw conflict('Task has an active run');
    return this.commit((emit) => {
      task.assigneeAgentId = agentId;
      if (['backlog', 'ready', 'blocked', 'failed'].includes(task.status)) task.status = 'assigned';
      task.updatedAt = this.clock.iso();
      this.store.put('tasks', task);
      emit('task.updated', { task }, { taskId: id, workspaceId: task.workspaceId });
      return task;
    });
  }

  async cancelTask(id: string): Promise<Task> {
    const task = this.getTask(id);
    const active = [...this.activeProcs.values()].find((p) => p.taskId === id);
    if (active) await this.stopRun(active.runId);
    return this.commit((emit) => {
      if (task.status !== 'cancelled' && task.status !== 'done' && canTransition('task', task.status, 'cancelled')) {
        task.status = 'cancelled';
      }
      task.updatedAt = this.clock.iso();
      this.store.put('tasks', task);
      emit('task.cancelled', { taskId: id }, { taskId: id, workspaceId: task.workspaceId });
      emit('task.updated', { task }, { taskId: id, workspaceId: task.workspaceId });
      return task;
    });
  }

  /** Starts every assigned task whose dependencies are done and which has no active run. */
  async dispatchReady(): Promise<{ started: string[]; errors: { taskId: string; error: string }[] }> {
    const started: string[] = [];
    const errors: { taskId: string; error: string }[] = [];
    if (this.isHaltedState()) return { started, errors };
    const tasks = this.store.list<Task>('tasks');
    for (const task of tasks) {
      if (!task.assigneeAgentId) continue;
      if (['in_progress', 'review', 'done', 'cancelled'].includes(task.status)) continue;
      if (!isTaskReady(task, tasks)) {
        if (task.status === 'assigned' && !canTransition('task', task.status, 'blocked')) continue;
        continue;
      }
      if ([...this.activeProcs.values()].some((p) => p.taskId === task.id)) continue;
      try {
        await this.startRun({ taskId: task.id, agentId: task.assigneeAgentId });
        started.push(task.id);
      } catch (err) {
        errors.push({ taskId: task.id, error: (err as Error).message });
      }
    }
    return { started, errors };
  }

  // ---- runs -----------------------------------------------------------------

  async listRuns(): Promise<Run[]> {
    return this.store.list<Run>('runs').sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  }

  getRun(id: string): Run {
    const run = this.store.get<Run>('runs', id);
    if (!run) throw notFound('Run');
    return run;
  }

  private budgetsForContext(task?: Task): Budget[] {
    const budgets = this.store.list<Budget>('budgets');
    if (task?.budgetLimitUsd !== undefined) {
      budgets.push({
        id: `task-budget:${task.id}`,
        scope: 'task',
        scopeId: task.id,
        window: 'total',
        limitUsd: task.budgetLimitUsd,
        actionOnBreach: 'stop',
        createdAt: this.clock.iso(),
      });
    }
    return budgets;
  }

  private findActiveRunForTask(taskId: string): ActiveProc | undefined {
    return [...this.activeProcs.values()].find((p) => p.taskId === taskId);
  }

  private resolveBaseRef(task: Task, workspace: Workspace): string {
    const runs = this.store.list<Run>('runs');
    let baseRef = workspace.defaultBranch;
    for (const depId of task.dependsOn) {
      const depRuns = runs
        .filter((r) => r.taskId === depId && r.status === 'completed')
        .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
      const latest = depRuns[0];
      if (latest) {
        baseRef = latest.branch;
        break;
      }
    }
    return baseRef;
  }

  async startRun(input: {
    taskId: string;
    agentId?: string;
    mode?: AdapterMode;
    resumeFromRunId?: string;
  }): Promise<Run> {
    if (this.isHaltedState()) throw policyBlocked('engine_halted', 'Engine is halted — resume before dispatching runs');
    const task = this.getTask(input.taskId);
    if (this.startingTasks.has(task.id)) throw conflict('Task is already starting');
    if (this.findActiveRunForTask(task.id)) throw conflict('Task already has an active run');
    if (task.dependsOn.length) {
      const tasks = this.store.list<Task>('tasks');
      const blocking = task.dependsOn.filter((depId) => {
        const dep = tasks.find((t) => t.id === depId);
        return !dep || dep.status !== 'done';
      });
      if (blocking.length) {
        const titles = blocking.map((id) => tasks.find((t) => t.id === id)?.title ?? id);
        throw badRequest(`Task is blocked by unfinished dependencies: ${titles.join(', ')}`, 'dependency_not_done');
      }
    }
    this.startingTasks.add(task.id);
    try {
      return await this.startRunInternal(input);
    } finally {
      this.startingTasks.delete(task.id);
    }
  }

  private async startRunInternal(input: {
    taskId: string;
    agentId?: string;
    mode?: AdapterMode;
    resumeFromRunId?: string;
  }): Promise<Run> {
    if (this.isHaltedState()) throw policyBlocked('engine_halted', 'Engine is halted — resume before dispatching runs');
    const task = this.getTask(input.taskId);
    const agentId = input.agentId ?? task.assigneeAgentId;
    if (!agentId) throw badRequest('Task has no assigned agent');
    const agent = this.getAgent(agentId);
    const workspace = this.getWorkspace(task.workspaceId);
    if (agent.status === 'archived') throw conflict('Agent is archived');
    if (agent.status === 'paused') throw conflict('Agent is paused — resume the agent before dispatching');
    if (!agent.workspaceIds.includes(task.workspaceId)) throw badRequest('Agent is not assigned to this workspace');
    if (this.findActiveRunForTask(task.id)) throw conflict('Task already has an active run');

    const maxGlobal = this.numSetting('maxConcurrentGlobal', 8);
    const maxAgent = this.numSetting('maxConcurrentPerAgent', 2);
    const maxWorkspace = this.numSetting('maxConcurrentPerWorkspace', 4);
    const active = [...this.activeProcs.values()];
    if (active.length >= maxGlobal) throw conflict('Global concurrency limit reached');
    if (active.filter((p) => p.agentId === agentId).length >= maxAgent) throw conflict('Agent concurrency limit reached');
    if (active.filter((p) => p.workspaceId === workspace.id).length >= maxWorkspace) {
      throw conflict('Workspace concurrency limit reached');
    }

    const priorRun = input.resumeFromRunId ? this.getRun(input.resumeFromRunId) : undefined;
    const priorSession = priorRun ? this.store.get<Session>('sessions', priorRun.sessionId) : undefined;

    // Budget pre-check.
    const preEval = evaluateBudgets({
      entries: this.store.list<LedgerEntry>('ledger'),
      budgets: this.budgetsForContext(task),
      now: this.clock.now(),
      context: { taskId: task.id, agentId, workspaceId: workspace.id },
    });
    if (preEval.level === 'breach') {
      const b = preEval.breached[0];
      throw policyBlocked('budget_exceeded', `Budget exceeded (${b.scope}${b.scopeId ? ': ' + b.scopeId : ''} limit $${b.limitUsd})`);
    }

    const adapter = this.adapters.get(agent.adapterId);
    if (!adapter) throw badRequest(`Unknown adapter: ${agent.adapterId}`);
    const mode: AdapterMode = input.mode ?? priorRun?.mode ?? (adapter.capabilities.structuredEvents ? 'managed' : 'interactive');
    if (mode === 'managed' && !adapter.capabilities.structuredEvents) {
      throw badRequest(`Adapter ${adapter.id} does not support managed (structured) mode`);
    }
    if (mode === 'interactive' && !adapter.capabilities.interactivePty) {
      throw badRequest(`Adapter ${adapter.id} does not support interactive PTY mode`);
    }
    const probe = await adapter.probe();
    if (!probe.installed) {
      throw badRequest(`${adapter.name} is not installed or not on PATH${probe.notes ? ` (${probe.notes})` : ''}`, 'adapter_not_installed');
    }

    const caps = this.processHost.capabilities();
    const tier = caps.sandboxTier;
    const allowUnsandboxed = workspace.allowUnsandboxed || agent.allowUnsandboxed === true;
    if (tier === 'none' && !allowUnsandboxed) {
      throw policyBlocked(
        'sandbox_unavailable',
        `${caps.sandboxReason}. Unsandboxed execution requires explicit opt-in in workspace or agent settings.`,
      );
    }

    let resumeHandle: string | undefined;
    if (priorRun) {
      if (!priorSession?.adapterSessionHandle || !adapter.capabilities.sessionResume || !adapter.buildResume) {
        throw badRequest('Session cannot be resumed by this adapter');
      }
      resumeHandle = priorSession.adapterSessionHandle;
    }

    const runId = createId();
    const sessionId = createId();
    const baseRef = priorRun ? priorRun.baseRef : this.resolveBaseRef(task, workspace);
    const branch = priorRun ? priorRun.branch : `openstudio/${slugify(task.title)}-${shortId(runId)}`;
    const worktreePath = priorRun ? priorRun.worktreePath : join(this.dataDir, 'worktrees', workspace.id, runId);
    let gitDir = '';
    try {
      gitDir = this.git.resolveGitDir(workspace.repoPath);
    } catch {
      gitDir = '';
    }
    const now = this.clock.iso();
    const session: Session = {
      id: sessionId,
      agentId,
      workspaceId: workspace.id,
      runId,
      adapterId: adapter.id,
      mode,
      status: 'connecting',
      cwd: worktreePath,
      sandboxTier: tier,
      recoveryState: 'none',
      startedAt: now,
    };
    const run: Run = {
      id: runId,
      taskId: task.id,
      agentId,
      sessionId,
      workspaceId: workspace.id,
      branch,
      worktreePath,
      baseRef,
      status: 'queued',
      sandboxTier: tier,
      mode,
      startedAt: now,
      costUsd: 0,
      inputTokens: 0,
      outputTokens: 0,
      usageSource: 'unavailable',
    };

    this.commit((emit) => {
      this.store.put('sessions', session);
      this.store.put('runs', run);
      if (task.status !== 'in_progress') {
        if (canTransition('task', task.status, 'in_progress')) task.status = 'in_progress';
        else if (canTransition('task', task.status, 'assigned')) {
          task.status = 'assigned';
          task.status = 'in_progress';
        } else {
          throw conflict(`Task cannot start from status ${task.status}`);
        }
        task.updatedAt = now;
        this.store.put('tasks', task);
        emit('task.updated', { task }, { taskId: task.id, workspaceId: task.workspaceId });
      }
      if (agent.status !== 'working') {
        agent.status = 'working';
        this.store.put('agents', agent);
        emit('agent.updated', { agent }, { agentId });
      }
      emit('run.queued', { run }, { runId, sessionId, taskId: task.id, agentId, workspaceId: workspace.id });
    });

    try {
      if (!priorRun || !existsSync(worktreePath)) {
        this.git.createWorktree({ repoPath: workspace.repoPath, worktreePath, branch, baseRef });
      }
    } catch (err) {
      const message = `Worktree creation failed: ${(err as Error).message}`;
      this.commit((emit) => {
        run.status = 'failed';
        run.endedAt = this.clock.iso();
        run.error = message;
        this.store.put('runs', run);
        session.status = 'closed';
        session.endedAt = run.endedAt;
        this.store.put('sessions', session);
        if (task.status === 'in_progress' && canTransition('task', task.status, 'assigned')) {
          task.status = 'assigned';
          task.updatedAt = run.endedAt;
          this.store.put('tasks', task);
          emit('task.updated', { task }, { taskId: task.id, workspaceId: task.workspaceId });
        }
        agent.status = 'idle';
        this.store.put('agents', agent);
        emit('agent.updated', { agent }, { agentId });
        emit('session.ended', { sessionId }, { sessionId, runId });
        emit('run.failed', { runId, error: message }, { runId, sessionId, taskId: task.id, agentId });
      });
      throw new OpenStudioError(500, 'worktree_failed', message);
    }

    if (priorRun) {
      priorRun.recoveryOutcome = 'resumed';
      this.store.put('runs', priorRun);
    }

    // Build context bundle.
    const knowledge = this.store
      .list<KnowledgeEntry>('knowledge')
      .filter((k) => k.workspaceId === workspace.id && k.status === 'accepted');
    const handoffs = task.dependsOn
      .map((depId) => {
        const dep = this.store.get<Task>('tasks', depId);
        if (!dep) return null;
        const depRun = this.store
          .list<Run>('runs')
          .filter((r) => r.taskId === depId && r.summary)
          .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];
        return depRun ? { taskId: depId, title: dep.title, summary: depRun.summary ?? '' } : null;
      })
      .filter((h): h is { taskId: string; title: string; summary: string } => !!h);
    const bundle = buildContextBundle({
      runId,
      task,
      agent,
      knowledge,
      handoffs,
      maxTokens: this.numSetting('contextMaxTokens', 4000),
      now,
    });
    this.commit((emit) => {
      this.store.put('contextBundles', bundle);
      emit('context.bundle_created', { bundleId: bundle.id, runId, tokenEstimate: bundle.tokenEstimate }, { runId, taskId: task.id, agentId });
    });

    let provider: ProviderProfile | undefined;
    let providerSecrets: Record<string, string> | undefined;
    if (agent.providerProfileId) {
      provider = this.store.get<ProviderProfile>('providers', agent.providerProfileId);
      if (provider?.credentialRef) {
        try {
          const secret = await this.vault.getSecret(provider.credentialRef);
          if (secret) providerSecrets = { apiKey: secret };
        } catch {
          /* vault locked — provider env omitted; harness will report auth failure */
        }
      }
    }

    const bridgeToken = randomBytes(24).toString('hex');
    const bridgeTokenHash = hashToken(bridgeToken);
    this.bridgeTokens.set(bridgeTokenHash, { runId, sessionId, agentId, taskId: task.id, workspaceId: workspace.id });

    const mcpServerHostPath = join(this.repoRoot, 'src', 'bridge', 'mcp-server.mjs');
    const agentCliHostPath = join(this.repoRoot, 'src', 'bridge', 'agent-cli.mjs');
    const sandboxed = tier === 'linux-namespaces';
    const supportFiles = adapter.supportFiles?.() ?? [];
    const readOnlyPaths = sandboxed
      ? [...[mcpServerHostPath, agentCliHostPath], ...supportFiles].filter((p) => existsSync(p))
      : [];
    const hostReadDirs = new Set<string>();
    if (probe.executablePath) {
      hostReadDirs.add(dirname(probe.executablePath));
      try {
        hostReadDirs.add(dirname(realpathSync(probe.executablePath)));
      } catch {
        /* keep original */
      }
    }
    const readOnlyHostPaths = [...hostReadDirs].filter((d) => d && d !== '/');
    const startSpec: SessionStartSpec = {
      runId,
      sessionId,
      taskId: task.id,
      workspaceId: workspace.id,
      agentId,
      worktreePath,
      repoPath: workspace.repoPath,
      gitDir,
      instructions: agent.instructions,
      taskTitle: task.title,
      taskDescription: task.description,
      contextPrompt: bundle.instructions,
      bridgeToken,
      apiBaseUrl: this.apiBaseUrl,
      bridgeServerCommand: sandboxed
        ? { command: process.execPath, args: ['/home/agent/mcp-server.mjs'] }
        : { command: process.execPath, args: [mcpServerHostPath] },
      bridgeCliPath: sandboxed ? '/home/agent/agent-cli.mjs' : agentCliHostPath,
      mode,
      sandboxed,
    };
    if (agent.model) startSpec.model = agent.model;
    if (provider) startSpec.provider = provider;
    if (providerSecrets) startSpec.providerSecrets = providerSecrets;
    if (resumeHandle) startSpec.resumeHandle = resumeHandle;

    let procSpec;
    try {
      procSpec = resumeHandle ? adapter.buildResume!(resumeHandle, startSpec, mode) : adapter.buildStart(startSpec, mode);
    } catch (err) {
      this.bridgeTokens.delete(bridgeTokenHash);
      this.failRunBeforeSpawn(runId, sessionId, agentId, task.id, workspace.id, `Adapter setup failed: ${(err as Error).message}`);
      throw err;
    }

    const wallClockMs = this.numSetting('runTimeoutMs', 7_200_000);
    const finalSpec = {
      ...procSpec,
      env: { ...procSpec.env },
      limits: { ...(procSpec.limits ?? {}), wallClockMs },
      sandbox: {
        tier,
        allowUnsandboxed,
        worktreePath,
        ...(gitDir ? { gitDir } : {}),
        harnessPaths: adapter.harnessPaths(),
        readOnlyPaths,
        readOnlyHostPaths,
        allowNetwork: this.numSetting('sandboxAllowNetwork', 1) !== 0,
      },
    };

    let handle;
    try {
      handle = this.processHost.spawn(finalSpec);
    } catch (err) {
      this.bridgeTokens.delete(bridgeTokenHash);
      const message = (err as Error).message;
      this.failRunBeforeSpawn(runId, sessionId, agentId, task.id, workspace.id, `Failed to start process: ${message}`);
      throw err;
    }

    const entry: ActiveProc = {
      runId,
      sessionId,
      agentId,
      taskId: task.id,
      workspaceId: workspace.id,
      handle,
      adapterId: adapter.id,
      pty: procSpec.pty !== null,
      buffer: '',
      completionRequested: false,
      bridgeTokenHash,
    };
    if (wallClockMs > 0) {
      entry.timer = setTimeout(() => {
        if (this.activeProcs.get(runId)) {
          this.stopRunInternal(runId, 'failed', `Run exceeded wall-clock timeout of ${wallClockMs} ms`);
        }
      }, wallClockMs);
      entry.timer.unref?.();
    }
    this.activeProcs.set(runId, entry);

    const runningNow = this.clock.iso();
    this.commit((emit) => {
      run.status = 'running';
      this.store.put('runs', run);
      session.status = 'live';
      session.lastHeartbeatAt = runningNow;
      this.store.put('sessions', session);
      const startTime = this.processHost.processStartTime(handle.pid);
      const procRecord: ProcessRecordDoc = {
        id: runId,
        pid: handle.pid,
        sessionId,
        runId,
        startedAt: runningNow,
        ...(startTime ? { startTime } : {}),
      };
      this.store.put('processes', procRecord);
      emit('run.started', { runId, taskId: task.id, agentId, sessionId, pid: handle.pid, sandboxTier: tier, mode }, { runId, sessionId, taskId: task.id, agentId, workspaceId: workspace.id });
      emit('session.started', { sessionId, runId }, { sessionId, runId, agentId });
    });

    handle.onData((chunk) => this.handleOutput(runId, chunk));
    handle.onExit((info) => {
      void this.handleExit(runId, info).catch((err) => this.logger.error('handleExit error', { error: String(err) }));
    });

    const initial = adapter.initialInput?.({ ...startSpec, mode });
    if (initial) handle.write(initial);

    return this.getRun(runId);
  }

  private failRunBeforeSpawn(runId: string, sessionId: string, agentId: string, taskId: string, workspaceId: string, message: string): void {
    this.commit((emit) => {
      const run = this.store.get<Run>('runs', runId);
      const session = this.store.get<Session>('sessions', sessionId);
      const agent = this.store.get<Agent>('agents', agentId);
      const task = this.store.get<Task>('tasks', taskId);
      const now = this.clock.iso();
      if (run) {
        run.status = 'failed';
        run.endedAt = now;
        run.error = message;
        this.store.put('runs', run);
      }
      if (session) {
        session.status = 'closed';
        session.endedAt = now;
        this.store.put('sessions', session);
        emit('session.ended', { sessionId }, { sessionId, runId });
      }
      if (task && task.status === 'in_progress' && canTransition('task', task.status, 'assigned')) {
        task.status = 'assigned';
        task.updatedAt = now;
        this.store.put('tasks', task);
        emit('task.updated', { task }, { taskId, workspaceId });
      }
      if (agent && agent.status === 'working') {
        agent.status = 'idle';
        this.store.put('agents', agent);
        emit('agent.updated', { agent }, { agentId });
      }
      if (run) emit('run.failed', { runId, error: message }, { runId, sessionId, taskId, agentId, workspaceId });
    });
  }

  private handleOutput(runId: string, chunk: string): void {
    const entry = this.activeProcs.get(runId);
    const run = this.store.get<Run>('runs', runId);
    if (!entry || !run) return;
    const redacted = this.vault.redactText(chunk);
    this.appendTerminal(entry.sessionId, redacted);
    this.publishTransient('terminal.data', { sessionId: entry.sessionId, runId, chunk: redacted }, { sessionId: entry.sessionId, runId });
    if (isTerminalRunStatus(run.status)) return;
    const adapter = this.adapters.get(entry.adapterId);
    if (!adapter) return;
    const events: AdapterEvent[] = [];
    if (entry.pty) {
      events.push(...adapter.parseOutput({ stream: 'pty', data: chunk }));
    } else {
      entry.buffer += chunk;
      let idx: number;
      while ((idx = entry.buffer.indexOf('\n')) >= 0) {
        const line = entry.buffer.slice(0, idx);
        entry.buffer = entry.buffer.slice(idx + 1);
        if (!line.trim()) continue;
        events.push(...adapter.parseOutput({ stream: 'stdout', data: line }));
      }
    }
    for (const ev of events) this.handleAdapterEvent(entry, ev);
  }

  private handleAdapterEvent(entry: ActiveProc, ev: AdapterEvent): void {
    const run = this.store.get<Run>('runs', entry.runId);
    if (!run) return;
    if (isTerminalRunStatus(run.status)) return;
    switch (ev.type) {
      case 'usage':
        this.recordUsage(entry, ev);
        break;
      case 'assistant_message': {
        const text = this.vault.redactText(ev.text).slice(0, 4000);
        this.setActivity(entry.agentId, { status: 'working', note: text.slice(0, 200) });
        this.commit((emit) => {
          emit('run.output', { runId: entry.runId, kind: 'assistant', text }, { runId: entry.runId, sessionId: entry.sessionId, taskId: entry.taskId, agentId: entry.agentId });
        });
        break;
      }
      case 'tool_call': {
        this.setActivity(entry.agentId, { status: 'working', note: `tool: ${ev.name}` });
        const input = this.vault.redactText(JSON.stringify(ev.input ?? null)).slice(0, 2000);
        this.commit((emit) => {
          emit('run.output', { runId: entry.runId, kind: 'tool_call', name: ev.name, input }, { runId: entry.runId, sessionId: entry.sessionId, taskId: entry.taskId, agentId: entry.agentId });
        });
        break;
      }
      case 'tool_result': {
        const output = this.vault.redactText(JSON.stringify(ev.output ?? null)).slice(0, 2000);
        this.commit((emit) => {
          emit('run.output', { runId: entry.runId, kind: 'tool_result', name: ev.name, output }, { runId: entry.runId, sessionId: entry.sessionId, taskId: entry.taskId, agentId: entry.agentId });
        });
        break;
      }
      case 'session_handle': {
        this.commit((emit) => {
          const session = this.store.get<Session>('sessions', entry.sessionId);
          if (!session) return;
          session.adapterSessionHandle = ev.handle;
          this.store.put('sessions', session);
          emit('run.status', { runId: entry.runId, sessionId: entry.sessionId, adapterSessionHandle: ev.handle }, { runId: entry.runId, sessionId: entry.sessionId });
        });
        break;
      }
      case 'raw_output': {
        const data = this.vault.redactText(ev.data).slice(0, 1000);
        this.commit((emit) => {
          emit('run.output', { runId: entry.runId, kind: 'raw', data }, { runId: entry.runId, sessionId: entry.sessionId, taskId: entry.taskId, agentId: entry.agentId });
        });
        break;
      }
      case 'error': {
        const message = this.vault.redactText(ev.message).slice(0, 500);
        run.error = message;
        this.store.put('runs', run);
        this.commit((emit) => {
          emit('run.output', { runId: entry.runId, kind: 'error', message }, { runId: entry.runId, sessionId: entry.sessionId, taskId: entry.taskId, agentId: entry.agentId });
        });
        break;
      }
      case 'completed': {
        this.markCompletion(entry, ev.summary ?? 'Adapter reported completion');
        break;
      }
      case 'status':
      case 'approval_request':
      case 'terminal_output':
      default:
        break;
    }
  }

  private setActivity(agentId: string, item: { status: string; note: string }): void {
    this.activity.set(agentId, { ...item, at: this.clock.iso() });
  }

  private recordUsage(entry: ActiveProc, ev: Extract<AdapterEvent, { type: 'usage' }>): void {
    const run = this.store.get<Run>('runs', entry.runId);
    const task = this.store.get<Task>('tasks', entry.taskId);
    const agent = this.store.get<Agent>('agents', entry.agentId);
    if (!run || !agent) return;
    const provider = agent.providerProfileId ? this.store.get<ProviderProfile>('providers', agent.providerProfileId) : undefined;
    const model = ev.model ?? agent.model;
    const reportedCost = ev.costUsd;
    const costUsd = reportedCost !== undefined ? reportedCost : this.estimateCost(model, ev.inputTokens, ev.outputTokens);
    // Costs calculated from the local pricing table (or unknown, 0) are always marked estimated.
    const source: LedgerEntry['source'] = reportedCost !== undefined ? 'adapter_reported' : 'estimated';
    const ledgerEntry: LedgerEntry = {
      id: createId(),
      runId: run.id,
      taskId: run.taskId,
      agentId: run.agentId,
      workspaceId: run.workspaceId,
      inputTokens: ev.inputTokens,
      outputTokens: ev.outputTokens,
      costUsd: round6(Math.max(0, costUsd)),
      source,
      ts: this.clock.iso(),
    };
    if (provider) ledgerEntry.providerProfileId = provider.id;
    if (model) ledgerEntry.model = model;
    this.commit((emit) => {
      this.store.put('ledger', ledgerEntry);
      run.costUsd = round6(run.costUsd + ledgerEntry.costUsd);
      run.inputTokens += ev.inputTokens;
      run.outputTokens += ev.outputTokens;
      run.usageSource = source;
      this.store.put('runs', run);
      emit('ledger.entry', { entry: ledgerEntry }, { runId: run.id, sessionId: entry.sessionId, taskId: run.taskId, agentId: run.agentId, workspaceId: run.workspaceId });
    });

    const evaluation = evaluateBudgets({
      entries: this.store.list<LedgerEntry>('ledger'),
      budgets: this.budgetsForContext(task),
      now: this.clock.now(),
      context: { runId: run.id, taskId: run.taskId, agentId: run.agentId, workspaceId: run.workspaceId },
    });
    for (const budget of evaluation.thresholds) {
      const key = `${budget.id}:${budget.window === 'run' || budget.window === 'day' ? run.id : budget.window}`;
      if (this.thresholdNotified.has(key)) continue;
      this.thresholdNotified.add(key);
      this.commit((emit) => {
        emit('budget.threshold', { budgetId: budget.id, scope: budget.scope, limitUsd: budget.limitUsd, spentUsd: evaluation.spent[budget.id] ?? 0 }, { runId: run.id, agentId: run.agentId });
      });
    }
    if (evaluation.level === 'breach') {
      const budget = evaluation.breached[0];
      this.commit((emit) => {
        emit('budget.crossed', { budgetId: budget.id, scope: budget.scope, limitUsd: budget.limitUsd, spentUsd: evaluation.spent[budget.id] ?? 0 }, { runId: run.id, agentId: run.agentId });
      });
      const reason = `Budget breach (${budget.scope}${budget.scopeId ? ': ' + budget.scopeId : ''}, limit $${budget.limitUsd})`;
      if (budget.actionOnBreach === 'halt') {
        void this.halt(reason);
      } else {
        this.stopRunInternal(run.id, 'budget_stopped', reason);
      }
    }
  }

  private estimateCost(model: string | undefined, inputTokens: number, outputTokens: number): number {
    const pricing = this.jsonSetting<Record<string, { inputPerMillion?: number; outputPerMillion?: number }>>('pricing');
    if (!pricing) return 0;
    const price = (model && pricing[model]) || pricing.default;
    if (!price) return 0;
    return ((inputTokens * (price.inputPerMillion ?? 0)) + (outputTokens * (price.outputPerMillion ?? 0))) / 1_000_000;
  }

  async getPricing(): Promise<PricingTable> {
    return this.jsonSetting<PricingTable>('pricing') ?? {};
  }

  async setPricing(pricing: Record<string, unknown>): Promise<PricingTable> {
    const parsed = parseWith(SetPricingRequestSchema, { pricing });
    const value = parsed.pricing as PricingTable;
    this.commit(() => {
      this.store.setSetting('pricing', JSON.stringify(value));
    });
    return value;
  }

  private appendTerminal(sessionId: string, chunk: string): void {
    let buf = this.terminalBuffers.get(sessionId);
    if (!buf) {
      buf = { chunks: [], bytes: 0, logPath: join(this.dataDir, 'logs', `${sessionId}.log`) };
      this.terminalBuffers.set(sessionId, buf);
    }
    buf.chunks.push(chunk);
    buf.bytes += chunk.length;
    while (buf.bytes > MAX_TERMINAL_MEMORY_BYTES && buf.chunks.length > 1) {
      const removed = buf.chunks.shift()!;
      buf.bytes -= removed.length;
    }
    try {
      if (existsSync(buf.logPath) && statSync(buf.logPath).size >= MAX_TERMINAL_LOG_BYTES) return;
      appendFileSync(buf.logPath, chunk, { mode: 0o600 });
    } catch {
      /* log write best effort */
    }
  }

  getTerminalHistory(sessionId: string): string {
    const buf = this.terminalBuffers.get(sessionId);
    if (buf && buf.chunks.length) return buf.chunks.join('');
    const logPath = join(this.dataDir, 'logs', `${sessionId}.log`);
    try {
      if (existsSync(logPath)) {
        const content = readFileSync(logPath, 'utf8');
        return content.slice(-MAX_TERMINAL_MEMORY_BYTES);
      }
    } catch {
      /* ignore */
    }
    return '';
  }

  private markCompletion(entry: ActiveProc, summary: string): void {
    if (entry.completionRequested) return;
    entry.completionRequested = true;
    entry.completionSummary = summary;
    const run = this.store.get<Run>('runs', entry.runId);
    if (!run || isTerminalRunStatus(run.status)) return;
    // Interactive PTY sessions stay open after the task is reported done; end the process so the run can settle.
    if (entry.pty) {
      setTimeout(() => {
        try {
          entry.handle.kill('SIGTERM');
        } catch {
          /* already gone */
        }
      }, 150).unref?.();
    }
  }

  private async handleExit(runId: string, info: { code: number | null; signal: string | null; error?: string }): Promise<void> {
    const entry = this.activeProcs.get(runId);
    if (!entry) return;
    this.activeProcs.delete(runId);
    if (entry.timer) clearTimeout(entry.timer);
    this.bridgeTokens.delete(entry.bridgeTokenHash);
    this.store.delete('processes', runId);
    const run = this.store.get<Run>('runs', runId);
    if (!run) return;

    // Flush any trailing managed-mode line.
    if (!entry.pty && entry.buffer.trim()) {
      const adapter = this.adapters.get(entry.adapterId);
      if (adapter && !isTerminalRunStatus(run.status)) {
        const events = adapter.parseOutput({ stream: 'stdout', data: entry.buffer.trim() });
        entry.buffer = '';
        for (const ev of events) this.handleAdapterEvent(entry, ev);
      }
    }

    const freshRun = this.store.get<Run>('runs', runId)!;
    if (isTerminalRunStatus(freshRun.status)) {
      this.commit((emit) => {
        const session = this.store.get<Session>('sessions', entry.sessionId);
        if (session && session.status !== 'closed') {
          session.status = 'closed';
          session.endedAt = this.clock.iso();
          this.store.put('sessions', session);
          emit('session.ended', { sessionId: entry.sessionId }, { sessionId: entry.sessionId, runId });
        }
        this.markAgentIdleIfFree(entry.agentId, emit);
      });
      return;
    }

    let dirty = false;
    let commits = freshRun.commits ?? 0;
    try {
      if (existsSync(freshRun.worktreePath)) {
        const status = this.git.status(freshRun.worktreePath, freshRun.baseRef);
        dirty = status.dirty;
        commits = status.commitsAhead;
      }
    } catch {
      /* worktree may be gone */
    }
    const completed = entry.completionRequested;
    const now = this.clock.iso();
    const approvalDecisions: ApprovalDecisionNotice[] = [];

    this.commit((emit) => {
      const current = this.store.get<Run>('runs', runId)!;
      if (isTerminalRunStatus(current.status)) return;
      const session = this.store.get<Session>('sessions', entry.sessionId);
      const task = this.store.get<Task>('tasks', entry.taskId);
      const agent = this.store.get<Agent>('agents', entry.agentId);
      current.exitCode = info.code ?? undefined;
      current.commits = commits;
      current.endedAt = now;
      if (completed && entry.completionSummary) current.summary = entry.completionSummary;
      if (session) {
        session.status = 'closed';
        session.endedAt = now;
        this.store.put('sessions', session);
        emit('session.ended', { sessionId: session.id }, { sessionId: session.id, runId });
      }
      if (completed) {
        if (dirty) {
          current.status = 'needs_commit';
          current.error = 'Uncommitted changes remain — commit them or request an approved snapshot commit';
          this.store.put('runs', current);
          emit('run.needs_commit', { runId, taskId: current.taskId, branch: current.branch }, { runId, sessionId: entry.sessionId, taskId: current.taskId, agentId: entry.agentId });
        } else {
          current.status = 'completed';
          this.store.put('runs', current);
          if (task && task.status === 'in_progress' && canTransition('task', task.status, 'review')) {
            task.status = 'review';
            task.updatedAt = now;
            this.store.put('tasks', task);
            emit('task.updated', { task }, { taskId: task.id, workspaceId: task.workspaceId });
          }
          emit('run.completed', { runId, taskId: current.taskId, agentId: entry.agentId, summary: current.summary ?? '', commits }, { runId, sessionId: entry.sessionId, taskId: current.taskId, agentId: entry.agentId });
        }
      } else if (info.code === 0) {
        current.status = 'needs_attention';
        current.error = 'Process exited without calling task_complete — operator confirmation required';
        this.store.put('runs', current);
        emit('run.needs_attention', { runId, reason: 'no_completion_signal' }, { runId, sessionId: entry.sessionId, taskId: current.taskId, agentId: entry.agentId });
      } else {
        current.status = 'failed';
        current.error =
          current.error ??
          info.error ??
          `Process exited with code ${info.code ?? 'null'}${info.signal ? ` (signal ${info.signal})` : ''}`;
        this.store.put('runs', current);
        if (task && task.status === 'in_progress' && canTransition('task', task.status, 'failed')) {
          task.status = 'failed';
          task.updatedAt = now;
          this.store.put('tasks', task);
          emit('task.updated', { task }, { taskId: task.id, workspaceId: task.workspaceId });
        }
        emit('run.failed', { runId, error: current.error }, { runId, sessionId: entry.sessionId, taskId: current.taskId, agentId: entry.agentId });
      }
      void agent;
      this.autoDenyPendingApprovals(emit, (a) => a.runId === runId, `Run ${current.status}`, approvalDecisions, 'system');
      this.markAgentIdleIfFree(entry.agentId, emit);
    });
    this.resolveApprovalDecisions(approvalDecisions);
  }

  private markAgentIdleIfFree(
    agentId: string,
    emit: (type: string, data: Record<string, unknown>, ctx?: Record<string, string | undefined>) => EventEnvelope,
  ): void {
    const stillActive = [...this.activeProcs.values()].some((p) => p.agentId === agentId);
    if (stillActive) return;
    const agent = this.store.get<Agent>('agents', agentId);
    if (!agent || agent.status === 'archived' || agent.status === 'paused') return;
    if (agent.status !== 'idle') {
      agent.status = 'idle';
      this.store.put('agents', agent);
      emit('agent.updated', { agent }, { agentId });
    }
    this.activity.delete(agentId);
  }

  private stopRunInternal(runId: string, status: 'cancelled' | 'halted' | 'budget_stopped' | 'failed', message?: string): Run | undefined {
    const run = this.store.get<Run>('runs', runId);
    if (!run || isTerminalRunStatus(run.status)) return run;
    const entry = this.activeProcs.get(runId);
    const now = this.clock.iso();
    const approvalDecisions: ApprovalDecisionNotice[] = [];
    this.commit((emit) => {
      const current = this.store.get<Run>('runs', runId)!;
      if (isTerminalRunStatus(current.status)) return;
      current.status = status;
      current.endedAt = now;
      if (message) current.error = message;
      this.store.put('runs', current);
      const task = this.store.get<Task>('tasks', current.taskId);
      if (task && task.status === 'in_progress' && canTransition('task', task.status, 'blocked')) {
        task.status = 'blocked';
        task.updatedAt = now;
        this.store.put('tasks', task);
        emit('task.updated', { task }, { taskId: task.id, workspaceId: task.workspaceId });
      }
      const session = this.store.get<Session>('sessions', current.sessionId);
      if (session && session.status !== 'closed') {
        session.status = 'closed';
        session.endedAt = now;
        this.store.put('sessions', session);
        emit('session.ended', { sessionId: session.id }, { sessionId: session.id, runId });
      }
      emit(eventForStop(status), { runId, taskId: current.taskId, agentId: current.agentId, reason: message ?? status }, { runId, sessionId: current.sessionId, taskId: current.taskId, agentId: current.agentId, workspaceId: current.workspaceId });
      this.autoDenyPendingApprovals(emit, (a) => a.runId === runId, `Run ${status}: ${message ?? status}`, approvalDecisions, 'system');
      this.markAgentIdleIfFree(current.agentId, emit);
    });
    this.resolveApprovalDecisions(approvalDecisions);
    this.bridgeTokens.delete(entry?.bridgeTokenHash ?? '');
    if (entry) {
      this.activity.delete(entry.agentId);
      void this.killEntry(entry);
    }
    return this.store.get<Run>('runs', runId);
  }

  private killEntry(entry: ActiveProc): Promise<void> {
    if (entry.killPromise) return entry.killPromise;
    entry.killing = true;
    entry.killPromise = (async () => {
      const pid = entry.handle.pid;
      if (!pid) return;
      const tracked = new Set<number>([pid]);
      const collect = (): void => {
        for (const d of this.processHost.descendants(pid)) tracked.add(d);
        for (const t of [...tracked]) {
          if (t === pid) continue;
          for (const d of this.processHost.descendants(t)) tracked.add(d);
        }
      };
      const anyAlive = (): boolean => [...tracked].some((t) => this.processHost.isAlive(t));
      const grace = Math.max(50, this.numSetting('stopGraceMs', 5000));
      const stage = async (signal: NodeJS.Signals): Promise<void> => {
        // Re-scan descendants BEFORE signalling the leader: sandboxed children live in their own
        // session/PID tree and would be reparented (and lost) if the outer bwrap exits first.
        collect();
        await this.processHost.killTree(pid, signal, { include: [...tracked] });
      };
      try {
        await stage('SIGINT');
        await sleep(grace);
        if (anyAlive()) await stage('SIGTERM');
        await sleep(grace);
        if (anyAlive()) {
          await stage('SIGKILL');
          await sleep(Math.min(grace, 250));
          if (anyAlive()) {
            collect();
            await this.processHost.killTree(pid, 'SIGKILL', { include: [...tracked] });
            await sleep(100);
          }
        }
      } catch {
        /* best effort */
      }
    })();
    return entry.killPromise;
  }

  async stopRun(runId: string): Promise<Run> {
    const run = this.getRun(runId);
    if (isTerminalRunStatus(run.status)) return run;
    const stopped = this.stopRunInternal(runId, 'cancelled', 'Stopped by operator');
    return stopped ?? run;
  }

  /** Stops every active run, waits for process trees to exit, and auto-denies pending approvals. */
  async shutdownActiveRuns(): Promise<void> {
    const runIds = [...this.activeProcs.keys()];
    for (const runId of runIds) this.stopRunInternal(runId, 'cancelled', 'Daemon stopped');
    await Promise.all(runIds.map((runId) => this.activeProcs.get(runId)?.killPromise ?? Promise.resolve()));
    const decisions: ApprovalDecisionNotice[] = [];
    this.commit((emit) => {
      this.autoDenyPendingApprovals(emit, () => true, 'Daemon stopped', decisions, 'shutdown');
    });
    this.resolveApprovalDecisions(decisions);
  }

  async completeRunManually(runId: string, summary?: string): Promise<Run> {
    const run = this.getRun(runId);
    if (run.status !== 'needs_attention' && run.status !== 'interrupted' && run.status !== 'needs_commit') {
      throw conflict(`Run is ${run.status}; only needs_attention/needs_commit runs can be marked complete`);
    }
    let dirty = false;
    let commits = run.commits ?? 0;
    try {
      if (existsSync(run.worktreePath)) {
        const st = this.git.status(run.worktreePath, run.baseRef);
        dirty = st.dirty;
        commits = st.commitsAhead;
      }
    } catch {
      /* ignore */
    }
    return this.commit((emit) => {
      const current = this.store.get<Run>('runs', runId)!;
      const now = this.clock.iso();
      current.commits = commits;
      if (summary) current.summary = summary;
      if (dirty) {
        current.status = 'needs_commit';
        current.error = 'Uncommitted changes remain — commit them or request an approved snapshot commit';
        this.store.put('runs', current);
        emit('run.needs_commit', { runId, taskId: current.taskId, branch: current.branch }, { runId, taskId: current.taskId, agentId: current.agentId });
        return current;
      }
      current.status = 'completed';
      current.endedAt = current.endedAt ?? now;
      this.store.put('runs', current);
      const task = this.store.get<Task>('tasks', current.taskId);
      if (task && task.status === 'in_progress' && canTransition('task', task.status, 'review')) {
        task.status = 'review';
        task.updatedAt = now;
        this.store.put('tasks', task);
        emit('task.updated', { task }, { taskId: task.id, workspaceId: task.workspaceId });
      }
      emit('run.completed', { runId, taskId: current.taskId, agentId: current.agentId, summary: current.summary ?? '', commits, manual: true }, { runId, taskId: current.taskId, agentId: current.agentId });
      return current;
    });
  }

  async requestSnapshotCommit(runId: string): Promise<Approval> {
    const run = this.getRun(runId);
    if (run.status !== 'needs_commit') throw conflict('Snapshot commit is only available for runs in needs_commit');
    return this.createApproval({
      actionType: 'snapshot_commit',
      runId,
      agentId: run.agentId,
      workspaceId: run.workspaceId,
      request: { kind: 'snapshot_commit', runId, branch: run.branch, worktreePath: run.worktreePath },
      risk: 'low',
      summary: `Commit uncommitted changes on ${run.branch} as a snapshot`,
    });
  }

  async writeTerminal(sessionId: string, data: string): Promise<void> {
    const entry = [...this.activeProcs.values()].find((p) => p.sessionId === sessionId);
    if (!entry) throw conflict('Session has no live process');
    const adapter = this.adapters.get(entry.adapterId);
    entry.handle.write(adapter?.encodeInput && !entry.pty ? adapter.encodeInput(data.replace(/\r?\n$/, ''), 'managed') : data);
  }

  async resizeTerminal(sessionId: string, cols: number, rows: number): Promise<void> {
    const entry = [...this.activeProcs.values()].find((p) => p.sessionId === sessionId);
    if (!entry) return;
    entry.handle.resize(Math.max(1, Math.floor(cols)), Math.max(1, Math.floor(rows)));
  }

  getActiveSession(sessionId: string): boolean {
    return [...this.activeProcs.values()].some((p) => p.sessionId === sessionId);
  }

  async getRunDiff(runId: string): Promise<{ branch: string; dirty: boolean; porcelain: string; commitsAhead: number; diffStat: string }> {
    const run = this.getRun(runId);
    try {
      if (!existsSync(run.worktreePath)) {
        return { branch: run.branch, dirty: false, porcelain: '', commitsAhead: run.commits ?? 0, diffStat: '' };
      }
      return this.git.status(run.worktreePath, run.baseRef);
    } catch (err) {
      return {
        branch: run.branch,
        dirty: false,
        porcelain: '',
        commitsAhead: run.commits ?? 0,
        diffStat: `diff unavailable: ${(err as Error).message}`,
      };
    }
  }

  // ---- sessions ---------------------------------------------------------------

  async listSessions(): Promise<Session[]> {
    return this.store.list<Session>('sessions');
  }

  getSession(id: string): Session {
    const session = this.store.get<Session>('sessions', id);
    if (!session) throw notFound('Session');
    return session;
  }

  async stopSession(sessionId: string): Promise<Run> {
    const session = this.getSession(sessionId);
    if (!session.runId) throw badRequest('Session has no run');
    return this.stopRun(session.runId);
  }

  async recoverRun(runId: string, action: 'resume' | 'cancel' | 'rerun' | string): Promise<Run> {
    if (!['resume', 'cancel', 'rerun'].includes(action)) {
      throw badRequest(`Invalid recovery action: ${String(action)}`);
    }
    const run = this.getRun(runId);
    if (action === 'cancel') {
      if (!['interrupted', 'needs_attention', 'needs_commit'].includes(run.status)) {
        throw conflict(`Cannot cancel a run in status ${run.status}`);
      }
      return this.commit((emit) => {
        const current = this.store.get<Run>('runs', runId)!;
        const now = this.clock.iso();
        current.status = 'cancelled';
        current.endedAt = now;
        current.recoveryOutcome = 'cancelled';
        this.store.put('runs', current);
        const task = this.store.get<Task>('tasks', current.taskId);
        if (task && ['in_progress', 'blocked'].includes(task.status) && canTransition('task', task.status, 'cancelled')) {
          task.status = 'cancelled';
          task.updatedAt = now;
          this.store.put('tasks', task);
          emit('task.updated', { task }, { taskId: task.id, workspaceId: task.workspaceId });
        }
        emit('run.cancelled', { runId, taskId: current.taskId, agentId: current.agentId, reason: 'recovery: cancel' }, { runId, taskId: current.taskId, agentId: current.agentId });
        return current;
      });
    }
    if (action === 'resume') {
      if (run.status !== 'interrupted' && run.status !== 'needs_attention') {
        throw conflict(`Run in status ${run.status} cannot be resumed`);
      }
      return this.startRun({ taskId: run.taskId, agentId: run.agentId, mode: run.mode, resumeFromRunId: runId });
    }
    // rerun
    const task = this.getTask(run.taskId);
    this.commit((emit) => {
      const current = this.store.get<Run>('runs', runId)!;
      if (!isTerminalRunStatus(current.status)) {
        current.status = 'cancelled';
        current.endedAt = this.clock.iso();
      }
      current.recoveryOutcome = 'rerun';
      this.store.put('runs', current);
      task.assigneeAgentId = current.agentId;
      if (!['assigned', 'in_progress'].includes(task.status)) {
        if (canTransition('task', task.status, 'assigned')) task.status = 'assigned';
        else if (canTransition('task', task.status, 'backlog')) task.status = 'backlog';
      }
      task.updatedAt = this.clock.iso();
      this.store.put('tasks', task);
      emit('task.updated', { task }, { taskId: task.id, workspaceId: task.workspaceId });
    });
    return this.startRun({ taskId: task.id, agentId: run.agentId, mode: run.mode });
  }

  // ---- approvals --------------------------------------------------------------

  private createApproval(input: ApprovalInput): Approval {
    const now = this.clock.iso();
    const ttl = input.ttlMs ?? this.numSetting('approvalTtlMs', 30 * 60 * 1000);
    const approval: Approval = {
      id: createId(),
      actionType: input.actionType,
      request: input.request,
      risk: input.risk,
      summary: input.summary,
      status: 'pending',
      createdAt: now,
      expiresAt: input.expiresAt ?? new Date(this.clock.now() + ttl).toISOString(),
    };
    if (input.runId) approval.runId = input.runId;
    if (input.agentId) approval.agentId = input.agentId;
    if (input.workspaceId) approval.workspaceId = input.workspaceId;
    this.commit((emit) => {
      this.store.put('approvals', approval);
      emit('approval.requested', { approval }, { runId: approval.runId, agentId: approval.agentId, workspaceId: approval.workspaceId });
    });
    const dueIn = Math.max(0, Date.parse(approval.expiresAt!) - this.clock.now());
    const timer = setTimeout(() => this.expireApprovalIfDue(approval.id), dueIn);
    timer.unref?.();
    this.approvalTimers.set(approval.id, timer);
    return approval;
  }

  async listApprovals(filter?: { status?: string }): Promise<Approval[]> {
    for (const a of this.store.list<Approval>('approvals')) {
      if (a.status === 'pending') this.expireApprovalIfDue(a.id);
    }
    const all = this.store.list<Approval>('approvals').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return filter?.status ? all.filter((a) => a.status === filter.status) : all;
  }

  getApproval(id: string): Approval {
    this.expireApprovalIfDue(id);
    const approval = this.store.get<Approval>('approvals', id);
    if (!approval) throw notFound('Approval');
    return approval;
  }

  async decideApproval(id: string, input: { decision: 'approve' | 'deny'; note?: string }): Promise<Approval> {
    const parsed = parseWith(DecideApprovalRequestSchema, input);
    const approval = this.getApproval(id);
    if (approval.status !== 'pending') throw conflict(`Approval is already ${approval.status}`);
    this.clearApprovalTimer(id);
    const now = this.clock.iso();
    const newStatus: Approval['status'] = parsed.decision === 'approve' ? 'approved' : 'denied';
    const updated = this.commit((emit) => {
      approval.status = newStatus;
      approval.decidedBy = 'operator';
      approval.decidedAt = now;
      if (parsed.note) approval.note = parsed.note;
      this.store.put('approvals', approval);
      emit('approval.decided', { approvalId: id, status: newStatus, decidedBy: 'operator', note: parsed.note }, { runId: approval.runId, agentId: approval.agentId });
      return approval;
    });
    const resolver = this.approvalResolvers.get(id);
    if (resolver) {
      this.approvalResolvers.delete(id);
      resolver(parsed.decision === 'approve' ? 'approve' : 'deny', parsed.note);
    }
    if (newStatus === 'approved') {
      if (approval.actionType === 'snapshot_commit') {
        await this.executeSnapshotCommit(approval);
      } else if (approval.actionType === 'integration') {
        await this.executeIntegrationRequest(approval);
      }
    }
    return updated;
  }

  private async executeSnapshotCommit(approval: Approval): Promise<void> {
    const runId = approval.runId ?? String(approval.request.runId ?? '');
    const run = this.store.get<Run>('runs', runId);
    if (!run) return;
    if (run.status !== 'needs_commit') return;
    const task = this.store.get<Task>('tasks', run.taskId);
    const message = `chore(openstudio): snapshot ${task?.title ?? run.taskId}`;
    let commit: string;
    try {
      const result = this.git.snapshotCommit(run.worktreePath, message);
      commit = result.commit;
    } catch (err) {
      this.logger.warn('snapshot commit failed', { error: String(err) });
      throw new OpenStudioError(500, 'snapshot_commit_failed', `Snapshot commit failed: ${(err as Error).message}`);
    }
    this.commit((emit) => {
      const current = this.store.get<Run>('runs', runId)!;
      const now = this.clock.iso();
      current.status = 'completed';
      current.endedAt = now;
      current.summary = current.summary ?? `Snapshot commit ${commit}`;
      current.commits = (current.commits ?? 0) + 1;
      this.store.put('runs', current);
      if (task && task.status === 'in_progress' && canTransition('task', task.status, 'review')) {
        task.status = 'review';
        task.updatedAt = now;
        this.store.put('tasks', task);
        emit('task.updated', { task }, { taskId: task.id, workspaceId: task.workspaceId });
      }
      emit('snapshot.commit', { runId, commit, approvalId: approval.id }, { runId, taskId: current.taskId, agentId: current.agentId });
      emit('run.completed', { runId, taskId: current.taskId, agentId: current.agentId, summary: current.summary, commits: current.commits }, { runId, taskId: current.taskId, agentId: current.agentId });
    });
  }

  // ---- bridge -----------------------------------------------------------------

  async bridgeCall(token: string, tool: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!token) throw unauthorized('Missing bridge token');
    const info = this.bridgeTokens.get(hashToken(token));
    if (!info) throw unauthorized('Invalid or expired bridge token');
    const entry = this.activeProcs.get(info.runId);
    if (!entry) throw unauthorized('Run is no longer active');
    switch (tool) {
      case 'task_complete': {
        const summary = String(args.summary ?? '').trim() || 'Task completed';
        this.markCompletion(entry, this.vault.redactText(summary));
        return { ok: true };
      }
      case 'request_input': {
        const question = String(args.question ?? '').trim();
        if (!question) throw badRequest('question is required');
        const approval = this.createApproval({
          actionType: 'other',
          runId: info.runId,
          agentId: info.agentId,
          workspaceId: info.workspaceId,
          request: { kind: 'input_request', question, options: Array.isArray(args.options) ? args.options : [] },
          risk: 'low',
          summary: `Input requested: ${question}`,
          ttlMs: 24 * 60 * 60 * 1000,
        });
        return { ok: true, approvalId: approval.id };
      }
      case 'propose_task': {
        const title = String(args.title ?? '').trim();
        const description = String(args.description ?? '').trim();
        if (!title || !description) throw badRequest('title and description are required');
        const task = await this.createTask(
          { workspaceId: info.workspaceId, title, description, priority: 2 },
          { createdBy: 'agent' },
        );
        return { ok: true, taskId: task.id };
      }
      case 'propose_knowledge': {
        const title = String(args.title ?? '').trim();
        const body = String(args.body ?? '').trim();
        if (!title || !body) throw badRequest('title and body are required');
        const entryK: KnowledgeEntry = {
          id: createId(),
          workspaceId: info.workspaceId,
          title,
          bodyMarkdown: body,
          tags: Array.isArray(args.tags) ? args.tags.map(String) : [],
          sourceRunId: info.runId,
          createdBy: 'agent',
          status: 'draft',
          createdAt: this.clock.iso(),
          updatedAt: this.clock.iso(),
        };
        this.commit((emit) => {
          this.store.put('knowledge', entryK);
          emit('knowledge.created', { entry: entryK }, { workspaceId: info.workspaceId, runId: info.runId });
        });
        return { ok: true, id: entryK.id };
      }
      case 'report_progress': {
        const status = String(args.status ?? 'working');
        const note = String(args.note ?? '');
        this.setActivity(info.agentId, { status, note });
        this.commit((emit) => {
          emit('agent.activity', { agentId: info.agentId, runId: info.runId, status, note }, { agentId: info.agentId, runId: info.runId, sessionId: info.sessionId });
        });
        return { ok: true };
      }
      case 'approve':
        return this.bridgeApprove(entry, args);
      default:
        throw badRequest(`Unknown bridge tool: ${tool}`);
    }
  }

  private async bridgeApprove(entry: ActiveProc, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const timeoutMs = Math.max(1000, Number(args.timeoutMs ?? this.numSetting('approvalTtlMs', 300_000)));
    const run = this.store.get<Run>('runs', entry.runId);
    const normalized = normalizeBridgeApprovalArgs(args, run?.worktreePath);
    const request = normalized.request;
    const summary = normalized.summary;
    const risk = normalized.risk;
    const agent = this.store.get<Agent>('agents', entry.agentId);
    const policy = agent ? this.store.get<Policy>('policies', agent.permissionPolicyId) : undefined;
    const argv = Array.isArray(request.argv) ? request.argv.map(String) : undefined;
    let proposed: ProposedAction;
    if (argv && argv.length > 0) {
      proposed = { kind: 'command', argv };
    } else if (typeof request.path === 'string') {
      proposed = { kind: 'path_write', path: request.path, outsideWorktree: request.outsideWorktree === true };
    } else if (typeof request.tool_name === 'string' && /bash|shell|terminal|exec/i.test(request.tool_name)) {
      proposed = { kind: 'command', argv: [] };
    } else {
      proposed = { kind: 'other' };
    }
    const decision = classifyAction(policy?.rules ?? [], proposed);
    const actionType: Approval['actionType'] =
      proposed.kind === 'command' ? 'command' : proposed.kind === 'path_write' ? 'path' : 'other';

    if (decision === 'deny' || decision === 'allow') {
      const now = this.clock.iso();
      const approval: Approval = {
        id: createId(),
        runId: entry.runId,
        agentId: entry.agentId,
        workspaceId: entry.workspaceId,
        actionType,
        request,
        risk,
        summary,
        status: decision === 'allow' ? 'approved' : 'denied',
        decidedBy: 'policy',
        decidedAt: now,
        note: decision === 'allow' ? 'Allowed by policy' : 'Denied by policy',
        createdAt: now,
      };
      this.commit((emit) => {
        this.store.put('approvals', approval);
        emit('approval.decided', { approvalId: approval.id, status: approval.status, decidedBy: 'policy' }, { runId: entry.runId, agentId: entry.agentId });
      });
      return {
        decision: decision === 'allow' ? 'approve' : 'deny',
        behavior: decision === 'allow' ? 'allow' : 'deny',
        message: decision === 'allow' ? 'Allowed by policy' : 'Denied by policy',
      };
    }

    const approval = this.createApproval({
      actionType,
      runId: entry.runId,
      agentId: entry.agentId,
      workspaceId: entry.workspaceId,
      request,
      risk,
      summary,
      ttlMs: timeoutMs,
    });
    if (run) {
      // Keep the run status intact; the UI derives "waiting for approval" from pending approvals.
      this.setActivity(entry.agentId, { status: 'waiting_approval', note: summary.slice(0, 200) });
      this.publishTransient('approval.requested', { approvalId: approval.id, summary, runId: entry.runId }, { runId: entry.runId, agentId: entry.agentId });
    }
    const result = await new Promise<'approve' | 'deny' | 'expired'>((resolvePromise) => {
      this.approvalResolvers.set(approval.id, (d) => resolvePromise(d));
      const timer = setTimeout(() => {
        if (!this.approvalResolvers.has(approval.id)) return;
        this.approvalResolvers.delete(approval.id);
        const current = this.store.get<Approval>('approvals', approval.id);
        if (current && current.status === 'pending') {
          this.commit((emit) => {
            current.status = 'expired';
            current.decidedAt = this.clock.iso();
            this.store.put('approvals', current);
            emit('approval.expired', { approvalId: current.id }, { runId: current.runId, agentId: current.agentId });
          });
        }
        resolvePromise('expired');
      }, timeoutMs);
      timer.unref?.();
    });
    const now = this.clock.iso();
    this.setActivity(entry.agentId, { status: 'working', note: '' });
    return {
      decision: result,
      behavior: result === 'approve' ? 'allow' : 'deny',
      message: result === 'approve' ? 'Approved by operator' : result === 'deny' ? 'Denied by operator' : 'Approval timed out',
      approvalId: approval.id,
      timestamp: now,
    };
  }

  // ---- policies, budgets, ledger ----------------------------------------------

  async listPolicies(): Promise<Policy[]> {
    return this.store.list<Policy>('policies');
  }

  async createPolicy(input: Record<string, unknown>): Promise<Policy> {
    const parsed = parseWith(CreatePolicyRequestSchema, input);
    for (const rule of parsed.rules) {
      if (!validate(PolicyRuleSchema, rule)) throw badRequest('Invalid policy rule');
    }
    const now = this.clock.iso();
    const policy: Policy = {
      id: createId(),
      name: parsed.name,
      scope: parsed.scope ?? 'global',
      rules: parsed.rules as PolicyRule[],
      createdAt: now,
    };
    return this.commit((emit) => {
      this.store.put('policies', policy);
      emit('agent.updated', { policyId: policy.id, created: true });
      return policy;
    });
  }

  async updatePolicy(id: string, patch: { name?: string; rules?: PolicyRule[] }): Promise<Policy> {
    const policy = this.store.get<Policy>('policies', id);
    if (!policy) throw notFound('Policy');
    if (patch.rules) for (const r of patch.rules) if (!validate(PolicyRuleSchema, r)) throw badRequest('Invalid policy rule');
    return this.commit((emit) => {
      if (patch.name !== undefined) policy.name = patch.name;
      if (patch.rules !== undefined) policy.rules = patch.rules;
      policy.updatedAt = this.clock.iso();
      this.store.put('policies', policy);
      emit('agent.updated', { policyId: policy.id, updated: true });
      return policy;
    });
  }

  async deletePolicy(id: string): Promise<void> {
    const policy = this.store.get<Policy>('policies', id);
    if (!policy) throw notFound('Policy');
    if (this.store.list<Agent>('agents').some((a) => a.permissionPolicyId === id)) {
      throw conflict('Policy is in use by an agent');
    }
    this.commit(() => {
      this.store.delete('policies', id);
    });
  }

  async listBudgets(): Promise<Budget[]> {
    return this.store.list<Budget>('budgets');
  }

  async createBudget(input: Record<string, unknown>): Promise<Budget> {
    const parsed = parseWith(CreateBudgetRequestSchema, input);
    const now = this.clock.iso();
    const budget: Budget = {
      id: createId(),
      scope: parsed.scope,
      ...(parsed.scopeId ? { scopeId: parsed.scopeId } : {}),
      window: parsed.window,
      limitUsd: parsed.limitUsd,
      actionOnBreach: parsed.actionOnBreach ?? 'stop',
      createdAt: now,
    };
    if (!validate(BudgetSchema, budget)) throw badRequest('Invalid budget');
    return this.commit((emit) => {
      this.store.put('budgets', budget);
      emit('budget.threshold', { budgetId: budget.id, created: true });
      return budget;
    });
  }

  async updateBudget(id: string, patch: Partial<Pick<Budget, 'limitUsd' | 'actionOnBreach' | 'window'>>): Promise<Budget> {
    const budget = this.store.get<Budget>('budgets', id);
    if (!budget) throw notFound('Budget');
    if (patch.limitUsd !== undefined && patch.limitUsd < 0) throw badRequest('limitUsd must be >= 0');
    return this.commit(() => {
      if (patch.limitUsd !== undefined) budget.limitUsd = patch.limitUsd;
      if (patch.actionOnBreach !== undefined) budget.actionOnBreach = patch.actionOnBreach;
      if (patch.window !== undefined) budget.window = patch.window;
      budget.updatedAt = this.clock.iso();
      this.store.put('budgets', budget);
      return budget;
    });
  }

  async deleteBudget(id: string): Promise<void> {
    if (!this.store.get('budgets', id)) throw notFound('Budget');
    this.commit(() => {
      this.store.delete('budgets', id);
    });
  }

  async listLedger(): Promise<LedgerEntry[]> {
    return this.store.list<LedgerEntry>('ledger').sort((a, b) => (a.ts < b.ts ? 1 : -1));
  }

  async ledgerSummary(): Promise<Record<string, unknown>> {
    const entries = this.store.list<LedgerEntry>('ledger');
    const byAgent = new Map<string, { agentId: string; costUsd: number; inputTokens: number; outputTokens: number }>();
    const byDay = new Map<string, number>();
    let totalCostUsd = 0;
    let totalInput = 0;
    let totalOutput = 0;
    for (const e of entries) {
      totalCostUsd += e.costUsd;
      totalInput += e.inputTokens;
      totalOutput += e.outputTokens;
      const a = byAgent.get(e.agentId) ?? { agentId: e.agentId, costUsd: 0, inputTokens: 0, outputTokens: 0 };
      a.costUsd = round6(a.costUsd + e.costUsd);
      a.inputTokens += e.inputTokens;
      a.outputTokens += e.outputTokens;
      byAgent.set(e.agentId, a);
      const day = e.ts.slice(0, 10);
      byDay.set(day, round6((byDay.get(day) ?? 0) + e.costUsd));
    }
    const budgets = await Promise.all(
      (await this.listBudgets()).map(async (b) => {
        const ctx = { agentId: b.scope === 'agent' ? b.scopeId : undefined, workspaceId: b.scope === 'workspace' ? b.scopeId : undefined, taskId: b.scope === 'task' ? b.scopeId : undefined };
        const evalRes = evaluateBudgets({ entries, budgets: [b], now: this.clock.now(), context: ctx });
        return { budget: b, spentUsd: evalRes.spent[b.id] ?? 0, level: evalRes.level };
      }),
    );
    return {
      totalCostUsd: round6(totalCostUsd),
      totalInputTokens: totalInput,
      totalOutputTokens: totalOutput,
      entryCount: entries.length,
      byAgent: [...byAgent.values()],
      byDay: [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([day, costUsd]) => ({ day, costUsd })),
      budgets,
    };
  }

  // ---- knowledge ----------------------------------------------------------------

  async listKnowledge(workspaceId?: string): Promise<KnowledgeEntry[]> {
    const all = this.store.list<KnowledgeEntry>('knowledge');
    return workspaceId ? all.filter((k) => k.workspaceId === workspaceId) : all;
  }

  async createKnowledge(input: Record<string, unknown>, opts: { createdBy?: 'human' | 'agent'; status?: 'draft' | 'accepted' } = {}): Promise<KnowledgeEntry> {
    const parsed = parseWith(CreateKnowledgeRequestSchema, input);
    this.getWorkspace(parsed.workspaceId);
    const now = this.clock.iso();
    const createdBy = opts.createdBy ?? 'human';
    const entry: KnowledgeEntry = {
      id: createId(),
      workspaceId: parsed.workspaceId,
      title: parsed.title,
      bodyMarkdown: parsed.bodyMarkdown,
      tags: parsed.tags ?? [],
      createdBy,
      status: opts.status ?? (createdBy === 'human' ? 'accepted' : 'draft'),
      createdAt: now,
      updatedAt: now,
    };
    return this.commit((emit) => {
      this.store.put('knowledge', entry);
      emit('knowledge.created', { entry }, { workspaceId: entry.workspaceId });
      return entry;
    });
  }

  async updateKnowledge(id: string, patch: Record<string, unknown>): Promise<KnowledgeEntry> {
    const entry = this.store.get<KnowledgeEntry>('knowledge', id);
    if (!entry) throw notFound('Knowledge entry');
    const parsed = parseWith(UpdateKnowledgeRequestSchema, patch);
    return this.commit((emit) => {
      if (parsed.title !== undefined) entry.title = parsed.title;
      if (parsed.bodyMarkdown !== undefined) entry.bodyMarkdown = parsed.bodyMarkdown;
      if (parsed.tags !== undefined) entry.tags = parsed.tags;
      if (parsed.status !== undefined) entry.status = parsed.status;
      entry.updatedAt = this.clock.iso();
      this.store.put('knowledge', entry);
      emit('knowledge.updated', { entry }, { workspaceId: entry.workspaceId });
      return entry;
    });
  }

  async deleteKnowledge(id: string): Promise<void> {
    const entry = this.store.get<KnowledgeEntry>('knowledge', id);
    if (!entry) throw notFound('Knowledge entry');
    this.commit((emit) => {
      this.store.delete('knowledge', id);
      emit('knowledge.deleted', { id }, { workspaceId: entry.workspaceId });
    });
  }

  // ---- providers & vault ---------------------------------------------------------

  async listProviders(): Promise<ProviderProfile[]> {
    return this.store.list<ProviderProfile>('providers');
  }

  async createProvider(input: Record<string, unknown>): Promise<ProviderProfile> {
    const parsed = parseWith(CreateProviderRequestSchema, input);
    const now = this.clock.iso();
    const provider: ProviderProfile = {
      id: createId(),
      name: parsed.name,
      kind: parsed.kind,
      createdAt: now,
    };
    if (parsed.baseUrl) provider.baseUrl = parsed.baseUrl;
    if (parsed.credentialRef) provider.credentialRef = parsed.credentialRef;
    if (parsed.defaultModel) provider.defaultModel = parsed.defaultModel;
    return this.commit((emit) => {
      this.store.put('providers', provider);
      emit('agent.updated', { providerId: provider.id, created: true });
      return provider;
    });
  }

  async updateProvider(id: string, patch: Partial<ProviderProfile>): Promise<ProviderProfile> {
    const provider = this.store.get<ProviderProfile>('providers', id);
    if (!provider) throw notFound('Provider profile');
    return this.commit(() => {
      Object.assign(provider, patch, { id: provider.id, createdAt: provider.createdAt });
      this.store.put('providers', provider);
      return provider;
    });
  }

  async deleteProvider(id: string): Promise<void> {
    if (!this.store.get('providers', id)) throw notFound('Provider profile');
    this.commit(() => {
      this.store.delete('providers', id);
    });
  }

  async vaultStatus(): Promise<{ locked: boolean }> {
    return { locked: this.vault.isLocked() };
  }

  async unlockVault(passphrase: string): Promise<{ locked: false }> {
    if (!passphrase) throw badRequest('Passphrase is required');
    try {
      await this.vault.unlock(passphrase);
    } catch (err) {
      if (err instanceof OpenStudioError) throw err;
      throw new OpenStudioError(401, 'vault_wrong_passphrase', (err as Error).message);
    }
    // If the daemon started with a locked vault it generated an ephemeral device token; persist it now
    // so CLI commands (halt/status/...) keep working after a UI unlock.
    if (this.deps.deviceToken) {
      try {
        const existing = await this.vault.getSecret('device_token');
        if (!existing) await this.vault.setSecret('device_token', this.deps.deviceToken);
      } catch {
        /* best effort */
      }
    }
    this.commit((emit) => {
      emit('vault.unlocked', {});
    });
    return { locked: false };
  }

  async setSecret(ref: string, value: string): Promise<{ ref: string; last4: string }> {
    await this.vault.setSecret(ref, value);
    const last4 = value.slice(-4);
    this.commit((emit) => {
      emit('vault.secret_set', { ref, last4 });
    });
    return { ref, last4 };
  }

  async deleteSecret(ref: string): Promise<void> {
    await this.vault.deleteSecret(ref);
    this.commit((emit) => {
      emit('vault.secret_deleted', { ref });
    });
  }

  async listSecrets() {
    return this.vault.listMeta();
  }

  // ---- adapters -------------------------------------------------------------------

  async listAdapters() {
    const out = [];
    for (const [id, adapter] of this.adapters.entries()) {
      out.push({ id, name: adapter.name, capabilities: adapter.capabilities, probe: await adapter.probe() });
    }
    return out;
  }

  async probeAdapter(id: string) {
    const adapter = this.adapters.get(id);
    if (!adapter) throw notFound('Adapter');
    const probe = await adapter.probe();
    this.commit((emit) => {
      emit('adapter.probed', { id, probe });
    });
    return { id, name: adapter.name, capabilities: adapter.capabilities, probe };
  }

  // ---- integrations ---------------------------------------------------------------

  async getIntegration(kind: 'github' | 'vercel'): Promise<Record<string, unknown>> {
    const stored = this.store.get<Record<string, unknown>>('integrations', kind);
    if (!stored) return { id: kind, kind, status: 'disabled', config: {} };
    return stored;
  }

  async configureIntegration(kind: 'github' | 'vercel', input: { credentialRef?: string; config?: Record<string, unknown> }): Promise<Record<string, unknown>> {
    const existing = (await this.getIntegration(kind)) as Record<string, unknown>;
    const record = {
      id: kind,
      kind,
      status: input.credentialRef || existing.credentialRef ? 'configured' : 'disabled',
      credentialRef: input.credentialRef ?? existing.credentialRef ?? null,
      config: { ...((existing.config as Record<string, unknown>) ?? {}), ...(input.config ?? {}) },
      updatedAt: this.clock.iso(),
    };
    return this.commit((emit) => {
      this.store.put('integrations', record);
      emit('integration.updated', { kind, status: record.status });
      return record;
    });
  }

  async removeIntegration(kind: 'github' | 'vercel'): Promise<void> {
    this.commit((emit) => {
      this.store.put('integrations', { id: kind, kind, status: 'disabled', config: {} });
      emit('integration.updated', { kind, status: 'disabled' });
    });
  }

  private integrationRequiresApproval(kind: string, action: string): boolean {
    return MUTATING_INTEGRATION_ACTIONS[kind]?.has(action) ?? true;
  }

  async requestIntegrationAction(kind: 'github' | 'vercel', action: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const integration = (await this.getIntegration(kind)) as { status?: string; credentialRef?: string };
    if (integration.status !== 'configured') {
      throw badRequest(`${kind} integration is not configured — add a credential in Settings first`);
    }
    if (!this.integrationRequiresApproval(kind, action)) {
      const result = await this.executeIntegrationAction(kind, action, params);
      return { direct: true, result };
    }
    const approval = this.createApproval({
      actionType: 'integration',
      request: { kind, action, params },
      risk: 'high',
      summary: `Integration action: ${kind}.${action}`,
    });
    return { approvalId: approval.id, status: 'pending' };
  }

  private async executeIntegrationRequest(approval: Approval): Promise<void> {
    const { kind, action, params } = approval.request as { kind: 'github' | 'vercel'; action: string; params: Record<string, unknown> };
    try {
      const result = await this.executeIntegrationAction(kind, action, params);
      if (!result.ok) this.logger.warn('integration action failed', { kind, action, error: result.error });
    } catch (err) {
      this.logger.warn('integration action threw', { kind, action, error: String(err) });
    }
  }

  private async executeIntegrationAction(kind: 'github' | 'vercel', action: string, params: Record<string, unknown>) {
    const integration = (await this.getIntegration(kind)) as { status?: string; credentialRef?: string; config?: Record<string, unknown> };
    if (integration.status !== 'configured') throw badRequest(`${kind} integration is not configured`);
    let token: string | undefined;
    if (integration.credentialRef) {
      token = await this.vault.getSecret(integration.credentialRef);
      if (!token) throw badRequest(`Credential "${integration.credentialRef}" is missing from the vault`);
    }
    const result = await this.integration.execute({ kind, action, params, token, config: integration.config ?? {} });
    this.commit((emit) => {
      emit('integration.action', { kind, action, ok: result.ok, error: result.error ?? null });
    });
    return result;
  }

  // ---- layout ---------------------------------------------------------------------

  async getLayout(): Promise<Workstation[]> {
    return this.store.list<Workstation>('workstations');
  }

  async putLayout(input: Record<string, unknown>): Promise<Workstation[]> {
    const parsed = parseWith(LayoutUpdateSchema, input);
    const agents = this.store.list<Agent>('agents');
    for (const item of parsed.workstations) {
      const agent = agents.find((a) => a.id === item.agentId);
      if (!agent) throw badRequest(`Unknown agent in layout: ${item.agentId}`);
    }
    return this.commit((emit) => {
      const existing = this.store.list<Workstation>('workstations');
      const keepIds = new Set<string>();
      const now = this.clock.iso();
      for (const item of parsed.workstations) {
        const agent = agents.find((a) => a.id === item.agentId)!;
        const existingWs = item.id ? existing.find((w) => w.id === item.id) : existing.find((w) => w.agentId === item.agentId);
        const ws: Workstation = {
          id: existingWs?.id ?? item.id ?? createId(),
          workspaceId: existingWs?.workspaceId || agent.workspaceIds[0] || '',
          agentId: item.agentId,
          label: item.label,
          x: item.x,
          y: item.y,
          createdAt: existingWs?.createdAt ?? now,
        };
        if (item.zone) ws.zone = item.zone;
        keepIds.add(ws.id);
        this.store.put('workstations', ws);
      }
      for (const ws of existing) {
        if (!keepIds.has(ws.id)) this.store.delete('workstations', ws.id);
      }
      const layout = this.store.list<Workstation>('workstations');
      emit('layout.updated', { workstations: layout });
      return layout;
    });
  }

  // ---- events, export/import -------------------------------------------------------

  listEvents(opts: ListEventsOptions = {}): EventEnvelope[] {
    return this.store.listEvents(opts);
  }

  subscribe(listener: (event: EventEnvelope) => void): () => void {
    return this.bus.subscribe(listener);
  }

  async exportData(): Promise<{ dirPath: string; files: string[] }> {
    const dirName = `export-openstudio-${this.clock.iso().slice(0, 10)}-${this.clock.now()}`;
    const dirPath = join(this.dataDir, 'exports', dirName);
    mkdirSync(dirPath, { recursive: true });
    const data = {
      schemaVersion: 1,
      app: 'openstudio',
      exportedAt: this.clock.iso(),
      data: {
        workspaces: this.store.list('workspaces'),
        agents: this.store.list('agents'),
        workstations: this.store.list('workstations'),
        tasks: this.store.list('tasks'),
        runs: this.store.list('runs'),
        sessions: this.store.list('sessions'),
        approvals: this.store.list('approvals'),
        policies: this.store.list('policies'),
        budgets: this.store.list('budgets'),
        ledger: this.store.list('ledger'),
        knowledge: this.store.list('knowledge'),
        contextBundles: this.store.list('contextBundles'),
        providers: this.store.list('providers'),
        integrations: this.store.list('integrations'),
      },
    };
    writeFileSync(join(dirPath, 'data.json'), JSON.stringify(data, null, 2), { mode: 0o600 });
    const readme = [
      '# OpenStudio export',
      '',
      `Exported: ${data.exportedAt}`,
      'Schema version: 1',
      '',
      'This directory contains all user-meaningful OpenStudio data in portable JSON:',
      '- `data.json` — workspaces, agents, workstations, tasks, runs, sessions, approvals, policies, budgets, ledger, knowledge, context bundles, provider profiles, integrations.',
      '',
      'Excluded: secrets/vault contents, authentication sessions, terminal logs, event log (operational state).',
      'Import with: `openstudio import <this-directory>` or Settings → Import.',
    ].join('\n');
    writeFileSync(join(dirPath, 'EXPORT.md'), readme + '\n');
    return { dirPath, files: ['data.json', 'EXPORT.md'] };
  }

  async importData(dirPath: string, opts: { mode?: 'merge' | 'empty' } = {}): Promise<{ imported: Record<string, number> }> {
    parseWith(ImportRequestSchema, { dirPath, ...(opts.mode ? { mode: opts.mode } : {}) });
    const dataFile = join(dirPath, 'data.json');
    if (!existsSync(dataFile)) throw badRequest(`No data.json found in ${dirPath}`);
    let parsed: { schemaVersion?: number; data?: Record<string, unknown[]> };
    try {
      parsed = JSON.parse(readFileSync(dataFile, 'utf8')) as { schemaVersion?: number; data?: Record<string, unknown[]> };
    } catch {
      throw badRequest('Export data.json is not valid JSON', 'invalid_import');
    }
    if (parsed.schemaVersion !== 1) throw badRequest(`Unsupported export schema version: ${String(parsed.schemaVersion)}`);
    const data = parsed.data ?? {};
    const collections: { key: string; collection: EntityCollection; schema: TSchema }[] = [
      { key: 'workspaces', collection: 'workspaces', schema: WorkspaceSchema },
      { key: 'agents', collection: 'agents', schema: AgentSchema },
      { key: 'workstations', collection: 'workstations', schema: WorkstationSchema },
      { key: 'tasks', collection: 'tasks', schema: TaskSchema },
      { key: 'runs', collection: 'runs', schema: RunSchema },
      { key: 'sessions', collection: 'sessions', schema: SessionSchema },
      { key: 'approvals', collection: 'approvals', schema: ApprovalSchema },
      { key: 'policies', collection: 'policies', schema: PolicySchema },
      { key: 'budgets', collection: 'budgets', schema: BudgetSchema },
      { key: 'ledger', collection: 'ledger', schema: LedgerEntrySchema },
      { key: 'knowledge', collection: 'knowledge', schema: KnowledgeEntrySchema },
      { key: 'contextBundles', collection: 'contextBundles', schema: ContextBundleSchema },
      { key: 'providers', collection: 'providers', schema: ProviderProfileSchema },
      { key: 'integrations', collection: 'integrations', schema: IntegrationSchema },
    ];
    // Validate the whole export before writing anything.
    const validated: Record<string, object[]> = {};
    for (const { key, schema } of collections) {
      const items = Array.isArray(data[key]) ? data[key] : [];
      const out: object[] = [];
      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        if (!item || typeof item !== 'object' || !validate(schema, item)) {
          throw badRequest(`Invalid ${key} entry at index ${index} in export — schema validation failed`, 'invalid_import');
        }
        out.push(item as object);
      }
      validated[key] = out;
    }
    const targetNonEmpty =
      this.store.list('workspaces').length > 0 ||
      this.store.list('agents').length > 0 ||
      this.store.list('tasks').length > 0 ||
      this.store.list('runs').length > 0;
    if (targetNonEmpty && !opts.mode) {
      throw conflict(
        'Import target is not empty — pass mode "merge" (overwrite by id) or "empty" (replace all data)',
        'import_conflict',
      );
    }
    const mode = opts.mode ?? 'empty';
    const counts: Record<string, number> = {};
    this.commit((emit) => {
      if (mode === 'empty') {
        for (const { collection } of collections) {
          for (const item of this.store.list<{ id?: string; kind?: string }>(collection)) {
            const id = item.id ?? item.kind;
            if (id) this.store.delete(collection, id);
          }
        }
      }
      for (const { key, collection } of collections) {
        for (const item of validated[key]) this.store.put(collection, item);
        counts[key] = validated[key].length;
      }
      emit('data.imported', { counts, mode });
    });
    return { imported: counts };
  }

  // ---- recovery -------------------------------------------------------------------

  async recoverOnStartup(): Promise<{ interruptedRuns: string[]; orphanPids: number[] }> {
    const orphanPids: number[] = [];
    for (const rec of this.store.list<ProcessRecordDoc>('processes')) {
      if (!rec.pid || rec.pid === process.pid || !this.processHost.isAlive(rec.pid)) {
        this.store.delete('processes', rec.id);
        continue;
      }
      // Verify the process is the one we started (guard against PID reuse after a crash/reboot).
      if (rec.startTime) {
        const current = this.processHost.processStartTime(rec.pid);
        if (current === null || current !== rec.startTime) {
          this.store.delete('processes', rec.id);
          continue;
        }
      }
      try {
        await this.processHost.killTree(rec.pid, 'SIGKILL');
        await sleep(100);
        if (this.processHost.isAlive(rec.pid)) {
          // Still alive — keep the record so the next startup retries; do not loop here.
          continue;
        }
        orphanPids.push(rec.pid);
      } catch {
        continue;
      }
      this.store.delete('processes', rec.id);
    }
    const interruptedRuns: string[] = [];
    this.commit((emit) => {
      const now = this.clock.iso();
      for (const run of this.store.list<Run>('runs')) {
        if (isTerminalRunStatus(run.status)) continue;
        run.status = 'interrupted';
        run.endedAt = now;
        run.error = 'Engine stopped unexpectedly while this run was active';
        this.store.put('runs', run);
        interruptedRuns.push(run.id);
        const session = this.store.get<Session>('sessions', run.sessionId);
        if (session) {
          const adapter = this.adapters.get(session.adapterId);
          const recoverable = !!session.adapterSessionHandle && !!adapter?.capabilities.sessionResume;
          session.status = 'interrupted';
          session.recoveryState = recoverable ? 'recoverable' : 'needs_attention';
          this.store.put('sessions', session);
          emit('session.interrupted', { sessionId: session.id, recoveryState: session.recoveryState }, { sessionId: session.id, runId: run.id });
        }
        emit('run.interrupted', { runId: run.id, taskId: run.taskId, agentId: run.agentId }, { runId: run.id, taskId: run.taskId, agentId: run.agentId, workspaceId: run.workspaceId });
        const task = this.store.get<Task>('tasks', run.taskId);
        if (task && task.status === 'in_progress' && canTransition('task', task.status, 'blocked')) {
          task.status = 'blocked';
          task.updatedAt = now;
          this.store.put('tasks', task);
          emit('task.updated', { task }, { taskId: task.id, workspaceId: task.workspaceId });
        }
        const agent = this.store.get<Agent>('agents', run.agentId);
        if (agent && agent.status !== 'archived') {
          agent.status = 'idle';
          this.store.put('agents', agent);
          emit('agent.updated', { agent }, { agentId: agent.id });
        }
      }
      for (const approval of this.store.list<Approval>('approvals')) {
        if (approval.status !== 'pending') continue;
        approval.status = 'auto_denied';
        approval.decidedBy = 'recovery';
        approval.decidedAt = now;
        approval.note = 'Auto-denied: engine restarted';
        this.store.put('approvals', approval);
        this.clearApprovalTimer(approval.id);
        emit('approval.decided', { approvalId: approval.id, status: 'auto_denied', decidedBy: 'recovery' }, { runId: approval.runId, agentId: approval.agentId });
      }
      emit('recovery.completed', { interruptedRuns, orphanPids });
    });
    return { interruptedRuns, orphanPids };
  }
}

function parseWith<T extends TSchema>(schema: T, input: unknown): Static<T> {
  if (!validate(schema, input)) {
    throw badRequest(`Invalid request payload: ${JSON.stringify((input ?? {}) as object).slice(0, 300)}`, 'invalid_request');
  }
  return input;
}

export function createEngine(deps: EngineDeps): Engine {
  return new Engine(deps);
}

export type { SessionStartSpec, ContextBundle, Run, Session, Task, Agent, Approval, Budget, Policy, ProviderProfile, Workspace, Workstation, KnowledgeEntry, LedgerEntry, EventEnvelope };
export { forbidden, OpenStudioError };
