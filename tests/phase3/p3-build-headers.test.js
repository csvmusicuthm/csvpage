'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const sharp = require('sharp');

const { build } = require('../../scripts/build-photos.cjs');

test('web/_headers enforces no-referrer, nosniff, strict CSP, no-store on HTML/order routes, immutable on /photos/*', async () => {
  const headersPath = path.resolve(__dirname, '../../web/_headers');
  const raw = await fs.readFile(headersPath, 'utf8');

  assert.match(raw, /Referrer-Policy:\s*no-referrer/);
  assert.match(raw, /X-Content-Type-Options:\s*nosniff/);
  assert.match(raw, /Content-Security-Policy:\s*default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self';/);
  assert.match(raw, /\/\r?\n\s+Cache-Control:\s*no-store/);
  assert.match(raw, /\/\*\.html\r?\n\s+Cache-Control:\s*no-store/);
  assert.match(raw, /\/photos\/\*\r?\n\s+Cache-Control:\s*public, max-age=31536000, immutable/);
});

test('build-photos.cjs emits 600w WebP, 1200w WebP, and 1200w JPG in dist/photos without modifying originals', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'csv-build-photos-'));
  const photosDir = path.join(tmpRoot, 'photos');
  const outDir = path.join(tmpRoot, 'dist');
  const webDir = path.resolve(__dirname, '../../web');

  await fs.mkdir(photosDir, { recursive: true });
  const origJpg = await sharp({
    create: { width: 1600, height: 1200, channels: 3, background: { r: 29, g: 110, b: 140 } }
  }).jpeg({ quality: 90 }).toBuffer();

  const origPath = path.join(photosDir, 'TEST-ITEM-1.jpg');
  await fs.writeFile(origPath, origJpg);
  const origStatBefore = await fs.stat(origPath);

  const summary = await build({ webDir, photosDir, outDir });
  assert.equal(summary.copiedWeb, true);
  assert.equal(summary.processedPhotos.length, 1);

  const w600 = await sharp(await fs.readFile(path.join(outDir, 'photos', 'TEST-ITEM-1-600.webp'))).metadata();
  const w1200 = await sharp(await fs.readFile(path.join(outDir, 'photos', 'TEST-ITEM-1-1200.webp'))).metadata();
  const j1200 = await sharp(await fs.readFile(path.join(outDir, 'photos', 'TEST-ITEM-1-1200.jpg'))).metadata();

  assert.equal(w600.format, 'webp');
  assert.equal(w600.width, 600);
  assert.equal(w1200.format, 'webp');
  assert.equal(w1200.width, 1200);
  assert.equal(j1200.format, 'jpeg');
  assert.equal(j1200.width, 1200);

  // Original outside dist remains untouched
  const origBufAfter = await fs.readFile(origPath);
  assert.equal(origBufAfter.equals(origJpg), true);
  assert.equal((await fs.stat(origPath)).size, origStatBefore.size);

  // Web files copied into dist
  const copiedHeaders = await fs.readFile(path.join(outDir, '_headers'), 'utf8');
  assert.match(copiedHeaders, /Referrer-Policy: no-referrer/);

  await fs.rm(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});
