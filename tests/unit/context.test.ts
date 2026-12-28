import { describe, expect, it } from 'vitest';
import { buildContextBundle } from '@openstudio/engine';
import type { Agent, KnowledgeEntry, Task } from '@openstudio/contracts';

const now = '2026-12-28T00:00:00.000Z';
const task: Task = {
  id: 't1',
  workspaceId: 'w1',
  title: 'Build feature',
  description: 'Implement the thing',
  acceptanceCriteria: 'Tests pass',
  status: 'assigned',
  priority: 1,
  dependsOn: [],
  createdBy: 'human',
  createdAt: now,
  updatedAt: now,
};
const agent: Agent = {
  id: 'a1',
  name: 'Implementer',
  roleTemplate: 'implementer',
  instructions: 'Work carefully.',
  adapterId: 'fixture',
  permissionPolicyId: 'p1',
  workspaceIds: ['w1'],
  status: 'idle',
  createdAt: now,
};
const knowledge = (id: string, body: string): KnowledgeEntry => ({
  id,
  workspaceId: 'w1',
  title: `K ${id}`,
  bodyMarkdown: body,
  tags: [],
  createdBy: 'human',
  status: 'accepted',
  createdAt: now,
  updatedAt: now,
});

describe('context bundle', () => {
  it('builds a deterministic snapshot with hash and instruction content', () => {
    const input = {
      runId: 'r1',
      task,
      agent,
      knowledge: [knowledge('k1', 'Project uses TypeScript.')],
      handoffs: [{ taskId: 't0', title: 'Setup', summary: 'Scaffold done.' }],
      now,
    };
    const a = buildContextBundle(input);
    const b = buildContextBundle(input);
    expect(a.hash).toBe(b.hash);
    expect(a.instructions).toContain('Implement the thing');
    expect(a.instructions).toContain('Project uses TypeScript.');
    expect(a.instructions).toContain('Scaffold done.');
    expect(a.tokenEstimate).toBeGreaterThan(0);
  });

  it('trims knowledge to the token budget and records what was included', () => {
    const big = 'x'.repeat(4000);
    const bundle = buildContextBundle({
      runId: 'r1',
      task,
      agent,
      knowledge: [knowledge('k1', big), knowledge('k2', 'small note')],
      handoffs: [],
      maxTokens: 150,
      now,
    });
    const chars = bundle.instructions.length + bundle.knowledgeSnapshot.reduce((n, k) => n + k.body.length, 0);
    expect(bundle.tokenEstimate).toBeLessThanOrEqual(150);
    expect(Array.isArray(bundle.knowledgeSnapshot)).toBe(true);
    expect(chars).toBeGreaterThan(0);
  });
});
