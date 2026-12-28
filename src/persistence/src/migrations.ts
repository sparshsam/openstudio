import type { Database } from './db.ts';

export interface Migration {
  version: number;
  name: string;
  up: string;
  down: string;
}

/**
 * Ordered schema migrations. Each migration is idempotent and paired with a
 * down migration where practical (Data Storage Standard §13). Never destructive
 * to user data.
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    up: `
      CREATE TABLE IF NOT EXISTS entities (
        collection TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (collection, id)
      );
      CREATE INDEX IF NOT EXISTS idx_entities_collection ON entities(collection);
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        ts TEXT NOT NULL,
        type TEXT NOT NULL,
        session_id TEXT,
        run_id TEXT,
        task_id TEXT,
        agent_id TEXT,
        workspace_id TEXT,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
      CREATE INDEX IF NOT EXISTS idx_events_run ON events(run_id);
      CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id);
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `,
    down: `
      DROP TABLE IF EXISTS entities;
      DROP TABLE IF EXISTS events;
      DROP TABLE IF EXISTS settings;
    `,
  },
];

interface MigrationRow {
  version: number;
  name: string;
}

export function getSchemaVersion(db: Database): number {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  );`);
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as { v: number | null } | undefined;
  return row?.v ?? 0;
}

export function runMigrations(db: Database): { applied: number[] } {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  );`);
  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as unknown as { version: number }[];
  const appliedSet = new Set(appliedRows.map((r) => Number(r.version)));
  const newlyApplied: number[] = [];
  for (const migration of [...MIGRATIONS].sort((a, b) => a.version - b.version)) {
    if (appliedSet.has(migration.version)) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(migration.up);
      db.prepare('INSERT INTO schema_migrations(version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
      db.exec('COMMIT');
      newlyApplied.push(migration.version);
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${migration.version} (${migration.name}) failed: ${(err as Error).message}`);
    }
  }
  return { applied: newlyApplied };
}

export function rollbackMigration(db: Database, version: number): void {
  const migration = MIGRATIONS.find((m) => m.version === version);
  if (!migration) throw new Error(`Unknown migration version: ${version}`);
  const row = db.prepare('SELECT version FROM schema_migrations WHERE version = ?').get(version) as
    | MigrationRow
    | undefined;
  if (!row) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(migration.down);
    db.prepare('DELETE FROM schema_migrations WHERE version = ?').run(version);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
