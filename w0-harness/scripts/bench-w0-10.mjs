import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const { build, MAX_INPUT_BYTES } = require('../../scripts/build-photos.cjs');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

const PAGES_BUILD_TIMEOUT_SEC = 1200; // 20 minutes Cloudflare Pages build limit

function parseArgs(argv) {
  const opts = {
    count: 40,
    out: path.join(ROOT, 'w0-harness', 'evidence', 'w0-10-local-baseline.json'),
    keepTmp: true,
    help: false
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--count') opts.count = Math.max(1, Number(argv[++i] || 40));
    else if (a === '--out') opts.out = path.resolve(String(argv[++i] || opts.out));
    else if (a === '--no-keep-tmp') opts.keepTmp = false;
    else throw new Error(`Unknown flag: ${a}`);
  }
  return opts;
}

function makeSyntheticRaw(width, height, seed) {
  const buf = Buffer.allocUnsafe(width * height * 3);
  let s = seed >>> 0;
  for (let y = 0; y < height; y++) {
    const band = (y * 131) & 255;
    for (let x = 0; x < width; x++) {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      const n = (s >>> 25) & 0x1f;
      const idx = (y * width + x) * 3;
      buf[idx] = (band + ((x >> 2) & 127) + n) & 255;
      buf[idx + 1] = (((y >> 1) & 127) + ((x * 3) & 63) + n) & 255;
      buf[idx + 2] = (96 + (((x ^ y) >> 1) & 63) + n) & 255;
    }
  }
  return buf;
}

function buildPhotoSpecs(totalCount) {
  const baseMix = [
    { kind: 'hero-desktop', width: 1920, height: 760, ext: 'jpg' },
    { kind: 'hero-desktop', width: 1920, height: 760, ext: 'jpg' },
    { kind: 'hero-desktop', width: 1920, height: 760, ext: 'jpg' },
    { kind: 'hero-desktop', width: 1920, height: 760, ext: 'png' },
    { kind: 'collection-desktop', width: 2400, height: 800, ext: 'jpg' },
    { kind: 'collection-desktop', width: 2400, height: 800, ext: 'jpg' },
    { kind: 'collection-desktop', width: 2400, height: 800, ext: 'jpg' },
    { kind: 'collection-desktop', width: 2400, height: 800, ext: 'png' },
    { kind: 'banner-phone', width: 1080, height: 1080, ext: 'jpg' },
    { kind: 'banner-phone', width: 1080, height: 1080, ext: 'jpg' },
    { kind: 'banner-phone', width: 1080, height: 1080, ext: 'jpg' },
    { kind: 'banner-phone', width: 1080, height: 1080, ext: 'jpg' },
    { kind: 'banner-phone', width: 1080, height: 1080, ext: 'jpg' },
    { kind: 'banner-phone', width: 1080, height: 1080, ext: 'jpg' },
    { kind: 'banner-phone', width: 1080, height: 1080, ext: 'jpg' },
    { kind: 'banner-phone', width: 1080, height: 1080, ext: 'jpg' }
  ];
  const productShapes = [
    { kind: 'product-square', width: 1600, height: 1600, ext: 'jpg' },
    { kind: 'product-landscape', width: 1600, height: 1200, ext: 'jpg' },
    { kind: 'product-portrait', width: 1600, height: 2000, ext: 'jpg' }
  ];

  const specs = [];
  for (let i = 0; i < totalCount; i++) {
    const tpl = i < baseMix.length ? baseMix[i] : productShapes[(i - baseMix.length) % productShapes.length];
    specs.push({
      id: `w0synth_${String(i + 1).padStart(2, '0')}_${tpl.kind.replace(/-/g, '_')}`,
      ...tpl
    });
  }
  return specs;
}

async function generateSyntheticPhotos(photosDir, count) {
  await fs.rm(photosDir, { recursive: true, force: true });
  await fs.mkdir(photosDir, { recursive: true });
  const specs = buildPhotoSpecs(count);
  let totalSourceBytes = 0;
  const countsByKind = {};

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const raw = makeSyntheticRaw(s.width, s.height, 1000 + i * 37);
    const pipe = sharp(raw, { raw: { width: s.width, height: s.height, channels: 3 } });
    let encoded = s.ext === 'png'
      ? await pipe.png({ compressionLevel: 9 }).toBuffer()
      : await pipe.jpeg({ quality: 86 }).toBuffer();

    if (encoded.length > MAX_INPUT_BYTES && s.ext === 'png') {
      encoded = await sharp(raw, { raw: { width: s.width, height: s.height, channels: 3 } })
        .png({ compressionLevel: 9, palette: true, quality: 85 })
        .toBuffer();
    }
    if (encoded.length > MAX_INPUT_BYTES) {
      throw new Error(`Synthetic ${s.id} exceeded MAX_INPUT_BYTES (${encoded.length})`);
    }

    const filePath = path.join(photosDir, `${s.id}.${s.ext}`);
    await fs.writeFile(filePath, encoded);
    totalSourceBytes += encoded.length;
    countsByKind[s.kind] = (countsByKind[s.kind] || 0) + 1;
  }

  return { specs, totalSourceBytes, countsByKind };
}

async function runBuildPass(webDir, photosDir, outDir) {
  const t0 = Date.now();
  const summary = await build({ webDir, photosDir, outDir });
  const elapsedMs = Date.now() - t0;
  let totalOutputBytes = 0;
  let outputFileCount = 0;
  for (const item of summary.processedPhotos) {
    for (const o of item.outputs) {
      totalOutputBytes += o.bytes;
      outputFileCount++;
    }
  }
  return {
    elapsed_ms: elapsedMs,
    ms_per_photo: Number((elapsedMs / Math.max(1, summary.processedPhotos.length)).toFixed(1)),
    processed_count: summary.processedPhotos.length,
    output_file_count: outputFileCount,
    total_output_bytes: totalOutputBytes,
    peak_rss_mb: Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1)),
    sample_first_output: summary.processedPhotos[0] || null
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node w0-harness/scripts/bench-w0-10.mjs [--count 40] [--out <path>] [--no-keep-tmp]');
    return;
  }

  const tmpPhotosDir = path.join(ROOT, 'w0-harness', 'tmp', 'w0-10-photos');
  const tmpDistDir = path.join(ROOT, 'w0-harness', 'tmp', 'w0-10-dist');
  const webDir = path.join(ROOT, 'web');

  const genT0 = Date.now();
  const gen = await generateSyntheticPhotos(tmpPhotosDir, opts.count);
  const genMs = Date.now() - genT0;

  const coldRun = await runBuildPass(webDir, tmpPhotosDir, tmpDistDir);
  const repeatRun = await runBuildPass(webDir, tmpPhotosDir, tmpDistDir);

  let exifStrippedSample = null;
  if (coldRun.sample_first_output && coldRun.sample_first_output.outputs[0]) {
    const samplePath = path.join(tmpDistDir, 'photos', coldRun.sample_first_output.outputs[0].file);
    const meta = await sharp(samplePath).metadata();
    exifStrippedSample = { file: coldRun.sample_first_output.outputs[0].file, has_exif: Boolean(meta.exif) };
  }

  if (!opts.keepTmp) {
    await fs.rm(tmpPhotosDir, { recursive: true, force: true });
    await fs.rm(tmpDistDir, { recursive: true, force: true });
  }

  const result = {
    executed_at: new Date().toISOString(),
    node_version: process.version,
    platform: process.platform,
    arch: process.arch,
    photo_count: opts.count,
    counts_by_kind: gen.countsByKind,
    total_source_bytes: gen.totalSourceBytes,
    generation_ms: genMs,
    local_cold_build: coldRun,
    local_repeat_build: repeatRun,
    exif_stripped_sample: exifStrippedSample,
    pages_build_timeout_sec: PAGES_BUILD_TIMEOUT_SEC,
    cloudflare_pages_instructions: [
      '1. Create a disposable branch from main (e.g. w0-bench-build-40photos), NEVER main.',
      '2. Copy w0-harness/tmp/w0-10-photos/* into photos/ on that disposable branch and push ONLY that disposable branch.',
      '3. Trigger a Cloudflare Pages Preview build on the test project for branch w0-bench-build-40photos (npm run build -> scripts/build-photos.cjs).',
      '4. Record the actual Pages cold build duration from the Cloudflare build log against the 20-minute (1200s) Pages build timeout.',
      '5. Trigger a second preview build if a cache directory is configured to record warm timing, then delete the disposable branch.'
    ]
  };

  await fs.mkdir(path.dirname(opts.out), { recursive: true });
  await fs.writeFile(opts.out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  console.log(`SAVED_W0_10_BASELINE=${opts.out}`);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
