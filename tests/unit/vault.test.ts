import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createVault, type KeychainProvider } from '@openstudio/vault';

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'os-vault-'));
}

class MemoryKeychain implements KeychainProvider {
  kind = 'memory' as const;
  store = new Map<string, string>();
  get(account: string) {
    return this.store.get(account) ?? null;
  }
  set(account: string, value: string) {
    this.store.set(account, value);
    return true;
  }
}

describe('vault', () => {
  it('initializes a passphrase vault, encrypts at rest and unlocks later', async () => {
    const dir = tempDir();
    try {
      const vault = await createVault({ dataDir: dir, passphrase: 'correct horse battery staple' });
      expect(vault.isLocked()).toBe(false);
      await vault.setSecret('provider.anthropic', 'sk-ant-supersecret-9876');
      const raw = readFileSync(join(dir, 'vault.json'), 'utf8');
      expect(raw).not.toContain('sk-ant-supersecret-9876');
      expect(raw).not.toContain('correct horse battery staple');
      const meta = await vault.listMeta();
      expect(meta).toHaveLength(1);
      expect(meta[0].last4).toBe('9876');
      expect(JSON.stringify(meta)).not.toContain('supersecret');
      expect(await vault.getSecret('provider.anthropic')).toBe('sk-ant-supersecret-9876');
      expect(vault.redactText('token=sk-ant-supersecret-9876 done')).toBe('token=[REDACTED] done');

      const locked = await createVault({ dataDir: dir });
      expect(locked.isLocked()).toBe(true);
      await expect(locked.getSecret('provider.anthropic')).rejects.toThrow();
      await expect(locked.unlock('wrong passphrase')).rejects.toThrow();
      expect(locked.isLocked()).toBe(true);
      await locked.unlock('correct horse battery staple');
      expect(await locked.getSecret('provider.anthropic')).toBe('sk-ant-supersecret-9876');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses the OS keychain provider when available and survives reopen', async () => {
    const dir = tempDir();
    try {
      const keychain = new MemoryKeychain();
      const vault = await createVault({ dataDir: dir, keychain });
      expect(vault.isLocked()).toBe(false);
      await vault.setSecret('github', 'ghp_secret_token_abcd');
      const raw = readFileSync(join(dir, 'vault.json'), 'utf8');
      expect(raw).not.toContain('ghp_secret_token_abcd');
      const reopened = await createVault({ dataDir: dir, keychain });
      expect(reopened.isLocked()).toBe(false);
      expect(await reopened.getSecret('github')).toBe('ghp_secret_token_abcd');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('deletes secrets and reports metadata', async () => {
    const dir = tempDir();
    try {
      const vault = await createVault({ dataDir: dir, passphrase: 'pw-one-two-three' });
      await vault.setSecret('a', 'value-a-1111');
      await vault.setSecret('b', 'value-b-2222');
      expect((await vault.listMeta()).map((m) => m.ref).sort()).toEqual(['a', 'b']);
      await vault.deleteSecret('a');
      expect(await vault.getSecret('a')).toBeUndefined();
      expect((await vault.listMeta()).map((m) => m.ref)).toEqual(['b']);
      expect(vault.redactText('value-a-1111')).toBe('[REDACTED]'); // retained in denied map? no — removed from secret values
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
