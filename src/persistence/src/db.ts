import { DatabaseSync } from 'node:sqlite';
import { OpenStudioError } from '@openstudio/contracts';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Database = DatabaseSync;

export interface OpenedDatabase {
  db: Database;
  path: string;
  close(): void;
}

/** Opens a SQLite database with WAL/NORMAL settings suitable for a single-writer local engine. */
export function openDatabase(path: string): OpenedDatabase {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new DatabaseSync(path);
  try {
    if (path !== ':memory:') {
      db.exec('PRAGMA journal_mode = WAL;');
    }
    db.exec('PRAGMA synchronous = NORMAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('PRAGMA foreign_keys = ON;');
  } catch (err) {
    // A corrupt/invalid database can fail during PRAGMA setup. Close the handle before
    // rethrowing so Windows can remove the file (and no descriptor leaks on any platform).
    try {
      db.close();
    } catch {
      /* already closed */
    }
    throw err;
  }
  let closed = false;
  return {
    db,
    path,
    close() {
      if (closed) return;
      closed = true;
      db.close();
    },
  };
}

/** Fails fast on a corrupt database (PRAGMA quick_check) before migrations or data access. */
export function checkIntegrity(db: Database): void {
  const row = db.prepare('PRAGMA quick_check').get() as Record<string, string> | undefined;
  const value = row ? Object.values(row)[0] : undefined;
  if (value !== 'ok') {
    throw new OpenStudioError(500, 'db_corrupt', `Database integrity check failed: ${String(value ?? 'unknown')}`);
  }
}
