import { Type, type Static, type TSchema } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import {
  ADAPTER_MODES,
  AGENT_STATUSES,
  APPROVAL_STATUSES,
  RUN_STATUSES,
  SANDBOX_TIERS,
  SESSION_STATUSES,
  TASK_STATUSES,
} from './version.ts';

const Id = Type.String({ minLength: 1 });
const IsoDate = Type.String({ minLength: 1 });
const StringMap = Type.Record(Type.String(), Type.Unknown());

export const SandboxTierSchema = Type.Union(SANDBOX_TIERS.map((v) => Type.Literal(v)));
export const RunStatusSchema = Type.Union(RUN_STATUSES.map((v) => Type.Literal(v)));
export const AgentStatusSchema = Type.Union(AGENT_STATUSES.map((v) => Type.Literal(v)));
export const TaskStatusSchema = Type.Union(TASK_STATUSES.map((v) => Type.Literal(v)));
export const SessionStatusSchema = Type.Union(SESSION_STATUSES.map((v) => Type.Literal(v)));
export const ApprovalStatusSchema = Type.Union(APPROVAL_STATUSES.map((v) => Type.Literal(v)));
export const AdapterModeSchema = Type.Union(ADAPTER_MODES.map((v) => Type.Literal(v)));

export const WorkspaceSchema = Type.Object({
  id: Id,
  name: Type.String({ minLength: 1 }),
  repoPath: Type.String({ minLength: 1 }),
  repoUrl: Type.Optional(Type.String()),
  defaultBranch: Type.String({ minLength: 1 }),
  runtimeTarget: Type.String({ minLength: 1 }),
  allowUnsandboxed: Type.Boolean(),
  createdAt: IsoDate,
  updatedAt: IsoDate,
});
export type Workspace = Static<typeof WorkspaceSchema>;

export const AgentSchema = Type.Object({
  id: Id,
  name: Type.String({ minLength: 1 }),
  roleTemplate: Type.String({ minLength: 1 }),
  instructions: Type.String(),
  adapterId: Type.String({ minLength: 1 }),
  providerProfileId: Type.Optional(Type.String()),
  model: Type.Optional(Type.String()),
  permissionPolicyId: Type.String({ minLength: 1 }),
  workspaceIds: Type.Array(Type.String()),
  status: AgentStatusSchema,
  allowUnsandboxed: Type.Optional(Type.Boolean()),
  createdAt: IsoDate,
  archivedAt: Type.Optional(IsoDate),
});
export type Agent = Static<typeof AgentSchema>;

export const WorkstationSchema = Type.Object({
  id: Id,
  workspaceId: Type.String(),
  agentId: Id,
  label: Type.String(),
  x: Type.Number(),
  y: Type.Number(),
  zone: Type.Optional(Type.String()),
  createdAt: IsoDate,
});
export type Workstation = Static<typeof WorkstationSchema>;

export const SessionSchema = Type.Object({
  id: Id,
  agentId: Id,
  workspaceId: Id,
  runId: Type.Optional(Id),
  adapterId: Type.String(),
  mode: AdapterModeSchema,
  adapterSessionHandle: Type.Optional(Type.String()),
  status: SessionStatusSchema,
  cwd: Type.String(),
  sandboxTier: SandboxTierSchema,
  recoveryState: Type.Union([Type.Literal('none'), Type.Literal('recoverable'), Type.Literal('needs_attention')]),
  startedAt: IsoDate,
  endedAt: Type.Optional(IsoDate),
  lastHeartbeatAt: Type.Optional(IsoDate),
});
export type Session = Static<typeof SessionSchema>;

export const TaskSchema = Type.Object({
  id: Id,
  workspaceId: Id,
  title: Type.String({ minLength: 1 }),
  description: Type.String(),
  acceptanceCriteria: Type.Optional(Type.String()),
  status: TaskStatusSchema,
  assigneeAgentId: Type.Optional(Id),
  priority: Type.Integer({ minimum: 0, maximum: 3 }),
  dependsOn: Type.Array(Type.String()),
  budgetLimitUsd: Type.Optional(Type.Number({ minimum: 0 })),
  createdBy: Type.Union([Type.Literal('human'), Type.Literal('agent')]),
  createdAt: IsoDate,
  updatedAt: IsoDate,
  completedAt: Type.Optional(IsoDate),
});
export type Task = Static<typeof TaskSchema>;

export const RunSchema = Type.Object({
  id: Id,
  taskId: Id,
  agentId: Id,
  sessionId: Id,
  workspaceId: Id,
  branch: Type.String(),
  worktreePath: Type.String(),
  baseRef: Type.String(),
  status: RunStatusSchema,
  sandboxTier: SandboxTierSchema,
  mode: AdapterModeSchema,
  startedAt: IsoDate,
  endedAt: Type.Optional(IsoDate),
  exitCode: Type.Optional(Type.Number()),
  error: Type.Optional(Type.String()),
  costUsd: Type.Number({ minimum: 0 }),
  inputTokens: Type.Integer({ minimum: 0 }),
  outputTokens: Type.Integer({ minimum: 0 }),
  usageSource: Type.Union([Type.Literal('adapter_reported'), Type.Literal('estimated'), Type.Literal('unavailable')]),
  recoveryOutcome: Type.Optional(Type.String()),
  summary: Type.Optional(Type.String()),
  commits: Type.Optional(Type.Integer({ minimum: 0 })),
});
export type Run = Static<typeof RunSchema>;

export const ApprovalSchema = Type.Object({
  id: Id,
  runId: Type.Optional(Id),
  agentId: Type.Optional(Id),
  workspaceId: Type.Optional(Id),
  actionType: Type.Union([
    Type.Literal('command'),
    Type.Literal('path'),
    Type.Literal('network'),
    Type.Literal('git'),
    Type.Literal('integration'),
    Type.Literal('budget'),
    Type.Literal('agent'),
    Type.Literal('snapshot_commit'),
    Type.Literal('sandbox_opt_in'),
    Type.Literal('other'),
  ]),
  request: StringMap,
  risk: Type.Union([Type.Literal('low'), Type.Literal('medium'), Type.Literal('high')]),
  summary: Type.String(),
  status: ApprovalStatusSchema,
  decidedBy: Type.Optional(Type.String()),
  decidedAt: Type.Optional(IsoDate),
  note: Type.Optional(Type.String()),
  createdAt: IsoDate,
  expiresAt: Type.Optional(IsoDate),
});
export type Approval = Static<typeof ApprovalSchema>;

export const PolicyRuleMatchSchema = Type.Object({
  kind: Type.Union([
    Type.Literal('command'),
    Type.Literal('path_write'),
    Type.Literal('network'),
    Type.Literal('git'),
    Type.Literal('integration'),
    Type.Literal('spend'),
    Type.Literal('credential'),
    Type.Literal('other'),
  ]),
  argv0: Type.Optional(Type.Array(Type.String())),
  subcommand: Type.Optional(Type.Array(Type.String())),
  matchAny: Type.Optional(Type.String()),
  outside: Type.Optional(Type.Array(Type.String())),
  op: Type.Optional(Type.Array(Type.String())),
  action: Type.Optional(Type.Array(Type.String())),
  host: Type.Optional(Type.Array(Type.String())),
});
export type PolicyRuleMatch = Static<typeof PolicyRuleMatchSchema>;

export const PolicyRuleSchema = Type.Object({
  id: Type.Optional(Type.String()),
  match: PolicyRuleMatchSchema,
  action: Type.Union([Type.Literal('allow'), Type.Literal('ask'), Type.Literal('deny')]),
});
export type PolicyRule = Static<typeof PolicyRuleSchema>;

export const PolicySchema = Type.Object({
  id: Id,
  name: Type.String(),
  scope: Type.String(),
  rules: Type.Array(PolicyRuleSchema),
  createdAt: IsoDate,
  updatedAt: Type.Optional(IsoDate),
});
export type Policy = Static<typeof PolicySchema>;

export const BudgetSchema = Type.Object({
  id: Id,
  scope: Type.Union([
    Type.Literal('global'),
    Type.Literal('agent'),
    Type.Literal('workspace'),
    Type.Literal('task'),
    Type.Literal('run'),
  ]),
  scopeId: Type.Optional(Type.String()),
  window: Type.Union([Type.Literal('run'), Type.Literal('day'), Type.Literal('month'), Type.Literal('total')]),
  limitUsd: Type.Number({ minimum: 0 }),
  actionOnBreach: Type.Union([Type.Literal('stop'), Type.Literal('halt')]),
  createdAt: IsoDate,
  updatedAt: Type.Optional(IsoDate),
});
export type Budget = Static<typeof BudgetSchema>;

export const LedgerEntrySchema = Type.Object({
  id: Id,
  runId: Type.Optional(Id),
  taskId: Type.Optional(Id),
  agentId: Id,
  workspaceId: Type.Optional(Id),
  providerProfileId: Type.Optional(Type.String()),
  model: Type.Optional(Type.String()),
  inputTokens: Type.Integer({ minimum: 0 }),
  outputTokens: Type.Integer({ minimum: 0 }),
  costUsd: Type.Number({ minimum: 0 }),
  source: Type.Union([Type.Literal('adapter_reported'), Type.Literal('estimated')]),
  ts: IsoDate,
});
export type LedgerEntry = Static<typeof LedgerEntrySchema>;

export const KnowledgeEntrySchema = Type.Object({
  id: Id,
  workspaceId: Id,
  title: Type.String({ minLength: 1 }),
  bodyMarkdown: Type.String(),
  tags: Type.Array(Type.String()),
  sourceRunId: Type.Optional(Id),
  createdBy: Type.Union([Type.Literal('human'), Type.Literal('agent')]),
  status: Type.Union([Type.Literal('draft'), Type.Literal('accepted')]),
  createdAt: IsoDate,
  updatedAt: IsoDate,
});
export type KnowledgeEntry = Static<typeof KnowledgeEntrySchema>;

export const ContextBundleSchema = Type.Object({
  id: Id,
  runId: Id,
  taskId: Id,
  agentId: Id,
  instructions: Type.String(),
  knowledgeSnapshot: Type.Array(Type.Object({ id: Id, title: Type.String(), body: Type.String() })),
  handoffSummaries: Type.Array(Type.Object({ taskId: Id, title: Type.String(), summary: Type.String() })),
  tokenEstimate: Type.Integer({ minimum: 0 }),
  hash: Type.String(),
  createdAt: IsoDate,
});
export type ContextBundle = Static<typeof ContextBundleSchema>;

export const ProviderProfileSchema = Type.Object({
  id: Id,
  name: Type.String({ minLength: 1 }),
  kind: Type.Union([
    Type.Literal('anthropic'),
    Type.Literal('openai-compatible'),
    Type.Literal('openrouter'),
    Type.Literal('deepseek'),
    Type.Literal('local'),
    Type.Literal('custom'),
  ]),
  baseUrl: Type.Optional(Type.String()),
  credentialRef: Type.Optional(Type.String()),
  defaultModel: Type.Optional(Type.String()),
  createdAt: IsoDate,
});
export type ProviderProfile = Static<typeof ProviderProfileSchema>;

export const IntegrationSchema = Type.Object({
  kind: Type.Union([Type.Literal('github'), Type.Literal('vercel')]),
  status: Type.Union([Type.Literal('disabled'), Type.Literal('configured'), Type.Literal('error')]),
  credentialRef: Type.Optional(Type.String()),
  config: Type.Record(Type.String(), Type.Unknown()),
  updatedAt: Type.Optional(IsoDate),
});
export type Integration = Static<typeof IntegrationSchema>;

export const EventEnvelopeSchema = Type.Object({
  contract: Type.Literal('openstudio.event/1'),
  seq: Type.Integer({ minimum: 0 }),
  ts: IsoDate,
  type: Type.String({ minLength: 1 }),
  data: Type.Record(Type.String(), Type.Unknown()),
  sessionId: Type.Optional(Type.String()),
  runId: Type.Optional(Type.String()),
  taskId: Type.Optional(Type.String()),
  agentId: Type.Optional(Type.String()),
  workspaceId: Type.Optional(Type.String()),
});
export type EventEnvelope = Static<typeof EventEnvelopeSchema>;

export const AdapterEventSchema = Type.Union([
  Type.Object({ type: Type.Literal('status'), status: Type.String(), detail: Type.Optional(Type.String()) }),
  Type.Object({ type: Type.Literal('assistant_message'), text: Type.String() }),
  Type.Object({ type: Type.Literal('tool_call'), name: Type.String(), input: Type.Optional(Type.Unknown()) }),
  Type.Object({ type: Type.Literal('tool_result'), name: Type.String(), output: Type.Optional(Type.Unknown()) }),
  Type.Object({
    type: Type.Literal('usage'),
    inputTokens: Type.Integer({ minimum: 0 }),
    outputTokens: Type.Integer({ minimum: 0 }),
    costUsd: Type.Optional(Type.Number({ minimum: 0 })),
    model: Type.Optional(Type.String()),
    source: Type.Union([Type.Literal('adapter_reported'), Type.Literal('estimated')]),
  }),
  Type.Object({
    type: Type.Literal('approval_request'),
    request: Type.Record(Type.String(), Type.Unknown()),
    summary: Type.String(),
    risk: Type.Union([Type.Literal('low'), Type.Literal('medium'), Type.Literal('high')]),
  }),
  Type.Object({ type: Type.Literal('terminal_output'), data: Type.String() }),
  Type.Object({ type: Type.Literal('raw_output'), data: Type.String() }),
  Type.Object({ type: Type.Literal('session_handle'), handle: Type.String() }),
  Type.Object({ type: Type.Literal('error'), message: Type.String() }),
  Type.Object({ type: Type.Literal('completed'), summary: Type.Optional(Type.String()) }),
]);
export type AdapterEvent = Static<typeof AdapterEventSchema>;

export const AdapterCapabilitiesSchema = Type.Object({
  structuredEvents: Type.Boolean(),
  approvalBridge: Type.Union([
    Type.Literal('native'),
    Type.Literal('hook'),
    Type.Literal('pty-heuristic'),
    Type.Literal('none'),
  ]),
  usageReporting: Type.Boolean(),
  sessionResume: Type.Boolean(),
  modelSelection: Type.Boolean(),
  providerSelection: Type.Boolean(),
  interactivePty: Type.Boolean(),
});
export type AdapterCapabilities = Static<typeof AdapterCapabilitiesSchema>;

export const AdapterProbeSchema = Type.Object({
  installed: Type.Boolean(),
  version: Type.Optional(Type.String()),
  executablePath: Type.Optional(Type.String()),
  authStatus: Type.Optional(Type.String()),
  notes: Type.Optional(Type.String()),
});
export type AdapterProbe = Static<typeof AdapterProbeSchema>;

export const AdapterInfoSchema = Type.Object({
  id: Type.String(),
  name: Type.String(),
  capabilities: AdapterCapabilitiesSchema,
  probe: Type.Optional(AdapterProbeSchema),
});
export type AdapterInfo = Static<typeof AdapterInfoSchema>;

export const ProblemSchema = Type.Object({
  type: Type.String(),
  title: Type.String(),
  status: Type.Integer(),
  detail: Type.Optional(Type.String()),
  code: Type.Optional(Type.String()),
});
export type Problem = Static<typeof ProblemSchema>;

// ---- Request DTOs -------------------------------------------------------

export const PairRequestSchema = Type.Object({ code: Type.String({ minLength: 1 }) });
export const UnlockVaultRequestSchema = Type.Object({ passphrase: Type.String({ minLength: 1 }) });
export const SetSecretRequestSchema = Type.Object({ value: Type.String({ minLength: 1 }) });

export const CreateWorkspaceRequestSchema = Type.Object({
  name: Type.Optional(Type.String()),
  repoPath: Type.String({ minLength: 1 }),
  runtimeTarget: Type.Optional(Type.String()),
});
export const UpdateWorkspaceRequestSchema = Type.Object({
  name: Type.Optional(Type.String()),
  allowUnsandboxed: Type.Optional(Type.Boolean()),
  runtimeTarget: Type.Optional(Type.String()),
});

export const CreateAgentRequestSchema = Type.Object({
  name: Type.String({ minLength: 1 }),
  roleTemplate: Type.String({ minLength: 1 }),
  instructions: Type.Optional(Type.String()),
  adapterId: Type.String({ minLength: 1 }),
  providerProfileId: Type.Optional(Type.String()),
  model: Type.Optional(Type.String()),
  permissionPolicyId: Type.Optional(Type.String()),
  workspaceIds: Type.Optional(Type.Array(Type.String())),
  allowUnsandboxed: Type.Optional(Type.Boolean()),
});
export const UpdateAgentRequestSchema = Type.Object({
  name: Type.Optional(Type.String()),
  instructions: Type.Optional(Type.String()),
  adapterId: Type.Optional(Type.String()),
  providerProfileId: Type.Optional(Type.String()),
  model: Type.Optional(Type.String()),
  permissionPolicyId: Type.Optional(Type.String()),
  workspaceIds: Type.Optional(Type.Array(Type.String())),
  allowUnsandboxed: Type.Optional(Type.Boolean()),
  status: Type.Optional(AgentStatusSchema),
});

export const CreateTaskRequestSchema = Type.Object({
  workspaceId: Type.String({ minLength: 1 }),
  title: Type.String({ minLength: 1 }),
  description: Type.Optional(Type.String()),
  acceptanceCriteria: Type.Optional(Type.String()),
  priority: Type.Optional(Type.Integer({ minimum: 0, maximum: 3 })),
  dependsOn: Type.Optional(Type.Array(Type.String())),
  assigneeAgentId: Type.Optional(Type.String()),
  budgetLimitUsd: Type.Optional(Type.Number({ minimum: 0 })),
});
export const UpdateTaskRequestSchema = Type.Object({
  title: Type.Optional(Type.String()),
  description: Type.Optional(Type.String()),
  acceptanceCriteria: Type.Optional(Type.String()),
  status: Type.Optional(TaskStatusSchema),
  priority: Type.Optional(Type.Integer({ minimum: 0, maximum: 3 })),
  dependsOn: Type.Optional(Type.Array(Type.String())),
  assigneeAgentId: Type.Optional(Type.Union([Type.String(), Type.Null()])),
  budgetLimitUsd: Type.Optional(Type.Number({ minimum: 0 })),
});
export const AssignTaskRequestSchema = Type.Object({ agentId: Type.String({ minLength: 1 }) });
export const StartRunRequestSchema = Type.Object({
  taskId: Type.String({ minLength: 1 }),
  agentId: Type.Optional(Type.String()),
  mode: Type.Optional(AdapterModeSchema),
});
export const AgentMessageRequestSchema = Type.Object({ message: Type.String({ minLength: 1 }) });
export const DecideApprovalRequestSchema = Type.Object({
  decision: Type.Union([Type.Literal('approve'), Type.Literal('deny')]),
  note: Type.Optional(Type.String()),
});
export const CreateBudgetRequestSchema = Type.Object({
  scope: Type.Union([
    Type.Literal('global'),
    Type.Literal('agent'),
    Type.Literal('workspace'),
    Type.Literal('task'),
    Type.Literal('run'),
  ]),
  scopeId: Type.Optional(Type.String()),
  window: Type.Union([Type.Literal('run'), Type.Literal('day'), Type.Literal('month'), Type.Literal('total')]),
  limitUsd: Type.Number({ minimum: 0 }),
  actionOnBreach: Type.Optional(Type.Union([Type.Literal('stop'), Type.Literal('halt')])),
});
export const CreatePolicyRequestSchema = Type.Object({
  name: Type.String({ minLength: 1 }),
  scope: Type.Optional(Type.String()),
  rules: Type.Array(PolicyRuleSchema),
});
export const CreateKnowledgeRequestSchema = Type.Object({
  workspaceId: Type.String({ minLength: 1 }),
  title: Type.String({ minLength: 1 }),
  bodyMarkdown: Type.String(),
  tags: Type.Optional(Type.Array(Type.String())),
});
export const UpdateKnowledgeRequestSchema = Type.Object({
  title: Type.Optional(Type.String()),
  bodyMarkdown: Type.Optional(Type.String()),
  tags: Type.Optional(Type.Array(Type.String())),
  status: Type.Optional(Type.Union([Type.Literal('draft'), Type.Literal('accepted')])),
});
export const CreateProviderRequestSchema = Type.Object({
  name: Type.String({ minLength: 1 }),
  kind: Type.Union([
    Type.Literal('anthropic'),
    Type.Literal('openai-compatible'),
    Type.Literal('openrouter'),
    Type.Literal('deepseek'),
    Type.Literal('local'),
    Type.Literal('custom'),
  ]),
  baseUrl: Type.Optional(Type.String()),
  credentialRef: Type.Optional(Type.String()),
  defaultModel: Type.Optional(Type.String()),
});
export const LayoutUpdateSchema = Type.Object({
  workstations: Type.Array(
    Type.Object({
      id: Type.Optional(Type.String()),
      agentId: Type.String(),
      label: Type.String(),
      x: Type.Number(),
      y: Type.Number(),
      zone: Type.Optional(Type.String()),
    }),
  ),
});
export const IntegrationConfigRequestSchema = Type.Object({
  credentialRef: Type.Optional(Type.String()),
  config: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
});
export const IntegrationActionRequestSchema = Type.Object({
  action: Type.String({ minLength: 1 }),
  params: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
});
export const BridgeApprovalRequestSchema = Type.Object({
  request: Type.Record(Type.String(), Type.Unknown()),
  summary: Type.String(),
  risk: Type.Optional(Type.Union([Type.Literal('low'), Type.Literal('medium'), Type.Literal('high')])),
  timeoutMs: Type.Optional(Type.Integer({ minimum: 1000 })),
});
export const CompleteRunRequestSchema = Type.Object({ summary: Type.Optional(Type.String()) });
export const MigrateRunRequestSchema = Type.Object({
  action: Type.Union([Type.Literal('resume'), Type.Literal('cancel'), Type.Literal('rerun')]),
});
export const ImportRequestSchema = Type.Object({
  dirPath: Type.String({ minLength: 1 }),
  mode: Type.Optional(Type.Union([Type.Literal('merge'), Type.Literal('empty')])),
});
export const PricingTableSchema = Type.Record(
  Type.String(),
  Type.Object({
    inputPerMillion: Type.Number({ minimum: 0 }),
    outputPerMillion: Type.Number({ minimum: 0 }),
  }),
);
export const SetPricingRequestSchema = Type.Object({ pricing: PricingTableSchema });
export type PricingTable = Static<typeof PricingTableSchema>;

/** Runtime validator backed by TypeBox Value.Check. */
export function validate<T extends TSchema>(schema: T, value: unknown): value is Static<T> {
  return Value.Check(schema, value);
}
