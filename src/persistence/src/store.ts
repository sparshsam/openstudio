import {
  EVENT_CONTRACT,
  type EntityCollection,
  type EventEnvelope,
  type ListEventsOptions,
  type Store,
} from '@openstudio/contracts';
import type { Database } from './db.ts';

interface EntityRow {
  data: string;
}

interface EventRow {
  seq: number | bigint;
  data: string;
}

function entityId(entity: object): string {
  const record = entity as Record<string, unknown>;
  const id = record.id ?? record.kind;
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error('Entity must have a string id or kind');
  }
  return id;
}

/** SQLite-backed implementation of the engine Store port (single-writer, WAL). */
export class SqliteStore implements Store {
  private txDepth = 0;

  constructor(private readonly db: Database) {}

  list<T = unknown>(collection: EntityCollection): T[] {
    const rows = this.db.prepare('SELECT data FROM entities WHERE collection = ? ORDER BY rowid').all(collection) as unknown as EntityRow[];
    return rows.map((r) => JSON.parse(r.data) as T);
  }

  get<T = unknown>(collection: EntityCollection, id: string): T | undefined {
    const row = this.db
      .prepare('SELECT data FROM entities WHERE collection = ? AND id = ?')
      .get(collection, id) as EntityRow | undefined;
    return row ? (JSON.parse(row.data) as T) : undefined;
  }

  put<T extends object>(collection: EntityCollection, entity: T): void {
    const id = entityId(entity);
    const data = JSON.stringify(entity);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO entities(collection, id, data, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
      )
      .run(collection, id, data, now);
  }

  delete(collection: EntityCollection, id: string): boolean {
    const res = this.db.prepare('DELETE FROM entities WHERE collection = ? AND id = ?').run(collection, id);
    return Number(res.changes) > 0;
  }

  appendEvent(event: EventEnvelope): EventEnvelope {
    const res = this.db
      .prepare(
        `INSERT INTO events(ts, type, session_id, run_id, task_id, agent_id, workspace_id, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.ts,
        event.type,
        event.sessionId ?? null,
        event.runId ?? null,
        event.taskId ?? null,
        event.agentId ?? null,
        event.workspaceId ?? null,
        JSON.stringify(event),
      );
    const seq = Number(res.lastInsertRowid);
    return { ...event, seq };
  }

  listEvents(opts: ListEventsOptions = {}): EventEnvelope[] {
    const clauses: string[] = [];
    const params: (string | number)[] = [];
    if (opts.sinceSeq !== undefined) {
      clauses.push('seq > ?');
      params.push(opts.sinceSeq);
    }
    const filters: [keyof ListEventsOptions, string][] = [
      ['type', 'type'],
      ['runId', 'run_id'],
      ['sessionId', 'session_id'],
      ['taskId', 'task_id'],
      ['agentId', 'agent_id'],
      ['workspaceId', 'workspace_id'],
    ];
    for (const [key, column] of filters) {
      const value = opts[key];
      if (typeof value === 'string') {
        clauses.push(`${column} = ?`);
        params.push(value);
      }
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = opts.limit !== undefined ? `LIMIT ${Number(opts.limit)}` : '';
    const rows = this.db
      .prepare(`SELECT seq, data FROM events ${where} ORDER BY seq ASC ${limit}`)
      .all(...params) as unknown as EventRow[];
    return rows.map((row) => {
      const parsed = JSON.parse(row.data) as EventEnvelope;
      return { ...parsed, contract: EVENT_CONTRACT, seq: Number(row.seq) };
    });
  }

  transaction<T>(fn: () => T): T {
    if (this.txDepth > 0) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.txDepth++;
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    } finally {
      this.txDepth--;
    }
  }

  getSetting(key: string): string | undefined {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value;
  }

  setSetting(key: string, value: string): void {
    this.db
      .prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, value);
  }

  close(): void {
    this.db.close();
  }
}
