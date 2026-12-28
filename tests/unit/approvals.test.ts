import { describe, expect, it } from 'vitest';
import { normalizeBridgeApprovalArgs, tokenizeCommand } from '@openstudio/engine';

describe('bridge approval normalization', () => {
  it('tokenizes shell-like commands without invoking a shell', () => {
    expect(tokenizeCommand('npm install "left pad"')).toEqual(['npm', 'install', 'left pad']);
    expect(tokenizeCommand("git commit -m 'a message'")).toEqual(['git', 'commit', '-m', 'a message']);
    expect(tokenizeCommand('')).toEqual([]);
  });

  it('translates a Claude Code permission-prompt payload for Bash into a command request', () => {
    const normalized = normalizeBridgeApprovalArgs(
      { tool_name: 'Bash', input: { command: 'npm install lodash', description: 'Install dependency' }, tool_use_id: 'tu_1' },
      '/tmp/worktree',
    );
    expect(normalized.request.argv).toEqual(['npm', 'install', 'lodash']);
    expect(normalized.request.tool_name).toBe('Bash');
    expect(normalized.summary).toContain('npm install lodash');
    expect(normalized.risk).toBe('medium');
  });

  it('flags Write/Edit paths outside the worktree', () => {
    const inside = normalizeBridgeApprovalArgs(
      { tool_name: 'Write', input: { file_path: '/tmp/worktree/src/a.ts', content: 'x' } },
      '/tmp/worktree',
    );
    expect(inside.request.outsideWorktree).toBe(false);
    const outside = normalizeBridgeApprovalArgs(
      { tool_name: 'Write', input: { file_path: '/etc/passwd', content: 'x' } },
      '/tmp/worktree',
    );
    expect(outside.request.outsideWorktree).toBe(true);
    expect(outside.summary).toContain('outside worktree');
  });

  it('keeps the generic fixture shape untouched', () => {
    const normalized = normalizeBridgeApprovalArgs({
      request: { argv: ['npm', 'install', 'lodash'] },
      summary: 'Run shell command',
      risk: 'high',
    });
    expect(normalized.request.argv).toEqual(['npm', 'install', 'lodash']);
    expect(normalized.summary).toBe('Run shell command');
    expect(normalized.risk).toBe('high');
  });
});
