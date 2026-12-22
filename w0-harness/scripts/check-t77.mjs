import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

const EVIDENCE_FILE = 'docs/evidence/phase-0-evidence.md';
const GATE_ROW = 'Section 3 -> P0-2b: private-staging photo publisher (line 70)';
const MANUAL_GATE_REMAINING = 'Signed-out real-phone fresh private tab screen recording loading the same URL (T77(a))';

function parseArgs(argv) {
  const opts = {
    url: process.env.W0_T77_URL || '',
    origin: '',
    fileId: '',
    out: path.join(ROOT, 'w0-harness', 'evidence', 'w0-9-t77-cookieless.json'),
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--url') opts.url = String(argv[++i] || '').trim();
    else if (a === '--origin') opts.origin = String(argv[++i] || '').trim();
    else if (a === '--file-id') opts.fileId = String(argv[++i] || '').trim();
    else if (a === '--out') opts.out = path.resolve(String(argv[++i] || opts.out));
    else throw new Error(`Unknown flag: ${a}`);
  }

  if (!opts.url && opts.origin && opts.fileId) {
    opts.url = `${opts.origin.replace(/\/$/, '')}/photos/${opts.fileId}-1200.jpg`;
  }
  return opts;
}

function printHelp() {
  console.log(`Usage: node w0-harness/scripts/check-t77.mjs --url <https://.../photos/<file_id>-1200.jpg>

Options:
  --url <url>        Full photo URL to fetch cookieless (or env W0_T77_URL)
  --origin <origin>  Alternative: origin URL combined with --file-id
  --file-id <id>     Alternative: Drive file_id combined with --origin
  --out <path>       Output JSON log (default: w0-harness/evidence/w0-9-t77-cookieless.json)

Gate reference:
  Evidence file: ${EVIDENCE_FILE}
  Gate row:      ${GATE_ROW}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  if (!opts.url) {
    printHelp();
    throw new Error('Missing --url (or --origin + --file-id, or W0_T77_URL)');
  }

  const t0 = Date.now();
  const res = await fetch(opts.url, {
    method: 'GET',
    credentials: 'omit',
    redirect: 'manual',
    headers: {
      Accept: 'image/jpeg,image/webp,*/*'
    }
  });
  const elapsedMs = Date.now() - t0;

  const rawHeaders = {};
  for (const [k, v] of res.headers.entries()) {
    if (k.toLowerCase() === 'set-cookie') continue;
    rawHeaders[k] = v;
  }

  const contentTypeFull = res.headers.get('content-type') || '';
  const contentTypeBase = contentTypeFull.split(';')[0].trim().toLowerCase();
  const buf = Buffer.from(await res.arrayBuffer());

  const errors = [];
  if (res.status !== 200) {
    errors.push(`Expected HTTP 200, got ${res.status}`);
  }
  if (contentTypeBase !== 'image/jpeg') {
    errors.push(`Expected Content-Type image/jpeg, got "${contentTypeFull}"`);
  }
  if (buf.length === 0) {
    errors.push('Empty response body');
  } else if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
    errors.push('Response bytes do not start with JPEG SOI (FF D8 FF)');
  }

  let imageMeta = null;
  if (errors.length === 0) {
    try {
      const m = await sharp(buf).metadata();
      imageMeta = {
        format: m.format || null,
        width: m.width || null,
        height: m.height || null,
        has_exif: Boolean(m.exif)
      };
    } catch (err) {
      errors.push(`sharp metadata failed: ${err && err.message ? err.message : String(err)}`);
    }
  }

  const result = {
    executed_at: new Date().toISOString(),
    url: opts.url,
    cookieless: true,
    http_status: res.status,
    content_type: contentTypeFull,
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    elapsed_ms: elapsedMs,
    headers: rawHeaders,
    image_meta: imageMeta,
    passed: errors.length === 0,
    errors,
    evidence_target: {
      evidence_file: EVIDENCE_FILE,
      gate_row: GATE_ROW,
      manual_gate_remaining: MANUAL_GATE_REMAINING
    }
  };

  await fs.mkdir(path.dirname(opts.out), { recursive: true });
  await fs.writeFile(opts.out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  console.log(`SAVED_T77_LOG=${opts.out}`);

  if (!result.passed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err && err.message ? err.message : String(err));
  process.exit(1);
});
