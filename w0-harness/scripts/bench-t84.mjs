import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

const DEFAULT_OUT = path.join(ROOT, 'w0-harness', 't84-results.jsonl');
const DEFAULT_SELECTOR = 'button.tile[data-action="open-product"][data-item-id]';
const DEFAULT_MARK = 'first-product-card';

function parseArgs(argv) {
  const opts = {
    url: process.env.W0_T84_URL || '',
    runs: 7,
    spacingSec: 70,
    allowShortSpacing: false,
    session: 'session',
    out: DEFAULT_OUT,
    selector: DEFAULT_SELECTOR,
    mark: DEFAULT_MARK,
    cpuRate: 4,
    timeoutMs: 30000,
    report: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--url') opts.url = String(argv[++i] || '').trim();
    else if (a === '--runs') opts.runs = Math.max(1, Number(argv[++i] || 7));
    else if (a === '--spacing-sec') opts.spacingSec = Number(argv[++i] || 70);
    else if (a === '--allow-short-spacing') opts.allowShortSpacing = true;
    else if (a === '--session') opts.session = String(argv[++i] || 'session').trim();
    else if (a === '--out') opts.out = path.resolve(String(argv[++i] || DEFAULT_OUT));
    else if (a === '--selector') opts.selector = String(argv[++i] || DEFAULT_SELECTOR);
    else if (a === '--mark') opts.mark = String(argv[++i] || DEFAULT_MARK);
    else if (a === '--cpu-rate') opts.cpuRate = Number(argv[++i] || 4);
    else if (a === '--timeout-ms') opts.timeoutMs = Number(argv[++i] || 30000);
    else if (a === '--report') opts.report = true;
    else throw new Error(`Unknown flag: ${a}`);
  }
  return opts;
}

function printHelp() {
  console.log(`Usage:
  Run a session:
    node w0-harness/scripts/bench-t84.mjs --url <https://...> --runs 7 --spacing-sec 70 --session morning
  Print §7.2 verdict report:
    node w0-harness/scripts/bench-t84.mjs --report [--out w0-harness/t84-results.jsonl]

Options:
  --url <url>              Target storefront URL (or env W0_T84_URL)
  --runs <n>               Number of cold loads in this session (default: 7)
  --spacing-sec <sec>      Minimum seconds between consecutive runs (default: 70; must be >= 65)
  --allow-short-spacing    Allow < 65s spacing (ONLY for local smoke tests)
  --session <name>         Session label: morning | evening | night (default: session)
  --out <path>             JSONL log file (default: w0-harness/t84-results.jsonl)
  --selector <css>         First product card selector (default: ${DEFAULT_SELECTOR})
  --mark <name>            Native performance.mark name to prefer (default: ${DEFAULT_MARK})
  --cpu-rate <n>           CDP CPU throttling multiplier (default: 4)
  --timeout-ms <ms>        Per-run timeout (default: 30000)
  --report                 Compute min/p50/p75/p95/max and §7.2 verdict without running browser`);
}

function loadPlaywright() {
  const candidates = [];
  if (process.env.PLAYWRIGHT_PACKAGE_PATH) candidates.push(process.env.PLAYWRIGHT_PACKAGE_PATH);
  candidates.push('playwright', 'playwright-core');

  const linksDir = process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', '.links')
    : path.join(os.homedir(), '.cache', 'ms-playwright', '.links');

  if (linksDir && fsSync.existsSync(linksDir)) {
    for (const entry of fsSync.readdirSync(linksDir)) {
      try {
        const target = fsSync.readFileSync(path.join(linksDir, entry), 'utf8').trim();
        if (target) candidates.push(target);
      } catch (_) { /* ignore */ }
    }
  }

  for (const mod of candidates) {
    try {
      const pw = require(mod);
      if (pw && pw.chromium) return { pw, source: mod };
    } catch (_) { /* try next */ }
  }
  throw new Error('Playwright Chromium package not found. Install playwright-core or set PLAYWRIGHT_PACKAGE_PATH.');
}

async function readJsonl(filePath) {
  try {
    const text = await fs.readFile(filePath, 'utf8');
    return text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } catch (err) {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  }
}

function quantileNearestRank(sorted, q) {
  if (sorted.length === 0) return null;
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1));
  return sorted[idx];
}

function quantileLinear(sorted, q) {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

async function printReport(outPath) {
  const rows = await readJsonl(outPath);
  if (rows.length === 0) {
    console.log(`No runs found in ${outPath}`);
    return;
  }

  const valid = rows.filter((r) => r.status === 'ok' && typeof r.first_product_card_ms === 'number');
  const failed = rows.filter((r) => r.status !== 'ok');

  const bySession = {};
  for (const r of rows) {
    const s = r.session || 'unknown';
    bySession[s] = (bySession[s] || 0) + 1;
  }

  const times = valid.map((r) => r.first_product_card_ms).sort((a, b) => a - b);

  const sortedByTs = [...rows]
    .filter((r) => r.started_at)
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  let minSpacingSec = null;
  let shortSpacingViolations = 0;
  let idleGapsOver15m = 0;
  for (let i = 1; i < sortedByTs.length; i++) {
    const dtSec = (Date.parse(sortedByTs[i].started_at) - Date.parse(sortedByTs[i - 1].started_at)) / 1000;
    if (minSpacingSec === null || dtSec < minSpacingSec) minSpacingSec = dtSec;
    if (dtSec < 65) shortSpacingViolations++;
    if (dtSec >= 900) idleGapsOver15m++;
  }

  const p75Nearest = quantileNearestRank(times, 0.75);
  const p75Linear = quantileLinear(times, 0.75);
  let verdict = `INCOMPLETE (${valid.length}/20 valid runs)`;
  if (valid.length >= 20 && p75Nearest !== null) {
    verdict = p75Nearest <= 3500
      ? `PASS (p75=${p75Nearest.toFixed(1)} ms <= 3500 ms) -> catalogue.json stays in v4.3`
      : `FAIL (p75=${p75Nearest.toFixed(1)} ms > 3500 ms) -> catalogue.json enters v4.2 (W1.1 CONTRACT.md + W3 T85)`;
  }

  const summary = {
    file: outPath,
    total_rows: rows.length,
    valid_runs: valid.length,
    failed_runs: failed.length,
    sessions: bySession,
    metric_sources: [...new Set(valid.map((r) => r.metric_source))],
    spacing: {
      min_consecutive_spacing_sec: minSpacingSec !== null ? Number(minSpacingSec.toFixed(1)) : null,
      runs_under_65s: shortSpacingViolations,
      idle_gaps_gte_15min: idleGapsOver15m
    },
    latency_ms: {
      min: times.length ? Number(times[0].toFixed(1)) : null,
      p50: times.length ? Number(quantileNearestRank(times, 0.5).toFixed(1)) : null,
      p75_nearest_rank: p75Nearest !== null ? Number(p75Nearest.toFixed(1)) : null,
      p75_linear: p75Linear !== null ? Number(p75Linear.toFixed(1)) : null,
      p95: times.length ? Number(quantileNearestRank(times, 0.95).toFixed(1)) : null,
      max: times.length ? Number(times[times.length - 1].toFixed(1)) : null
    },
    verdict
  };

  console.log(JSON.stringify(summary, null, 2));
}

async function sleep(ms) {
  if (ms > 0) await new Promise((r) => setTimeout(r, ms));
}

async function runSingleColdLoad(browser, opts, runIndex) {
  const context = await browser.newContext({
    viewport: { width: 380, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);

  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  // Lighthouse Slow 4G profile: 150ms RTT, ~1.6 Mbps down, ~750 Kbps up
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: Math.floor((1.6 * 1024 * 1024) / 8),
    uploadThroughput: Math.floor((750 * 1024) / 8),
    connectionType: 'cellular4g'
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.cpuRate });

  await page.addInitScript(({ selector, markName }) => {
    window.__T84_INFO = {
      nativeMarkMs: null,
      domMarkMs: null,
      paintMarkMs: null,
      metricSource: null
    };
    let resolveDone;
    window.__T84_DONE = new Promise((res) => { resolveDone = res; });

    function finish(source, ms) {
      if (!window.__T84_INFO.metricSource) {
        window.__T84_INFO.metricSource = source;
      }
      if (resolveDone) {
        const r = resolveDone;
        resolveDone = null;
        r({ source, ms });
      }
    }

    try {
      const po = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name === markName && window.__T84_INFO.nativeMarkMs === null) {
            window.__T84_INFO.nativeMarkMs = entry.startTime;
            finish('native_performance_mark', entry.startTime);
          }
        }
      });
      po.observe({ type: 'mark', buffered: true });
    } catch (_) { /* ignore */ }

    function checkDom() {
      if (window.__T84_INFO.domMarkMs !== null) return true;
      const el = document.querySelector(selector);
      if (!el) return false;
      const domMs = performance.now();
      window.__T84_INFO.domMarkMs = domMs;
      performance.mark('t84_first_product_card_dom');
      requestAnimationFrame(() => {
        const paintMs = performance.now();
        window.__T84_INFO.paintMarkMs = paintMs;
        performance.mark('t84_first_product_card_paint');
        if (window.__T84_INFO.nativeMarkMs === null) {
          finish('observer_dom_first_product_card', paintMs);
        }
      });
      return true;
    }

    const mo = new MutationObserver(() => {
      if (checkDom()) mo.disconnect();
    });
    if (document.documentElement) {
      mo.observe(document.documentElement, { childList: true, subtree: true });
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        if (!checkDom()) mo.observe(document.documentElement, { childList: true, subtree: true });
      }, { once: true });
    }
  }, { selector: opts.selector, markName: opts.mark });

  const startedAt = new Date().toISOString();
  let row;
  try {
    await page.goto(opts.url, { waitUntil: 'domcontentloaded', timeout: opts.timeoutMs });
    await Promise.race([
      page.evaluate(() => window.__T84_DONE),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout waiting for ${opts.selector} (${opts.timeoutMs}ms)`)), opts.timeoutMs))
    ]);

    const metrics = await page.evaluate((sel) => {
      const nav = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource')
        .filter((r) => r.name.includes('op=catalogue'))
        .map((r) => ({ name: r.name.slice(0, 120), duration: Number(r.duration.toFixed(1)) }));
      return {
        info: window.__T84_INFO,
        cardCount: document.querySelectorAll(sel).length,
        dclMs: nav ? Number(nav.domContentLoadedEventEnd.toFixed(1)) : null,
        loadMs: nav && nav.loadEventEnd > 0 ? Number(nav.loadEventEnd.toFixed(1)) : null,
        catalogueFetch: resources[0] || null
      };
    }, opts.selector);

    const measuredMs = metrics.info.nativeMarkMs !== null
      ? metrics.info.nativeMarkMs
      : metrics.info.paintMarkMs;

    row = {
      started_at: startedAt,
      session: opts.session,
      run_index: runIndex,
      url: opts.url,
      status: 'ok',
      metric_source: metrics.info.metricSource,
      first_product_card_ms: Number(measuredMs.toFixed(1)),
      first_product_card_dom_ms: metrics.info.domMarkMs !== null ? Number(metrics.info.domMarkMs.toFixed(1)) : null,
      dcl_ms: metrics.dclMs,
      load_ms: metrics.loadMs,
      catalogue_fetch_ms: metrics.catalogueFetch ? metrics.catalogueFetch.duration : null,
      card_count: metrics.cardCount,
      profile: { viewport: '380x844', network: 'Slow4G_1.6Mbps_150ms', cpu_rate: opts.cpuRate }
    };
  } catch (err) {
    row = {
      started_at: startedAt,
      session: opts.session,
      run_index: runIndex,
      url: opts.url,
      status: String(err && err.message || err).includes('Timeout') ? 'timeout' : 'error',
      error: err && err.message ? err.message : String(err)
    };
  } finally {
    await context.close();
  }
  return row;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  if (opts.report) {
    await printReport(opts.out);
    return;
  }
  if (!opts.url) {
    printHelp();
    throw new Error('Missing --url (or W0_T84_URL)');
  }
  if (opts.spacingSec < 65 && !opts.allowShortSpacing) {
    throw new Error(`--spacing-sec must be >= 65s (Catalogue.js 60s CacheService TTL, §7.2 D38). Got ${opts.spacingSec}s.`);
  }

  const { pw, source } = loadPlaywright();
  console.log(`[T84] Using Chromium from ${source}; target=${opts.url}; session=${opts.session}; runs=${opts.runs}; spacing=${opts.spacingSec}s`);

  await fs.mkdir(path.dirname(opts.out), { recursive: true });
  const existing = await readJsonl(opts.out);
  let lastRunMs = existing.length > 0 && existing[existing.length - 1].started_at
    ? Date.parse(existing[existing.length - 1].started_at)
    : 0;

  const browser = await pw.chromium.launch({ headless: true });
  try {
    for (let i = 1; i <= opts.runs; i++) {
      if (lastRunMs > 0) {
        const waitMs = Math.max(0, lastRunMs + opts.spacingSec * 1000 - Date.now());
        if (waitMs > 0) {
          console.log(`[T84] Waiting ${(waitMs / 1000).toFixed(1)}s before run ${i}/${opts.runs} to clear 60s CacheService TTL...`);
          await sleep(waitMs);
        }
      }
      lastRunMs = Date.now();
      const row = await runSingleColdLoad(browser, opts, existing.length + i);
      await fs.appendFile(opts.out, JSON.stringify(row) + '\n', 'utf8');
      console.log(`[T84] run ${i}/${opts.runs}: status=${row.status} first_card=${row.first_product_card_ms ?? 'N/A'}ms source=${row.metric_source ?? 'N/A'}`);
    }
  } finally {
    await browser.close();
  }

  await printReport(opts.out);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
