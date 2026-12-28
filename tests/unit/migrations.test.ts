import { describe, expect, it } from 'vitest';
import { openDatabase, runMigrations, rollbackMigration, getSchemaVersion } from '@openstudio/persistence';

describe('migrations', () => {
  it('applies schema version 1 once (idempotent)', () => {
    const { db, close } = openDatabase(':memory:');
    try {
      expect(getSchemaVersion(db)).toBe(0);
      const first = runMigrations(db);
      expect(first.applied).toEqual([1]);
      expect(getSchemaVersion(db)).toBe(1);
      const second = runMigrations(db);
      expect(second.applied).toEqual([]);
      expect(getSchemaVersion(db)).toBe(1);
    } finally {
      close();
    }
  });

  it('rolls back a migration and re-applies it', () => {
    const { db, close } = openDatabase(':memory:');
    try {
      runMigrations(db);
      rollbackMigration(db, 1);
      expect(getSchemaVersion(db)).toBe(0);
      const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='entities'")
        .all() as unknown[];
      expect(tables).toHaveLength(0);
      expect(runMigrations(db).applied).toEqual([1]);
    } finally {
      close();
    }
  });
});
