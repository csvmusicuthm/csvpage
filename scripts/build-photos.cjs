'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const SOURCE_PHOTOS_DIR_NAME = 'photos';
const MAX_INPUT_BYTES = 5000000;
const BUILD_CONCURRENCY = 4;
const PHOTO_NAME_RE = /^([A-Za-z0-9_-]{3,200}?)(?:-1200)?\.(jpg|jpeg|png|webp)$/i;
const EXEC_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

/**
 * Emit 600w WebP, 1200w WebP, and 1200w JPEG from a single decoded/rotated Sharp
 * pipeline without modifying or double-encoding the source original.
 */
async function processPhoto(inputBuffer, id, destPhotosDir) {
  if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length === 0) {
    throw new Error(`Empty photo input for ${id}`);
  }
  if (inputBuffer.length > MAX_INPUT_BYTES) {
    throw new Error(`Photo ${id} exceeds ${MAX_INPUT_BYTES} bytes`);
  }

  const base = sharp(inputBuffer, { limitInputPixels: 60000000 });
  const meta = await base.metadata();
  if (!meta || !meta.width || meta.width < 100) {
    throw new Error(`Invalid image dimensions for ${id}`);
  }

  const rotated = base.rotate();
  const [webp600, webp1200, jpg1200] = await Promise.all([
    rotated.clone()
      .resize({ width: 600, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true }),
    rotated.clone()
      .resize({ width: 1200, withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true }),
    rotated.clone()
      .resize({ width: 1200, withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer({ resolveWithObject: true })
  ]);

  const out600Webp = path.join(destPhotosDir, `${id}-600.webp`);
  const out1200Webp = path.join(destPhotosDir, `${id}-1200.webp`);
  const out1200Jpg = path.join(destPhotosDir, `${id}-1200.jpg`);

  await Promise.all([
    fs.writeFile(out600Webp, webp600.data),
    fs.writeFile(out1200Webp, webp1200.data),
    fs.writeFile(out1200Jpg, jpg1200.data)
  ]);

  return {
    id,
    outputs: [
      { file: `${id}-600.webp`, width: webp600.info.width, height: webp600.info.height, bytes: webp600.data.length },
      { file: `${id}-1200.webp`, width: webp1200.info.width, height: webp1200.info.height, bytes: webp1200.data.length },
      { file: `${id}-1200.jpg`, width: jpg1200.info.width, height: jpg1200.info.height, bytes: jpg1200.data.length }
    ]
  };
}

/**
 * Build production storefront `web/` into `dist/` and emit optimized `/photos/*` assets
 * from source originals in `photos/` (outside `dist/`).
 */
async function build(opts = {}) {
  const webDir = opts.webDir || path.join(ROOT, 'web');
  const photosDir = opts.photosDir || path.join(ROOT, SOURCE_PHOTOS_DIR_NAME);
  const outDir = opts.outDir || path.join(ROOT, 'dist');
  const apiUrl = opts.apiUrl !== undefined ? String(opts.apiUrl).trim() : String(process.env.CSV_API_URL || '').trim();

  if (apiUrl && !EXEC_URL_RE.test(apiUrl)) {
    throw new Error('CSV_API_URL must match https://script.google.com/macros/s/.../exec');
  }

  if (path.basename(outDir) !== 'dist' && !opts.outDir) {
    throw new Error('Invalid output directory');
  }

  await fs.rm(outDir, { recursive: true, force: true });
  await fs.cp(webDir, outDir, { recursive: true });

  if (apiUrl) {
    const distIndex = path.join(outDir, 'index.html');
    const html = await fs.readFile(distIndex, 'utf8');
    const updated = html.replace(
      /<meta\s+name="csv-api-url"\s+content="[^"]*">/i,
      `<meta name="csv-api-url" content="${apiUrl}">`
    );
    await fs.writeFile(distIndex, updated, 'utf8');
  }

  const destPhotosDir = path.join(outDir, 'photos');
  let entries = [];
  try {
    entries = await fs.readdir(photosDir, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { copiedWeb: true, processedPhotos: [] };
    }
    throw err;
  }

  const items = [];
  const seenIds = new Map();
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const match = entry.name.match(PHOTO_NAME_RE);
    if (!match) continue;
    const id = match[1];
    if (seenIds.has(id)) {
      throw new Error(`Duplicate normalized photo ID "${id}" from "${seenIds.get(id)}" and "${entry.name}"`);
    }
    seenIds.set(id, entry.name);
    items.push({ id, srcPath: path.join(photosDir, entry.name) });
  }

  if (items.length === 0) {
    return { copiedWeb: true, processedPhotos: [] };
  }

  await fs.mkdir(destPhotosDir, { recursive: true });
  const concurrency = Math.max(1, Number(opts.concurrency) || BUILD_CONCURRENCY);
  const processedPhotos = new Array(items.length);
  let nextIdx = 0;
  async function worker() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      const item = items[idx];
      const buf = await fs.readFile(item.srcPath);
      processedPhotos[idx] = await processPhoto(buf, item.id, destPhotosDir);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return { copiedWeb: true, processedPhotos };
}

module.exports = {
  build,
  processPhoto,
  SOURCE_PHOTOS_DIR_NAME,
  MAX_INPUT_BYTES,
  PHOTO_NAME_RE,
  EXEC_URL_RE
};

if (require.main === module) {
  build()
    .then((summary) => {
      console.log(JSON.stringify(summary));
    })
    .catch((err) => {
      console.error(err && err.message ? err.message : String(err));
      process.exitCode = 1;
    });
}
