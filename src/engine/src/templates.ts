import type { PolicyRule } from '@openstudio/contracts';

export interface RoleTemplate {
  id: string;
  name: string;
  description: string;
  defaultInstructions: string;
  defaultPolicyRules: PolicyRule[];
  preferredAdapter?: string;
}

const COMMON_DENY: PolicyRule[] = [
  { match: { kind: 'command', argv0: ['rm', 'del', 'rmdir', 'format', 'mkfs', 'shutdown', 'reboot'] }, action: 'deny' },
  { match: { kind: 'git', op: ['push', 'merge', 'reset --hard'] }, action: 'ask' },
  { match: { kind: 'integration', action: ['github.push', 'github.pull_request', 'vercel.deploy', 'vercel.rollback', 'vercel.promote'] }, action: 'ask' },
  { match: { kind: 'path_write', outside: ['worktree'] }, action: 'ask' },
  { match: { kind: 'command', matchAny: '*' }, action: 'ask' },
];

const READ_ONLY_ALLOW: PolicyRule[] = [
  { match: { kind: 'command', argv0: ['git'], subcommand: ['status', 'diff', 'log', 'branch', 'show'] }, action: 'allow' },
  { match: { kind: 'command', argv0: ['ls', 'cat', 'head', 'tail', 'grep', 'rg', 'find', 'pwd', 'wc'] }, action: 'allow' },
];

export const ROLE_TEMPLATES: RoleTemplate[] = [
  {
    id: 'implementer',
    name: 'Implementer',
    description: 'Builds features and fixes in its worktree, commits clean changes, reports via the agent bridge.',
    defaultInstructions:
      'You are an implementer agent working in an isolated git worktree. Make focused changes, run the relevant tests, commit your work on the current branch with a clear message, and call task_complete with a short summary when done. Do not push branches, merge, deploy or modify files outside the worktree.',
    defaultPolicyRules: [
      { match: { kind: 'command', argv0: ['git'], subcommand: ['status', 'diff', 'log', 'branch', 'show', 'add', 'commit'] }, action: 'allow' },
      ...COMMON_DENY,
    ],
    preferredAdapter: 'claude-code',
  },
  {
    id: 'reviewer',
    name: 'Reviewer',
    description: 'Reviews upstream changes in a stacked worktree without modifying code; reports findings.',
    defaultInstructions:
      'You are a reviewer agent. Inspect the changes in your worktree and commit history, report concrete findings through task_complete, and do not modify files or run destructive commands.',
    defaultPolicyRules: [
      ...READ_ONLY_ALLOW,
      { match: { kind: 'command', matchAny: '*' }, action: 'deny' },
      ...COMMON_DENY,
    ],
    preferredAdapter: 'claude-code',
  },
  {
    id: 'researcher',
    name: 'Researcher',
    description: 'Reads the codebase and produces notes and knowledge drafts; no code changes.',
    defaultInstructions:
      'You are a researcher agent. Investigate read-only, record useful findings with propose_knowledge, and finish with a concise summary via task_complete. Do not modify the repository.',
    defaultPolicyRules: [
      ...READ_ONLY_ALLOW,
      { match: { kind: 'command', matchAny: '*' }, action: 'deny' },
      ...COMMON_DENY,
    ],
    preferredAdapter: 'hermes',
  },
  {
    id: 'test-runner',
    name: 'Test Runner',
    description: 'Runs the project test suite and reports results; fixes may be proposed as follow-up tasks.',
    defaultInstructions:
      'You are a test-runner agent. Run the test and lint commands that are relevant to the project, summarize pass/fail results with task_complete, and propose follow-up tasks instead of making wide changes.',
    defaultPolicyRules: [
      { match: { kind: 'command', argv0: ['npm', 'pnpm', 'yarn', 'cargo', 'pytest', 'vitest', 'node', 'git'] }, action: 'allow' },
      ...COMMON_DENY,
    ],
    preferredAdapter: 'claude-code',
  },
];

export function getRoleTemplate(id: string): RoleTemplate | undefined {
  return ROLE_TEMPLATES.find((t) => t.id === id);
}
