import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

describe('architecture boundaries', () => {
  it('reports zero layer violations', () => {
    const out = execFileSync(process.execPath, [resolve('scripts/check-boundaries.mjs')], {
      encoding: 'utf8',
    });
    expect(out).toContain('Boundaries OK');
  });

  it('workspace packages resolve through npm workspaces', async () => {
    const mod = await import('@openstudio/contracts');
    expect(mod).toBeTypeOf('object');
  });
});
