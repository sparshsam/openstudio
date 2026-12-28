import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, runMigrations, SqliteStore } from '@openstudio/persistence';
import { makeEvent } from '@openstudio/contracts';

describe('SqliteStore', () => {
  it('persists entities, events and settings across reopen', () => {
    const dir = mkdtempSync(join(tmpdir(), 'os-store-'));
    const dbPath = join(dir, 'test.db');
    try {
      let db = openDatabase(dbPath);
      runMigrations(db.db);
      let store = new SqliteStore(db.db);
      store.put('workspaces', { id: 'w1', name: 'Demo' });
      expect(store.get<{ name: string }>('workspaces', 'w1')?.name).toBe('Demo');
      expect(store.list('workspaces')).toHaveLength(1);

      const e1 = store.appendEvent(makeEvent('workspace.created', { id: 'w1' }));
      const e2 = store.appendEvent(makeEvent('agent.created', { id: 'a1' }, { agentId: 'a1' }));
      expect(e1.seq).toBe(1);
      expect(e2.seq).toBe(2);
      expect(store.listEvents().map((e) => e.seq)).toEqual([1, 2]);
      expect(store.listEvents({ sinceSeq: 1 }).map((e) => e.seq)).toEqual([2]);
      expect(store.listEvents({ type: 'agent.created' })).toHaveLength(1);
      store.setSetting('key', 'value');
      db.close();

      db = openDatabase(dbPath);
      store = new SqliteStore(db.db);
      expect(store.get<{ name: string }>('workspaces', 'w1')?.name).toBe('Demo');
      expect(store.getSetting('key')).toBe('value');
      expect(store.appendEvent(makeEvent('engine.halted', { reason: 'test' })).seq).toBe(3);
      expect(store.delete('workspaces', 'w1')).toBe(true);
      expect(store.get('workspaces', 'w1')).toBeUndefined();
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rolls back a failed transaction atomically', () => {
    const { db, close } = openDatabase(':memory:');
    try {
      runMigrations(db);
      const store = new SqliteStore(db);
      expect(() =>
        store.transaction(() => {
          store.put('tasks', { id: 't1', title: 'x' });
          store.appendEvent(makeEvent('task.created', { id: 't1' }));
          throw new Error('boom');
        }),
      ).toThrow('boom');
      expect(store.get('tasks', 't1')).toBeUndefined();
      expect(store.listEvents()).toHaveLength(0);
      store.transaction(() => {
        store.put('tasks', { id: 't2', title: 'y' });
        store.appendEvent(makeEvent('task.created', { id: 't2' }));
      });
      expect(store.get('tasks', 't2')).toBeDefined();
      expect(store.listEvents()).toHaveLength(1);
    } finally {
      close();
    }
  });
});
