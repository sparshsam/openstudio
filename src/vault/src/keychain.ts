import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

export interface KeychainProvider {
  kind: 'secret-service' | 'macos-keychain' | 'memory' | 'none';
  get(account: string): string | null;
  set(account: string, value: string): boolean;
}

const SERVICE = 'openstudio';

function secretToolGet(account: string): string | null {
  try {
    const out = execFileSync('secret-tool', ['lookup', 'service', SERVICE, 'account', account], {
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.trim() || null;
  } catch {
    return null;
  }
}

function secretToolSet(account: string, value: string): boolean {
  try {
    execFileSync(
      'secret-tool',
      ['store', '--label', `OpenStudio ${account}`, 'service', SERVICE, 'account', account],
      { input: value, timeout: 3000, stdio: ['pipe', 'ignore', 'ignore'] },
    );
    return true;
  } catch {
    return false;
  }
}

function macGet(account: string): string | null {
  try {
    const out = execFileSync('security', ['find-generic-password', '-s', SERVICE, '-a', account, '-w'], {
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.trim() || null;
  } catch {
    return null;
  }
}

function macSet(account: string, value: string): boolean {
  try {
    execFileSync('security', ['add-generic-password', '-U', '-s', SERVICE, '-a', account, '-w', value], {
      timeout: 3000,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

/** Detects the platform credential store. Falls back to `none` (passphrase vault) when unavailable. */
export function detectKeychain(): KeychainProvider {
  if (process.platform === 'darwin') {
    return { kind: 'macos-keychain', get: macGet, set: macSet };
  }
  if (process.platform === 'linux') {
    const probeAccount = 'probe-' + randomBytes(4).toString('hex');
    if (secretToolSet(probeAccount, 'ok') && secretToolGet(probeAccount) === 'ok') {
      return { kind: 'secret-service', get: secretToolGet, set: secretToolSet };
    }
  }
  return { kind: 'none', get: () => null, set: () => false };
}
