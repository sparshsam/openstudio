#!/usr/bin/env node
// Ensures node-pty's native spawn-helper binaries are executable. On macOS npm installs have
// been observed to drop the +x bit, causing "posix_spawnp failed" when spawning PTYs.
import { chmodSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [];
const prebuilds = join(root, 'node_modules', 'node-pty', 'prebuilds');
try {
  if (existsSync(prebuilds)) {
    for (const dir of readdirSync(prebuilds)) candidates.push(join(prebuilds, dir, 'spawn-helper'));
  }
} catch {
  /* node_modules not installed yet */
}
candidates.push(join(root, 'node_modules', 'node-pty', 'build', 'Release', 'spawn-helper'));
let fixed = 0;
for (const file of candidates) {
  if (!existsSync(file)) continue;
  try {
    chmodSync(file, 0o755);
    fixed += 1;
  } catch {
    /* best effort; non-POSIX platforms have no spawn-helper */
  }
}
if (fixed > 0) console.log(`ensure-pty-helper: ensured executable permission on ${fixed} spawn-helper binary(ies)`);
