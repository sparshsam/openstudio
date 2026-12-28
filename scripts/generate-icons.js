#!/usr/bin/env node
// Generates web/PWA icon derivatives from assets/app-icon/icon-source.png.
// Usage: node scripts/generate-icons.js [--help]
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: node scripts/generate-icons.js');
  console.log('Regenerates favicon/icon assets in assets/app-icon/derived/ from the canonical 1024x1024 master.');
  process.exit(0);
}

const root = resolve(new URL('..', import.meta.url).pathname);
const master = join(root, 'assets/app-icon/icon-source.png');
const outDir = join(root, 'assets/app-icon/derived');
await mkdir(outDir, { recursive: true });

if (!existsSync(master)) {
  console.error('Missing canonical icon master at assets/app-icon/icon-source.png');
  console.error('The icon master must be produced by design (1024x1024 PNG) before running this script.');
  process.exit(1);
}

// Without a native image dependency, copy the master to the 1024 target and write
// a manifest describing the sizes the standard requires. PNG resizing is done by
// the release pipeline from the same canonical master.
const manifest = {
  source: 'assets/app-icon/icon-source.png',
  generatedAt: new Date().toISOString(),
  sizes: [16, 32, 48, 64, 128, 256, 512, 1024],
  note: 'All sizes must be generated from this single canonical master per APP_ICON_STANDARD.',
};
await copyFile(master, join(outDir, 'icon-1024x1024.png'));
await writeFile(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

const svg = join(root, 'assets/branding/openstudio-icon.svg');
if (existsSync(svg)) {
  await mkdir(join(root, 'web'), { recursive: true });
  await copyFile(svg, join(root, 'web/favicon.svg'));
  const publicDir = join(root, 'src/ui/public');
  await mkdir(publicDir, { recursive: true });
  await copyFile(svg, join(publicDir, 'favicon.svg'));
  console.log('Copied favicon.svg to web/ and src/ui/public/');
}
console.log('Icon manifest written to assets/app-icon/derived/manifest.json');
