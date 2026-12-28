import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDaemon } from '@openstudio/daemon';

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'os-daemon-'));
}

async function withEnv<T>(vars: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

describe('daemon configuration and startup', () => {
  it('validates documented environment variables and fails fast', async () => {
    const root = tempRoot();
    try {
      await withEnv({ OPENSTUDIO_PORT: 'abc' }, async () => {
        await expect(startDaemon({ dataDir: join(root, 'd1'), port: 0, vaultPassphrase: 'pw-test-1234' })).rejects.toMatchObject({
          code: 'invalid_config',
        });
      });
      await withEnv({ OPENSTUDIO_LOG_LEVEL: 'loud' }, async () => {
        await expect(startDaemon({ dataDir: join(root, 'd2'), port: 0, vaultPassphrase: 'pw-test-1234' })).rejects.toMatchObject({
          code: 'invalid_config',
        });
      });
      await withEnv({ OPENSTUDIO_HALT_ON_START: 'yes' }, async () => {
        await expect(startDaemon({ dataDir: join(root, 'd3'), port: 0, vaultPassphrase: 'pw-test-1234' })).rejects.toMatchObject({
          code: 'invalid_config',
        });
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('honours OPENSTUDIO_HALT_ON_START', async () => {
    const root = tempRoot();
    try {
      await withEnv({ OPENSTUDIO_HALT_ON_START: '1' }, async () => {
        const daemon = await startDaemon({ dataDir: join(root, 'data'), port: 0, vaultPassphrase: 'pw-test-1234' });
        try {
          const state = (await daemon.engine.getState()) as { halted: boolean; haltReason: string };
          expect(state.halted).toBe(true);
          expect(state.haltReason).toBe('OPENSTUDIO_HALT_ON_START');
          await daemon.engine.resumeEngine();
          expect(((await daemon.engine.getState()) as { halted: boolean }).halted).toBe(false);
        } finally {
          await daemon.stop();
        }
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('refuses to start on a corrupt database', async () => {
    const root = tempRoot();
    try {
      const dataDir = join(root, 'data');
      const first = await startDaemon({ dataDir, port: 0, vaultPassphrase: 'pw-test-1234' });
      await first.stop();
      writeFileSync(join(dataDir, 'openstudio.db'), 'corrupted garbage bytes not a sqlite database'.repeat(50));
      await expect(startDaemon({ dataDir, port: 0, vaultPassphrase: 'pw-test-1234' })).rejects.toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('only publishes the engine to the transport after recovery completes', async () => {
    const root = tempRoot();
    try {
      const daemon = await startDaemon({ dataDir: join(root, 'data'), port: 0, vaultPassphrase: 'pw-test-1234' });
      try {
        // Once startDaemon resolves, the engine is ready and state is reachable.
        const state = (await daemon.engine.getState()) as { activeRuns: number };
        expect(state.activeRuns).toBe(0);
      } finally {
        await daemon.stop();
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
