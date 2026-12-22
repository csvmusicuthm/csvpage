import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

function parseArgs(argv) {
  const opts = {
    mode: 'all',
    sizes: [250, 500, 1024, 2048, 3072, 4096, 5120],
    format: 'jpeg',
    writeDrive: true,
    counts: [5, 10, 15],
    photoKb: 350,
    repo: process.env.W0_GH_REPO || '',
    branch: process.env.W0_GH_BRANCH || 'w0-bench-disposable',
    createBranchFrom: '',
    cleanup: false,
    dryRun: false,
    out: path.join(ROOT, 'w0-harness', 'evidence', 'w0-8-bench-results.json'),
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--mode') opts.mode = String(argv[++i] || 'all').toLowerCase();
    else if (a === '--sizes') opts.sizes = String(argv[++i] || '').split(',').map((s) => Number(s.trim())).filter((n) => n > 0);
    else if (a === '--format') opts.format = String(argv[++i] || 'jpeg').toLowerCase();
    else if (a === '--no-drive') opts.writeDrive = false;
    else if (a === '--counts') opts.counts = String(argv[++i] || '').split(',').map((s) => Number(s.trim())).filter((n) => n > 0);
    else if (a === '--photo-kb') opts.photoKb = Number(argv[++i] || 350);
    else if (a === '--repo') opts.repo = String(argv[++i] || '');
    else if (a === '--branch') opts.branch = String(argv[++i] || '');
    else if (a === '--create-branch-from') opts.createBranchFrom = String(argv[++i] || '');
    else if (a === '--cleanup') opts.cleanup = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--out') opts.out = path.resolve(String(argv[++i] || opts.out));
    else throw new Error(`Unknown flag: ${a}`);
  }
  return opts;
}

function printHelp() {
  console.log(`Usage: node w0-harness/scripts/bench-w0-8.mjs [options]

Options:
  --mode <upload|git|all>     Benchmark mode (default: all)
  --sizes <csv-kib>           Stepped raw KiB sizes (default: 250,500,1024,2048,3072,4096,5120)
  --format <jpeg|webp|both>   Image format for upload ceiling (default: jpeg)
  --no-drive                  Skip Drive write+trash inside GAS w0.uploadBench
  --counts <csv>              Batch photo counts for Git Data API (default: 5,10,15)
  --photo-kb <num>            Target KiB per synthetic photo in Git batches (default: 350)
  --repo <owner/repo>         Disposable test GitHub repo (or env W0_GH_REPO)
  --branch <name>             Disposable test branch (never main/master; default: w0-bench-disposable)
  --create-branch-from <ref>  Create --branch from ref if missing (e.g. main)
  --cleanup                   Remove w0bench-* files in a final commit after batch tests
  --dry-run                   Generate payloads locally and verify without network calls
  --out <path>                Output JSON path (default: w0-harness/evidence/w0-8-bench-results.json)

Env vars (live mode):
  Upload: W0_BASE_URL (default https://csv-w0-test.pages.dev), W0_ADMIN_ID, W0_ADMIN_PASS
  Git:    W0_GH_TOKEN, W0_GH_REPO, W0_GH_BRANCH`);
}

function makeTexturedRawRgb(width, height, seed = 42) {
  const buf = Buffer.allocUnsafe(width * height * 3);
  let s = seed >>> 0;
  for (let y = 0; y < height; y++) {
    const rowBase = (y * 197) & 255;
    for (let x = 0; x < width; x++) {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      const noise = (s >>> 24) & 0x3f;
      const idx = (y * width + x) * 3;
      buf[idx] = (rowBase + ((x * 3) & 127) + noise) & 255;
      buf[idx + 1] = ((y * 2) + ((x * 5) & 127) + noise) & 255;
      buf[idx + 2] = (128 + ((x ^ y) & 63) + noise) & 255;
    }
  }
  return buf;
}

/**
 * Append a valid JPEG COM (0xFF 0xFE) segment before EOI (0xFF 0xD9) to hit exact targetBytes
 * while remaining 100% decodable by sharp and browsers.
 */
function padJpegToTarget(jpegBuf, targetBytes) {
  if (jpegBuf.length >= targetBytes) return jpegBuf;
  const eoiIdx = jpegBuf.length - 2;
  if (jpegBuf[eoiIdx] !== 0xff || jpegBuf[eoiIdx + 1] !== 0xd9) {
    throw new Error('Unexpected JPEG structure (missing EOI)');
  }
  const chunks = [jpegBuf.subarray(0, eoiIdx)];
  let remaining = targetBytes - jpegBuf.length;
  while (remaining > 0) {
    if (remaining <= 4) {
      const lenField = remaining;
      const seg = Buffer.alloc(lenField + 2, 0x41);
      seg[0] = 0xff;
      seg[1] = 0xfe;
      seg.writeUInt16BE(lenField, 2);
      chunks.push(seg);
      break;
    }
    const maxData = Math.min(65531, remaining - 4);
    const lenField = maxData + 2;
    const seg = Buffer.alloc(4 + maxData);
    seg[0] = 0xff;
    seg[1] = 0xfe;
    seg.writeUInt16BE(lenField, 2);
    crypto.randomFillSync(seg, 4, maxData);
    chunks.push(seg);
    remaining -= (4 + maxData);
  }
  chunks.push(jpegBuf.subarray(eoiIdx));
  return Buffer.concat(chunks);
}

async function generateSyntheticImage(targetKiB, format, seed = 42) {
  const targetBytes = Math.round(targetKiB * 1024);
  let side = Math.max(400, Math.min(2600, Math.round(Math.sqrt(targetBytes * 1.4))));
  let encoded;

  for (let attempt = 0; attempt < 5; attempt++) {
    const raw = makeTexturedRawRgb(side, side, seed + attempt);
    const pipeline = sharp(raw, { raw: { width: side, height: side, channels: 3 } });
    encoded = format === 'webp'
      ? await pipeline.webp({ quality: 92 }).toBuffer()
      : await pipeline.jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();

    if (encoded.length >= targetBytes * 0.92 || side >= 2600) break;
    const scale = Math.sqrt(targetBytes / Math.max(1, encoded.length)) * 1.05;
    side = Math.min(2600, Math.max(side + 128, Math.round(side * scale)));
  }

  if (format === 'jpeg' && encoded.length < targetBytes) {
    encoded = padJpegToTarget(encoded, targetBytes);
  }

  const sha256 = crypto.createHash('sha256').update(encoded).digest('hex');
  return {
    format,
    mime_type: format === 'webp' ? 'image/webp' : 'image/jpeg',
    buffer: encoded,
    raw_bytes: encoded.length,
    sha256
  };
}

async function runUploadBench(opts) {
  const baseUrl = (process.env.W0_BASE_URL || 'https://csv-w0-test.pages.dev').replace(/\/$/, '');
  const adminId = process.env.W0_ADMIN_ID || 'admin_beta';
  const adminPass = process.env.W0_ADMIN_PASS || '';
  const formats = opts.format === 'both' ? ['jpeg', 'webp'] : [opts.format];

  let cookie = '';
  let csrf = '';
  if (!opts.dryRun) {
    if (!adminPass) throw new Error('W0_ADMIN_PASS env var required for live upload benchmark');
    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin_id: adminId, passcode: adminPass })
    });
    const loginJson = await loginRes.json();
    if (loginRes.status !== 200 || !loginJson.ok) {
      throw new Error(`Login failed (${loginRes.status}): ${JSON.stringify(loginJson)}`);
    }
    cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    csrf = loginJson.data.csrf_token;
  }

  const steps = [];
  for (const fmt of formats) {
    for (const kib of opts.sizes) {
      const img = await generateSyntheticImage(kib, fmt, kib + (fmt === 'webp' ? 1000 : 0));
      const b64 = img.buffer.toString('base64');
      const cmdId = `W08-${fmt.toUpperCase()}-${kib}K-${crypto.randomBytes(3).toString('hex')}`;
      const bodyObj = {
        command_id: cmdId,
        mime_type: img.mime_type,
        raw_bytes: img.raw_bytes,
        sha256: img.sha256,
        file_base64: b64,
        write_drive: opts.writeDrive
      };
      const wireBytes = Buffer.byteLength(JSON.stringify(bodyObj), 'utf8');

      if (opts.dryRun) {
        steps.push({
          target_kib: kib,
          format: fmt,
          raw_bytes: img.raw_bytes,
          base64_chars: b64.length,
          client_wire_bytes: wireBytes,
          dry_run: true,
          ok: true
        });
        continue;
      }

      const t0 = Date.now();
      let httpStatus = 0;
      let resJson = null;
      let fetchErr = null;
      try {
        const res = await fetch(`${baseUrl}/api/admin/upload-bench`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cookie,
            Origin: baseUrl,
            'X-CSRF-Token': csrf
          },
          body: JSON.stringify(bodyObj)
        });
        httpStatus = res.status;
        const txt = await res.text();
        try { resJson = JSON.parse(txt); } catch (_) { resJson = { ok: false, raw_snippet: txt.slice(0, 200) }; }
      } catch (err) {
        fetchErr = err && err.message ? err.message : String(err);
      }
      const totalRttMs = Date.now() - t0;

      const ok = Boolean(httpStatus === 200 && resJson && resJson.ok && resJson.data?.sha256_match);
      steps.push({
        target_kib: kib,
        format: fmt,
        raw_bytes: img.raw_bytes,
        base64_chars: b64.length,
        wire_json_bytes: resJson?.wire_json_bytes || wireBytes,
        http_status: httpStatus,
        ok,
        error_code: fetchErr ? 'FETCH_ERROR' : (ok ? null : (resJson?.error?.code || 'HTTP_' + httpStatus)),
        sha256_match: resJson?.data?.sha256_match ?? null,
        decode_ms: resJson?.data?.decode_ms ?? null,
        drive_write_ms: resJson?.data?.drive_write_ms ?? null,
        drive_trash_ms: resJson?.data?.drive_trash_ms ?? null,
        gas_ms: resJson?.data?.total_gas_ms ?? null,
        proxy_ms: resJson?.proxy_ms ?? null,
        total_rtt_ms: totalRttMs
      });
      console.log(`[W0.8 upload] ${fmt} ${kib} KiB -> status=${httpStatus} ok=${ok} wire=${wireBytes}B rtt=${totalRttMs}ms`);
    }
  }

  const passed = steps.filter((s) => s.ok);
  const failed = steps.filter((s) => !s.ok);
  const maxPassingRaw = passed.reduce((m, s) => Math.max(m, s.raw_bytes), 0);
  const maxPassingWire = passed.reduce((m, s) => Math.max(m, s.wire_json_bytes || s.client_wire_bytes || 0), 0);
  const firstFailRaw = failed.length > 0 ? failed[0].raw_bytes : null;
  const safeWireCap = firstFailRaw
    ? Math.min(maxPassingWire, Math.floor(firstFailRaw * 0.75))
    : maxPassingWire;

  return {
    base_url: opts.dryRun ? 'dry-run' : baseUrl,
    write_drive: opts.writeDrive,
    steps,
    summary: {
      highest_passing_raw_bytes: maxPassingRaw,
      highest_passing_wire_bytes: maxPassingWire,
      first_failing_raw_bytes: firstFailRaw,
      recommended_post_encode_wire_cap_bytes: safeWireCap,
      recommended_t82_delivered_budgets_kb: {
        product_600w_webp_target_kb: 80,
        product_1200w_webp_target_kb: 200,
        product_1200w_jpg_target_kb: 280,
        banner_desktop_webp_target_kb: 350,
        banner_phone_webp_target_kb: 220
      }
    }
  };
}

async function ghRequest(token, method, apiPath, bodyObj = null) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'csv-store-w0-bench',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (bodyObj !== null) headers['Content-Type'] = 'application/json';
  const t0 = Date.now();
  const res = await fetch(`https://api.github.com${apiPath}`, {
    method,
    headers,
    body: bodyObj !== null ? JSON.stringify(bodyObj) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { json = { raw: text.slice(0, 300) }; }
  return {
    status: res.status,
    ms: Date.now() - t0,
    token_expiry_header: res.headers.get('github-authentication-token-expiration') || null,
    json
  };
}

async function runGitBatchBench(opts) {
  const branch = String(opts.branch || '').trim();
  if (!branch || branch.toLowerCase() === 'main' || branch.toLowerCase() === 'master') {
    throw new Error(`REFUSED: --branch cannot be "${branch}" (never target main/master)`);
  }

  if (opts.dryRun) {
    const sample = await generateSyntheticImage(opts.photoKb, 'jpeg', 99);
    return {
      dry_run: true,
      branch,
      counts: opts.counts,
      sample_photo_bytes: sample.raw_bytes,
      sample_base64_chars: sample.buffer.toString('base64').length
    };
  }

  const token = process.env.W0_GH_TOKEN || '';
  if (!token) throw new Error('W0_GH_TOKEN env var required for Git Data API benchmark');
  if (!opts.repo || !opts.repo.includes('/')) throw new Error('--repo <owner/repo> (or W0_GH_REPO) required');

  // Ensure disposable branch exists
  let refRes = await ghRequest(token, 'GET', `/repos/${opts.repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  if (refRes.status === 404 && opts.createBranchFrom) {
    const baseRef = await ghRequest(token, 'GET', `/repos/${opts.repo}/git/ref/heads/${encodeURIComponent(opts.createBranchFrom)}`);
    if (baseRef.status !== 200) throw new Error(`Base branch ${opts.createBranchFrom} not found (${baseRef.status})`);
    const created = await ghRequest(token, 'POST', `/repos/${opts.repo}/git/refs`, {
      ref: `refs/heads/${branch}`,
      sha: baseRef.json.object.sha
    });
    if (created.status !== 201) throw new Error(`Failed creating branch ${branch}: ${created.status}`);
    refRes = await ghRequest(token, 'GET', `/repos/${opts.repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  }
  if (refRes.status !== 200) {
    throw new Error(`Branch ${branch} lookup failed (${refRes.status}). Pass --create-branch-from main if needed.`);
  }

  const sampleImg = await generateSyntheticImage(opts.photoKb, 'jpeg', 777);
  const sampleB64 = sampleImg.buffer.toString('base64');
  const batches = [];

  for (const count of opts.counts) {
    const tBatch0 = Date.now();
    const headRef = await ghRequest(token, 'GET', `/repos/${opts.repo}/git/ref/heads/${encodeURIComponent(branch)}`);
    const headSha = headRef.json.object.sha;
    const headCommit = await ghRequest(token, 'GET', `/repos/${opts.repo}/git/commits/${headSha}`);
    const baseTreeSha = headCommit.json.tree.sha;
    const treeRes = await ghRequest(token, 'GET', `/repos/${opts.repo}/git/trees/${baseTreeSha}?recursive=1`);
    const existingEntries = Array.isArray(treeRes.json.tree) ? treeRes.json.tree : [];
    const existingBenchPaths = existingEntries
      .filter((e) => e.type === 'blob' && String(e.path || '').startsWith('photos/w0bench-'))
      .map((e) => e.path);

    const blobMs = [];
    const treeItems = [];
    const runTag = crypto.randomBytes(3).toString('hex');
    for (let i = 0; i < count; i++) {
      const bRes = await ghRequest(token, 'POST', `/repos/${opts.repo}/git/blobs`, {
        content: sampleB64,
        encoding: 'base64'
      });
      if (bRes.status !== 201) {
        throw new Error(`Blob creation failed at ${i + 1}/${count}: ${bRes.status} ${JSON.stringify(bRes.json)}`);
      }
      blobMs.push(bRes.ms);
      treeItems.push({
        path: `photos/w0bench-${runTag}-${i + 1}.jpg`,
        mode: '100644',
        type: 'blob',
        sha: bRes.json.sha
      });
    }

    // D36 guard check: emit sha: null ONLY for paths actually in base_tree (never for absent paths)
    for (const p of existingBenchPaths) {
      treeItems.push({ path: p, mode: '100644', type: 'blob', sha: null });
    }

    const newTree = await ghRequest(token, 'POST', `/repos/${opts.repo}/git/trees`, {
      base_tree: baseTreeSha,
      tree: treeItems
    });
    if (newTree.status !== 201) throw new Error(`Tree create failed: ${newTree.status} ${JSON.stringify(newTree.json)}`);

    const newCommit = await ghRequest(token, 'POST', `/repos/${opts.repo}/git/commits`, {
      message: `w0.8 bench batch ${count} photos (${runTag})`,
      tree: newTree.json.sha,
      parents: [headSha]
    });
    if (newCommit.status !== 201) throw new Error(`Commit create failed: ${newCommit.status}`);

    const patchRef = await ghRequest(token, 'PATCH', `/repos/${opts.repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
      sha: newCommit.json.sha,
      force: false
    });
    if (patchRef.status !== 200) throw new Error(`Ref update failed: ${patchRef.status}`);

    const totalMs = Date.now() - tBatch0;
    const totalBlobMs = blobMs.reduce((a, b) => a + b, 0);
    batches.push({
      count,
      photo_bytes: sampleImg.raw_bytes,
      total_payload_bytes: sampleImg.raw_bytes * count,
      deleted_prior_bench_files: existingBenchPaths.length,
      token_expiry_header_seen: Boolean(treeRes.token_expiry_header),
      total_blob_ms: totalBlobMs,
      avg_blob_ms: Math.round(totalBlobMs / count),
      tree_ms: newTree.ms,
      commit_ms: newCommit.ms,
      ref_update_ms: patchRef.ms,
      total_batch_ms: totalMs,
      commit_sha: newCommit.json.sha
    });
    console.log(`[W0.8 git] count=${count} total=${totalMs}ms (blobs=${totalBlobMs}ms) sha=${newCommit.json.sha.slice(0, 7)}`);
  }

  if (opts.cleanup) {
    const headRef = await ghRequest(token, 'GET', `/repos/${opts.repo}/git/ref/heads/${encodeURIComponent(branch)}`);
    const headSha = headRef.json.object.sha;
    const headCommit = await ghRequest(token, 'GET', `/repos/${opts.repo}/git/commits/${headSha}`);
    const baseTreeSha = headCommit.json.tree.sha;
    const treeRes = await ghRequest(token, 'GET', `/repos/${opts.repo}/git/trees/${baseTreeSha}?recursive=1`);
    const toDelete = (treeRes.json.tree || [])
      .filter((e) => e.type === 'blob' && String(e.path || '').startsWith('photos/w0bench-'))
      .map((e) => ({ path: e.path, mode: '100644', type: 'blob', sha: null }));
    if (toDelete.length > 0) {
      const cleanTree = await ghRequest(token, 'POST', `/repos/${opts.repo}/git/trees`, { base_tree: baseTreeSha, tree: toDelete });
      const cleanCommit = await ghRequest(token, 'POST', `/repos/${opts.repo}/git/commits`, {
        message: 'w0.8 bench cleanup',
        tree: cleanTree.json.sha,
        parents: [headSha]
      });
      await ghRequest(token, 'PATCH', `/repos/${opts.repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
        sha: cleanCommit.json.sha,
        force: false
      });
    }
  }

  return {
    repo: opts.repo,
    branch,
    batches,
    gas_budget_note: 'GAS trigger budget <= 120s (hard limit 360s); per_sweep_cap keeps sequential blob+Drive I/O well under 60s and heap safe'
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const out = {
    executed_at: new Date().toISOString(),
    mode: opts.mode,
    dry_run: opts.dryRun
  };

  if (opts.mode === 'upload' || opts.mode === 'all') {
    out.upload_ceiling = await runUploadBench(opts);
  }
  if (opts.mode === 'git' || opts.mode === 'all') {
    out.git_batch_ceiling = await runGitBatchBench(opts);
  }

  await fs.mkdir(path.dirname(opts.out), { recursive: true });
  await fs.writeFile(opts.out, JSON.stringify(out, null, 2));
  console.log('SAVED_W0_8_RESULTS=' + opts.out);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
