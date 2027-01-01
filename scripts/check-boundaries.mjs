#!/usr/bin/env node
// Enforces the OpenStudio layer dependency rule (design §5.1).
// Each package may import only itself, @openstudio/* packages listed below, and
// packages under node_modules (external deps are declared in package.json).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);

/** Map of package directory (relative to src/) -> allowed @openstudio/* workspace imports. */
const RULES = {
  contracts: [],
  engine: ['contracts'],
  persistence: ['contracts', 'engine'],
  vault: ['contracts'],
  'process-host': ['contracts', 'engine'],
  'git-workspace': ['contracts', 'engine'],
  'adapters/sdk': ['contracts'],
  'adapters/claude-code': ['adapters-sdk', 'contracts'],
  'adapters/hermes': ['adapters-sdk', 'contracts'],
  'adapters/codex': ['adapters-sdk', 'contracts'],
  'adapters/fixture': ['adapters-sdk', 'contracts'],
  'adapters/deepseek-harness': ['adapters-sdk', 'contracts'],
  bridge: ['contracts'],
  'integrations/github': ['contracts'],
  'integrations/vercel': ['contracts'],
  transport: ['contracts', 'engine'],
  daemon: [
    'contracts', 'engine', 'persistence', 'vault', 'process-host', 'git-workspace',
    'adapters-sdk', 'adapters-claude-code', 'adapters-hermes', 'adapters-codex', 'adapters-fixture', 'adapters-deepseek-harness',
    'bridge', 'integration-github', 'integration-vercel', 'transport', 'cli',
  ],
  cli: [
    'contracts', 'engine', 'daemon', 'transport', 'vault', 'process-host', 'git-workspace',
    'adapters-claude-code', 'adapters-hermes', 'adapters-codex',
  ],
  'ui-kit': [],
  ui: ['contracts', 'ui-kit'],
  desktop: [],
  visualization3d: [],
  clients: [],
};

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(entry)) out.push(full);
  }
  return out;
}

const workspaceNames = new Set(Object.keys(RULES).map((p) => p.replace(/\//g, '-')));
const violations = [];
const srcRoot = join(root, 'src');

for (const pkgDir of Object.keys(RULES)) {
  const abs = join(srcRoot, pkgDir);
  let files;
  try {
    files = walk(abs);
  } catch {
    continue;
  }
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const re = /(?:from\s+|import\s*\(\s*|import\s+)['"](@openstudio\/[^'"]+)['"]/g;
    let m;
    while ((m = re.exec(text))) {
      const spec = m[1].slice('@openstudio/'.length);
      // Only workspace packages are checked; externals inside node_modules use other names.
      const known = [...workspaceNames].find((n) => spec === n || spec.startsWith(n + '/'));
      const dep = known ?? spec;
      if (!RULES[pkgDir].includes(dep)) {
        violations.push(`${relative(root, file)}: imports @openstudio/${spec} (not allowed for ${pkgDir})`);
      }
    }
    // Cross-package relative escapes (../../../<other-pkg>/src)
    const relRe = /(?:from\s+|import\s*\(\s*)['"](\.[^'"]+)['"]/g;
    while ((m = relRe.exec(text))) {
      const target = resolve(file, '..', m[1]);
      const rel = relative(srcRoot, target);
      const owner = Object.keys(RULES).find((p) => rel === p || rel.startsWith(p + '/'));
      if (owner && owner !== pkgDir) {
        violations.push(`${relative(root, file)}: relative import escapes into ${owner}`);
      }
    }
  }
}

if (violations.length) {
  console.error('Boundary violations:');
  for (const v of violations) console.error('  - ' + v);
  process.exit(1);
}
console.log(`Boundaries OK (${Object.keys(RULES).length} packages checked).`);
