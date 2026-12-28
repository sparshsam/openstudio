import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkIntegrity, openDatabase } from '@openstudio/persistence';

describe('database integrity check', () => {
  it('passes on a healthy database', () => {
    const { db, close } = openDatabase(':memory:');
    try {
      expect(() => checkIntegrity(db)).not.toThrow();
    } finally {
      close();
    }
  });

  it('fails fast on a corrupt database file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'os-corrupt-'));
    try {
      const file = join(dir, 'openstudio.db');
      writeFileSync(file, 'this is definitely not a sqlite database file'.repeat(20));
      expect(() => {
        const opened = openDatabase(file);
        try {
          checkIntegrity(opened.db);
        } finally {
          opened.close();
        }
      }).toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
