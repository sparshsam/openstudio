import { createHash, randomBytes } from 'node:crypto';
import type { Store } from '@openstudio/contracts';
import { OpenStudioError } from '@openstudio/contracts';

interface AuthSessionDoc {
  id: string;
  kind: 'web' | 'device';
  createdAt: string;
  lastUsedAt?: string;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Pairing-code + session/device-token authentication. Only token hashes are stored. */
export class AuthService {
  private codes = new Map<string, { expiresAt: number }>();

  constructor(
    private readonly store: Store,
    private readonly opts: { codeTtlMs?: number } = {},
  ) {}

  private ttl(): number {
    return this.opts.codeTtlMs ?? 5 * 60 * 1000;
  }

  generatePairingCode(): { code: string; expiresAt: string } {
    const code = randomBytes(4).toString('hex').toUpperCase();
    const expiresAt = Date.now() + this.ttl();
    this.codes.set(code, { expiresAt });
    return { code, expiresAt: new Date(expiresAt).toISOString() };
  }

  /** Exchanges a one-time pairing code for a session token (cookie value). */
  pair(code: string): string {
    const normalized = code.trim().toUpperCase();
    const entry = this.codes.get(normalized);
    if (!entry || entry.expiresAt < Date.now()) {
      this.codes.delete(normalized);
      throw new OpenStudioError(401, 'invalid_pairing_code', 'Pairing code is invalid or expired');
    }
    this.codes.delete(normalized);
    const token = randomBytes(32).toString('base64url');
    const record: AuthSessionDoc = { id: hashToken(token), kind: 'web', createdAt: new Date().toISOString() };
    this.store.put('authSessions', record);
    return token;
  }

  verifyToken(token: string | undefined | null): boolean {
    if (!token) return false;
    const doc = this.store.get<AuthSessionDoc>('authSessions', hashToken(token));
    return !!doc;
  }

  registerStaticToken(token: string, kind: 'device' | 'web' = 'device'): void {
    const record: AuthSessionDoc = { id: hashToken(token), kind, createdAt: new Date().toISOString() };
    const existing = this.store.get<AuthSessionDoc>('authSessions', record.id);
    if (!existing) this.store.put('authSessions', record);
  }

  listSessions(): { id: string; kind: string; createdAt: string }[] {
    return this.store
      .list<AuthSessionDoc>('authSessions')
      .map((s) => ({ id: s.id.slice(0, 12), fullId: s.id, kind: s.kind, createdAt: s.createdAt }))
      .map(({ fullId: _full, ...rest }) => rest);
  }

  revokeSession(shortOrFullId: string): boolean {
    const sessions = this.store.list<AuthSessionDoc>('authSessions');
    const exact = sessions.find((s) => s.id === shortOrFullId);
    if (exact) return this.store.delete('authSessions', exact.id);
    if (shortOrFullId.length >= 8) {
      const matches = sessions.filter((s) => s.id.startsWith(shortOrFullId));
      if (matches.length === 1) return this.store.delete('authSessions', matches[0].id);
    }
    return false;
  }

  revokeCurrentToken(token: string): boolean {
    return this.store.delete('authSessions', hashToken(token));
  }
}

export function tokenHash(token: string): string {
  return hashToken(token);
}
