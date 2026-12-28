import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { startDaemon, type DaemonHandle } from '@openstudio/daemon';

const distDir = resolve('src/ui/dist');
let root: string;
let daemon: DaemonHandle;
let base: string;

beforeAll(async () => {
  if (!existsSync(join(distDir, 'index.html'))) throw new Error('UI bundle missing — run npm run build:ui before tests');
  root = mkdtempSync(join(tmpdir(), 'os-ui-'));
  daemon = await startDaemon({
    dataDir: join(root, 'data'),
    port: 0,
    vaultPassphrase: 'test-passphrase-1234',
    uiDistDir: distDir,
  });
  base = `http://127.0.0.1:${daemon.port}`;
});

afterAll(async () => {
  await daemon?.stop();
  rmSync(root, { recursive: true, force: true });
});

describe('served web UI', () => {
  it('serves the built index with CSP and hashed assets', async () => {
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain('frame-ancestors');
    const html = await res.text();
    expect(html).toContain('<title>OpenStudio</title>');
    expect(html).toContain('id="root"');
    const scriptMatch = /src="(\/assets\/[^"]+\.js)"/.exec(html);
    expect(scriptMatch).toBeTruthy();
    const asset = await fetch(`${base}${scriptMatch![1]}`);
    expect(asset.status).toBe(200);
    expect((await asset.text()).length).toBeGreaterThan(1000);
    const favicon = await fetch(`${base}/favicon.svg`);
    expect(favicon.status).toBe(200);
    expect(favicon.headers.get('content-type')).toContain('image/svg+xml');
  });

  it('falls back to index.html for client routes but 404s unknown API paths with auth', async () => {
    const route = await fetch(`${base}/projects`);
    expect(route.status).toBe(200);
    expect(await route.text()).toContain('id="root"');
    const unknownApi = await fetch(`${base}/v1/does-not-exist`);
    expect(unknownApi.status).toBe(401); // API never falls back to HTML; auth required first
    const authed = await fetch(`${base}/v1/does-not-exist`, { headers: { authorization: `Bearer ${daemon.deviceToken}` } });
    expect(authed.status).toBe(404);
    expect(authed.headers.get('content-type')).toContain('application/problem+json');
  });

  it('rejects path traversal attempts outside the dist directory', async () => {
    const res = await fetch(`${base}/..%2f..%2fpackage.json`);
    expect([400, 403, 404]).toContain(res.status);
  });
});
