import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OpenStudioError, type SecretMeta, type VaultPort } from '@openstudio/contracts';
import { decrypt, deriveKey, encrypt, generateKey, type EncryptedBlob } from './crypto.ts';
import { detectKeychain, type KeychainProvider } from './keychain.ts';

interface VaultEntry {
  ref: string;
  last4: string;
  createdAt: string;
  updatedAt: string;
  blob: EncryptedBlob;
}

interface VaultFile {
  version: 1;
  backend: 'keychain' | 'passphrase';
  salt?: string;
  verifier: EncryptedBlob;
  entries: VaultEntry[];
}

const VERIFIER_TEXT = 'openstudio-vault-v1';
const MASTER_KEY_ACCOUNT = 'master-key';

function vaultLocked(message = 'Vault is locked'): OpenStudioError {
  return new OpenStudioError(423, 'vault_locked', message);
}

function last4Of(value: string): string {
  return value.slice(-4);
}

export class Vault implements VaultPort {
  private readonly filePath: string;
  private readonly keychain: KeychainProvider;
  private file: VaultFile | null = null;
  private key: Buffer | null = null;
  private values = new Map<string, string>();
  /** Values retained for redaction even after deletion (until process restart). */
  private redactionValues = new Set<string>();

  constructor(options: { dataDir: string; keychain?: KeychainProvider }) {
    this.filePath = join(options.dataDir, 'vault.json');
    this.keychain = options.keychain ?? detectKeychain();
  }

  isLocked(): boolean {
    return this.key === null;
  }

  private loadFile(): VaultFile | null {
    if (!existsSync(this.filePath)) return null;
    const raw = readFileSync(this.filePath, 'utf8');
    try {
      return JSON.parse(raw) as VaultFile;
    } catch {
      throw new OpenStudioError(500, 'vault_corrupt', 'Vault file is unreadable or corrupt');
    }
  }

  private persist(): void {
    if (!this.file) return;
    const dir = join(this.filePath, '..');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${this.filePath}.${randomBytes(4).toString('hex')}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.file, null, 2), { mode: 0o600 });
    try {
      chmodSync(tmp, 0o600);
    } catch {
      /* best effort on platforms without chmod */
    }
    renameSync(tmp, this.filePath);
    try {
      chmodSync(this.filePath, 0o600);
    } catch {
      /* best effort */
    }
  }

  private verify(key: Buffer, file: VaultFile): boolean {
    try {
      return decrypt(key, file.verifier) === VERIFIER_TEXT;
    } catch {
      return false;
    }
  }

  private loadValues(): void {
    this.values.clear();
    if (!this.file || !this.key) return;
    for (const entry of this.file.entries) {
      const value = decrypt(this.key, entry.blob);
      this.values.set(entry.ref, value);
      this.redactionValues.add(value);
    }
  }

  async unlock(passphrase?: string): Promise<void> {
    const existing = this.loadFile();
    if (passphrase !== undefined) {
      if (existing && existing.backend === 'keychain') {
        throw new OpenStudioError(409, 'vault_backend_mismatch', 'This vault is protected by the OS keychain');
      }
      if (existing?.backend === 'passphrase' && existing.salt) {
        const key = deriveKey(passphrase, Buffer.from(existing.salt, 'base64'));
        if (!this.verify(key, existing)) {
          throw new OpenStudioError(401, 'vault_wrong_passphrase', 'Wrong vault passphrase');
        }
        this.key = key;
        this.file = existing;
        this.loadValues();
        return;
      }
      // Initialize a new passphrase vault.
      const salt = randomBytes(16);
      const key = deriveKey(passphrase, salt);
      const file: VaultFile = {
        version: 1,
        backend: 'passphrase',
        salt: salt.toString('base64'),
        verifier: encrypt(key, VERIFIER_TEXT),
        entries: [],
      };
      this.file = file;
      this.key = key;
      this.persist();
      this.loadValues();
      return;
    }

    // No passphrase: rely on the OS keychain.
    if (existing) {
      if (existing.backend !== 'keychain') {
        throw vaultLocked('Vault is locked — enter the vault passphrase to unlock');
      }
      const keyB64 = this.keychain.kind === 'none' ? null : this.keychain.get(MASTER_KEY_ACCOUNT);
      if (!keyB64) throw vaultLocked('Vault key is not available in the OS keychain');
      const key = Buffer.from(keyB64, 'base64');
      if (!this.verify(key, existing)) throw vaultLocked('Vault key verification failed');
      this.key = key;
      this.file = existing;
      this.loadValues();
      return;
    }

    // New vault, keychain available.
    if (this.keychain.kind !== 'none') {
      const key = generateKey();
      const stored = this.keychain.set(MASTER_KEY_ACCOUNT, key.toString('base64'));
      if (stored) {
        const file: VaultFile = {
          version: 1,
          backend: 'keychain',
          verifier: encrypt(key, VERIFIER_TEXT),
          entries: [],
        };
        this.file = file;
        this.key = key;
        this.persist();
        this.loadValues();
        return;
      }
    }
    throw vaultLocked('No OS keychain available — set a vault passphrase to initialize the vault');
  }

  private assertUnlocked(): void {
    if (!this.key || !this.file) throw vaultLocked();
  }

  async setSecret(ref: string, value: string): Promise<void> {
    this.assertUnlocked();
    const key = this.key!;
    const file = this.file!;
    if (!ref || !value) throw new OpenStudioError(400, 'bad_request', 'Secret ref and value are required');
    const now = new Date().toISOString();
    const existing = file.entries.find((e) => e.ref === ref);
    const entry: VaultEntry = {
      ref,
      last4: last4Of(value),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      blob: encrypt(key, value),
    };
    file.entries = [...file.entries.filter((e) => e.ref !== ref), entry];
    this.values.set(ref, value);
    this.redactionValues.add(value);
    this.persist();
  }

  async getSecret(ref: string): Promise<string | undefined> {
    this.assertUnlocked();
    return this.values.get(ref);
  }

  async listMeta(): Promise<SecretMeta[]> {
    this.assertUnlocked();
    const file = this.file!;
    return file.entries
      .map((e) => ({ ref: e.ref, last4: e.last4, createdAt: e.createdAt, updatedAt: e.updatedAt }))
      .sort((a, b) => a.ref.localeCompare(b.ref));
  }

  async deleteSecret(ref: string): Promise<void> {
    this.assertUnlocked();
    const file = this.file!;
    file.entries = file.entries.filter((e) => e.ref !== ref);
    this.values.delete(ref);
    this.persist();
  }

  redactText(text: string): string {
    let out = text;
    const values = [...this.redactionValues].filter((v) => v.length >= 4).sort((a, b) => b.length - a.length);
    for (const value of values) {
      if (out.includes(value)) out = out.split(value).join('[REDACTED]');
    }
    return out;
  }

  /** Stable fingerprint for a secret ref without revealing the value. */
  static fingerprint(ref: string, value: string): string {
    return createHash('sha256').update(ref).update(':').update(value).digest('hex').slice(0, 12);
  }
}

export async function createVault(options: {
  dataDir: string;
  keychain?: KeychainProvider;
  passphrase?: string;
}): Promise<Vault> {
  const vault = new Vault(options);
  if (options.passphrase !== undefined) {
    await vault.unlock(options.passphrase);
  } else {
    try {
      await vault.unlock();
    } catch {
      // Remain locked; caller/UI unlocks with a passphrase.
    }
  }
  return vault;
}
