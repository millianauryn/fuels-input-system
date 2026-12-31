// Uji penyajian build web statis (deploy tanpa nginx): pemisahan navigasi
// browser vs fetch API, fallback berkas, cache, dan pembatasan path.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { indexResponse, serveWebFile, webDistRoot, wantsSpaDocument } from '../src/webStatic';

const RUN = randomUUID().slice(0, 8);
const DIST = resolve(import.meta.dir, `.tmp-dist-${RUN}`);
const OUTSIDE = resolve(import.meta.dir, `.tmp-secret-${RUN}.txt`);
const SECRET = `RAHASIA-${RUN}`;

const HTML_NAV = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

beforeAll(async () => {
  await mkdir(resolve(DIST, 'assets'), { recursive: true });
  await writeFile(resolve(DIST, 'index.html'), '<div id="root">APP_MARKER</div>');
  await writeFile(resolve(DIST, 'assets', 'app.js'), 'console.log("JS_MARKER");');
  await writeFile(OUTSIDE, SECRET);
});

afterAll(async () => {
  await rm(DIST, { recursive: true, force: true });
  await rm(OUTSIDE, { force: true });
});

describe('webDistRoot', () => {
  test('tanpa WEB_DIST → null (server tetap API-only)', () => {
    expect(webDistRoot(undefined)).toBeNull();
    expect(webDistRoot('')).toBeNull();
  });

  test('dengan WEB_DIST → path absolut', () => {
    expect(webDistRoot(DIST)).toBe(resolve(DIST));
  });
});

describe('wantsSpaDocument', () => {
  test('navigasi browser GET text/html tanpa ekstensi → true', () => {
    expect(wantsSpaDocument('GET', HTML_NAV, '/')).toBe(true);
    expect(wantsSpaDocument('GET', HTML_NAV, '/audit/update')).toBe(true);
  });

  test('fetch API (Accept */*), POST, dan berkas ber-ekstensi → false', () => {
    expect(wantsSpaDocument('GET', '*/*', '/refuels')).toBe(false);
    expect(wantsSpaDocument('POST', HTML_NAV, '/refuels')).toBe(false);
    expect(wantsSpaDocument('GET', HTML_NAV, '/assets/app.js')).toBe(false);
    expect(wantsSpaDocument('GET', HTML_NAV, '/public/apk/x.apk')).toBe(false);
  });
});

describe('indexResponse', () => {
  test('index.html dengan cache-control no-cache', async () => {
    const res = await indexResponse(DIST);
    expect(res?.status).toBe(200);
    expect(res?.headers.get('content-type')).toContain('text/html');
    expect(res?.headers.get('cache-control')).toBe('no-cache');
    expect(await res!.text()).toContain('APP_MARKER');
  });

  test('dist tanpa index.html → null', async () => {
    expect(await indexResponse(resolve(DIST, 'assets'))).toBeNull();
  });
});

describe('serveWebFile', () => {
  test('aset ber-hash → dilayani dengan cache immutable', async () => {
    const res = await serveWebFile(DIST, '/assets/app.js');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('javascript');
    expect(res.headers.get('cache-control')).toContain('immutable');
    expect(await res.text()).toContain('JS_MARKER');
  });

  test('path tidak ada → JSON 404, bukan index.html', async () => {
    const res = await serveWebFile(DIST, '/admin/tidak-ada');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.text()).toContain('NOT_FOUND');
  });

  test('traversal tidak pernah menyentuh file di luar dist', async () => {
    const res = await serveWebFile(DIST, `/../${OUTSIDE.split(/[\\/]/).pop()}`);
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain(SECRET);
  });
});
