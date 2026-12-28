import { randomUUID } from 'node:crypto';

/** Creates a UUID identifier for domain entities. */
export function createId(): string {
  return randomUUID();
}

/** Short id used in branch names. */
export function shortId(id: string): string {
  return id.replace(/-/g, '').slice(0, 8);
}
