import { describe, expect, it } from 'vitest';
import { classifyAction, type ProposedAction } from '@openstudio/engine';

describe('policy engine', () => {
  const rules = [
    { match: { kind: 'command' as const, argv0: ['git'], subcommand: ['status', 'diff', 'log', 'branch'] }, action: 'allow' as const },
    { match: { kind: 'command' as const, argv0: ['rm', 'format'], }, action: 'deny' as const },
    { match: { kind: 'command' as const, matchAny: '*' }, action: 'ask' as const },
  ];

  it('allows an allowlisted command', () => {
    const action: ProposedAction = { kind: 'command', argv: ['git', 'status'] };
    expect(classifyAction(rules, action)).toBe('allow');
  });

  it('denies a denied command even if another rule would allow or ask', () => {
    const mixed = [...rules, { match: { kind: 'command' as const, argv0: ['rm'] }, action: 'allow' as const }];
    expect(classifyAction(mixed, { kind: 'command', argv: ['rm', '-rf', 'tmp'] })).toBe('deny');
  });

  it('asks for unknown commands and non-matching subcommands', () => {
    expect(classifyAction(rules, { kind: 'command', argv: ['npm', 'test'] })).toBe('ask');
    expect(classifyAction(rules, { kind: 'command', argv: ['git', 'push'] })).toBe('ask');
  });

  it('defaults unmatched action kinds to ask (fail closed)', () => {
    expect(classifyAction(rules, { kind: 'path_write', path: '/etc/passwd', outsideWorktree: true })).toBe('ask');
    expect(classifyAction([], { kind: 'command', argv: ['echo', 'hi'] })).toBe('ask');
  });

  it('matches path writes outside the worktree and integration actions', () => {
    const r = [
      { match: { kind: 'path_write' as const, outside: ['worktree'] }, action: 'ask' as const },
      { match: { kind: 'integration' as const, action: ['github.push', 'vercel.deploy'] }, action: 'ask' as const },
      { match: { kind: 'integration' as const, action: ['vercel.deploy'] }, action: 'deny' as const },
    ];
    expect(classifyAction(r, { kind: 'path_write', path: '/tmp/x', outsideWorktree: false })).toBe('ask'); // unmatched -> ask
    expect(classifyAction(r, { kind: 'integration', action: 'github.push' })).toBe('ask');
    expect(classifyAction(r, { kind: 'integration', action: 'vercel.deploy' })).toBe('deny');
  });

  it('matches git op rules', () => {
    const r = [{ match: { kind: 'git' as const, op: ['push', 'merge'] }, action: 'ask' as const }];
    expect(classifyAction(r, { kind: 'git', op: 'push' })).toBe('ask');
    expect(classifyAction(r, { kind: 'git', op: 'status' })).toBe('ask');
  });
});
