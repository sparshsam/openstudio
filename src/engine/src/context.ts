import { createHash } from 'node:crypto';
import { createId, type Agent, type ContextBundle, type KnowledgeEntry, type Task } from '@openstudio/contracts';

export interface HandoffSummary {
  taskId: string;
  title: string;
  summary: string;
}

export interface BuildContextInput {
  runId: string;
  task: Task;
  agent: Agent;
  knowledge: KnowledgeEntry[];
  handoffs: HandoffSummary[];
  maxTokens?: number;
  now?: string;
}

const CHARS_PER_TOKEN = 4;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/**
 * Builds an immutable context snapshot for a run: agent instructions, task, handoff
 * summaries from dependencies, and as many accepted knowledge entries as fit the token budget.
 */
export function buildContextBundle(input: BuildContextInput): ContextBundle {
  const maxTokens = input.maxTokens ?? 4000;
  const { task, agent } = input;

  const header = [
    `# Agent: ${agent.name} (${agent.roleTemplate})`,
    agent.instructions.trim(),
    '',
    `# Task: ${task.title}`,
    task.description.trim(),
    task.acceptanceCriteria ? `Acceptance criteria:\n${task.acceptanceCriteria.trim()}` : '',
  ]
    .filter((s) => s !== '')
    .join('\n');

  const handoffs = input.handoffs.filter((h) => h.summary.trim().length > 0);
  const handoffBlock = handoffs.length
    ? ['', '# Handoffs from upstream tasks', ...handoffs.map((h) => `## ${h.title}\n${h.summary.trim()}`)].join('\n')
    : '';

  let text = header + handoffBlock;
  const knowledgeSnapshot: ContextBundle['knowledgeSnapshot'] = [];

  for (const k of input.knowledge) {
    if (k.status !== 'accepted') continue;
    const candidate = `\n## ${k.title}\n${k.bodyMarkdown.trim()}`;
    if (estimateTokens(text + candidate) > maxTokens && knowledgeSnapshot.length > 0) break;
    if (estimateTokens(text + candidate) > maxTokens) {
      // Always allow a truncated first entry if it is the only context fit.
      const remainingChars = Math.max(0, maxTokens * CHARS_PER_TOKEN - text.length - 80);
      if (remainingChars < 40) break;
      const truncated = k.bodyMarkdown.slice(0, remainingChars);
      knowledgeSnapshot.push({ id: k.id, title: k.title, body: truncated });
      text += `\n## ${k.title}\n${truncated}\n[truncated to fit context budget]`;
      break;
    }
    knowledgeSnapshot.push({ id: k.id, title: k.title, body: k.bodyMarkdown.trim() });
    text += candidate;
  }

  const tokenEstimate = estimateTokens(text);
  const hash = createHash('sha256')
    .update(
      JSON.stringify({
        runId: input.runId,
        taskId: task.id,
        agentId: agent.id,
        text,
        knowledge: knowledgeSnapshot,
        handoffs,
      }),
    )
    .digest('hex');

  return {
    id: createId(),
    runId: input.runId,
    taskId: task.id,
    agentId: agent.id,
    instructions: text,
    knowledgeSnapshot,
    handoffSummaries: handoffs,
    tokenEstimate,
    hash,
    createdAt: input.now ?? new Date().toISOString(),
  };
}
