/**
 * k6 Load Test — CSV Music Club Store Catalogue Reads (TEST Deployment Only)
 *
 * Usage:
 *   k6 run -e TARGET_URL="https://script.google.com/macros/s/<TEST_DEPLOYMENT_ID>/exec" scripts/k6-catalogue-load.js
 *
 * Optional env vars:
 *   VUS       Initial/target virtual users (default: 5)
 *   DURATION  Stage duration (default: 60s)
 *
 * Safety:
 *   - Catalogue reads ONLY (GET ?op=catalogue). Zero POST / write requests.
 *   - Refuses to run against production (csv-store.pages.dev or the production
 *     Apps Script deployment ID from web/index.html).
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

// --- Production Identifiers (Hard Refusal) ---
const PROD_STOREFRONT_HOST = 'csv-store.pages.dev';
const PROD_DEPLOYMENT_ID = 'AKfycbyXK7QNRRwSkW9nYd5INHz33rlXucAd2au7NlrELXMOjKZogdsz3Z7EW5o-7GZYleU39w';
const EXEC_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]+)\/exec(?:\?op=catalogue)?$/i;

function validateTestTargetUrl(rawUrl) {
  if (!rawUrl || !String(rawUrl).trim()) {
    throw new Error(
      'TARGET_URL is required.\n' +
      'Usage: k6 run -e TARGET_URL="https://script.google.com/macros/s/<TEST_DEPLOYMENT_ID>/exec" scripts/k6-catalogue-load.js'
    );
  }

  const trimmed = String(rawUrl).trim();
  const lower = trimmed.toLowerCase();

  // Hard refusal for production storefront hostname or production Apps Script deployment ID
  if (lower.includes(PROD_STOREFRONT_HOST)) {
    throw new Error(`REFUSED: TARGET_URL points to production host (${PROD_STOREFRONT_HOST}). Supply a TEST deployment URL.`);
  }
  if (trimmed.includes(PROD_DEPLOYMENT_ID) || lower.includes(PROD_DEPLOYMENT_ID.toLowerCase())) {
    throw new Error('REFUSED: TARGET_URL matches the production Apps Script deployment ID. Supply a TEST deployment URL.');
  }

  const match = trimmed.match(EXEC_URL_RE);
  if (!match) {
    throw new Error(
      'REFUSED: TARGET_URL must be an HTTPS Google Apps Script Web App /exec URL:\n' +
      '  https://script.google.com/macros/s/<TEST_DEPLOYMENT_ID>/exec'
    );
  }

  const deploymentId = match[1];
  if (deploymentId === PROD_DEPLOYMENT_ID) {
    throw new Error('REFUSED: TARGET_URL resolves to the production Apps Script deployment ID.');
  }

  const baseExecUrl = `https://script.google.com/macros/s/${deploymentId}/exec`;
  return `${baseExecUrl}?op=catalogue`;
}

// Validate in init context so k6 aborts before any VU starts
const CATALOGUE_URL = validateTestTargetUrl(__ENV.TARGET_URL);
const TARGET_VUS = Math.max(1, Number(__ENV.VUS || 5));
const STAGE_DURATION = __ENV.DURATION || '60s';

const catalogueOkRate = new Rate('catalogue_ok_rate');
const catalogueDurationMs = new Trend('catalogue_duration_ms', true);

export const options = {
  scenarios: {
    catalogue_reads: {
      executor: 'ramping-vus',
      startVUs: 5,
      stages: [
        { duration: STAGE_DURATION, target: TARGET_VUS },
        // Optional step-up stages for later capacity testing (uncomment to use):
        // { duration: '60s', target: 10 },
        // { duration: '60s', target: 20 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    catalogue_ok_rate: ['rate>0.99'],
    http_req_duration: ['p(95)<5000'],
  },
};

export default function () {
  // Read-only GET ?op=catalogue (CONTRACT.md §2.1, READ_MS = 20000).
  // Allows redirects for Apps Script 302 -> script.googleusercontent.com.
  const res = http.get(CATALOGUE_URL, {
    redirects: 5,
    timeout: '20s',
    tags: { op: 'catalogue' },
  });

  catalogueDurationMs.add(res.timings.duration);

  let parsed = null;
  try {
    parsed = res.json();
  } catch (_) {
    parsed = null;
  }

  const ok = check(res, {
    'HTTP status is 200': (r) => r.status === 200,
    'Response is valid JSON': () => parsed !== null && typeof parsed === 'object',
    'Envelope ok is true': () => Boolean(parsed && parsed.ok === true && parsed.data),
    'Catalogue has skus array': () => Boolean(parsed && parsed.data && Array.isArray(parsed.data.skus)),
    'Catalogue has collections array': () => Boolean(parsed && parsed.data && Array.isArray(parsed.data.collections)),
    'Catalogue has shop state': () => Boolean(parsed && parsed.data && parsed.data.shop && parsed.data.shop.state),
    'Catalogue has policy_version': () => Boolean(parsed && parsed.data && parsed.data.policy_version),
    'Allowlist check (no internal stock fields leaked)': () => {
      if (!parsed || !parsed.data || !Array.isArray(parsed.data.skus)) return false;
      const forbidden = ['physical', 'reserved', 'allocated', 'shortage'];
      return parsed.data.skus.every((sku) =>
        forbidden.every((field) => !Object.prototype.hasOwnProperty.call(sku, field))
      );
    },
  });

  catalogueOkRate.add(ok);

  // Realistic reader pacing (1-2s between catalogue loads)
  sleep(1 + Math.random());
}
