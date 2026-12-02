# P0-3 onward — targeted parallel continuation

**Date:** 28 October 2026, Asia/Kuala_Lumpur. Local run completed approximately 00:49 +08:00; repeated after the harness change at approximately 00:51 +08:00. Non-writing live HTTP probes completed 00:52:42–00:52:47 +08:00.  
**Result:** 19 local checks PASS, including the repeat. Live HTTP catalogue, PRICE_CHANGED and BUSY envelopes observed; deliberate platform hook returned HTML. P0-3, P0-4, P0-5 and P0-6 live/phone acceptance remains PENDING EVIDENCE. No later phase started.  
**Authority:** `handoff-v4.md`, Sections 0, 4, 5.1, 5.2, 5.5, 5.6, 5.9, 5.11 and 9; `docs/phases/phase-0-poc.md`, Tasks 0.1–0.3 and Section 5.  
**Scope:** User explicitly requested P0-3 onward continue in parallel with the time-boxed P0-2 investigation.

## Reproduction and source identity

Run from the repository root:

```text
node docs/evidence/p0-3-onward-local-check.cjs
```

Node v24.20.0. Repository HEAD at execution: `1e36ccbe4536abdd19aa79bcbe93f0e763e5a471`. The tested source files were untracked in the working tree; this HEAD does not identify a deployed or committed copy of those files.

| Tested file | SHA-256 at execution |
|---|---|
| apps-script/Code.js | CAAD95668BC5498C8A10B0E5DA1B37B2AA92A8B8E772B7E8D894BDDAA1684F46 |
| apps-script/TestHooks.js | 2CD28D7FA2E1C0E8DD4F7EA641BF636D752FC2987F87B4227F590CFEA60ED821 |
| poc-web/test-runner.js, first run | 64DC45DCEEB756D49E86086ED3D4F4C73A5C697716263F56D9B6C5C5587179B3 |
| poc-web/test-runner.js, repeat after image-failure isolation change | 48B0FC3010FED5028FDA89E96F536BF88A2EEA6B4E1881B8F1B69C54EAF07D08 |

The script evaluates the actual Apps Script sources in a local JavaScript VM with disposable Sheets, Drive, lock, properties and crypto adapters. It exports selected actual client functions in memory without changing the harness source. Network responses are simulated; no network calls occur. Fixture identifiers and credentials exist only in memory and are excluded from the output.

## Complete sanitized local execution log

```text
PASS P0-3 local: deliberate non-JSON occurs after header/lines, flush, unlock
PASS P0-3 local: identical retry recovers same order/token with zero writes
PASS P0-3 local: conflicting replay rejects with zero writes
PASS P0-4 local: invalid/missing upload credentials create no rows or files
PASS P0-4 local: prepared log, unlocked Drive write, completed association and exact bytes
PASS P0-5 local: business/BUSY hooks return error envelopes and zero writes
PASS P0-5 local: deliberate platform hook bypasses ordinary envelope
PASS P0-5 local: hooks cannot enable themselves when server flag is disabled
PASS P0-6 local: authenticated read; missing/tampered token disclose no order
PASS P0-5/P0-6 local client: HTTP-200 success and body-only credentials
PASS P0-5 local client: business/BUSY envelopes remain distinguishable
PASS P0-5 local client: non-JSON retains recovery state
PASS P0-5 local client: platform HTML retains recovery state
PASS P0-5 local client: HTTP 503 retains recovery state
PASS P0-5 local client: network rejection retains recovery state
PASS P0-5 local client: timeout rejection retains recovery state
PASS P0-5 local client: authentication redirect retains recovery state
PASS P0-5 local client: malformed envelope retains recovery state
PASS P0-6 local client: fragment reconstructs identical fixture with storage disabled
RESULT 19 local checks passed. No live, browser, phone, Google sharing, or phase gate pass claimed.
```

## Non-writing live HTTP probes

The user supplied this disposable test endpoint during the investigation:

```text
https://script.google.com/macros/s/AKfycbzaKq7jvXkKwk60a0nH9G9amTQTnHPaoXlMrbMVGC4w9-3KPqfXEEc9XsgAcRhJumQMHQ/exec
```

Reproduce with `docs/evidence/p0-read-only-http-probes.ps1 -Endpoint <the endpoint above>`. The script uses anonymous curl POSTs with `Content-Type: text/plain;charset=UTF-8` and the real Pages Origin header. It sends `action=get_catalogue` for all four cases; the locally inspected route has no Sheet or Drive mutations. It saves no cookies and sends no authentication. No create-order or upload request was issued. Raw bodies, Google redirect query keys and secrets are neither printed nor saved.

| Timestamp +08:00 | Request case | Final host/path (redirect query omitted) | Redirects | HTTP | Content-Type | Sanitized observation |
|---|---|---|---:|---:|---|---|
| 00:52:42 | catalogue | script.googleusercontent.com/macros/echo | 1 | 200 | application/json; charset=utf-8 | Success envelope; 2 items; exact expected item allowlist; integer-sen prices. |
| 00:52:44 | business_error | script.googleusercontent.com/macros/echo | 1 | 200 | application/json; charset=utf-8 | Error envelope; PRICE_CHANGED; string message and detail object present. |
| 00:52:46 | simulate_busy | script.googleusercontent.com/macros/echo | 1 | 200 | application/json; charset=utf-8 | Error envelope; BUSY; string message and detail object present. |
| 00:52:47 | throw_unhandled | script.google.com/macros/s/[deployment]/exec | 0 | 200 | text/html; charset=utf-8 | HTML; unknown outcome. Raw platform page deliberately omitted. |

All four completed with curl exit 0. The initial sandbox-restricted attempt at 00:52:23 +08:00 failed to connect to script.google.com with curl exit 7 and HTTP status 0; this was an execution-environment connectivity limitation. The same probes succeeded with reviewed network access. No deployment failure is inferred from the blocked attempt.

These observations establish anonymous HTTP accessibility and observed response types. Curl does not enforce browser CORS/CSP and is not a signed-out browser or phone run. The server-side deliberate exception still needs sanitized Apps Script execution correlation. Zero writes are established for the inspected source route, not independently observed in the deployed Sheet. No deployed source commit/version match was available.

## Exact live evidence still required

The existing evidence file identifies `https://csv-test-page.pages.dev/`; the newly supplied `/exec` URL and deployment ID are recorded above. Script ID, version, source commit, Sheet ID, public-image folder ID, private-receipt folder ID and disposable account execution identity remain unresolved. No endpoint or live Google resources were guessed. The manifest declares `USER_DEPLOYING` and `ANYONE_ANONYMOUS`; a manifest declaration does not prove an actual deployment setting or authorization.

| Scenario | Remaining execution and evidence |
|---|---|
| P0-3 | From the real Pages origin on a confirmed signed-out real phone, inject the fresh-commit fault. Independently inspect the test Sheet **before retry**, then retry and compare the same order with exactly one header/two fixture lines. Record before/after counts and zero writes after the conflicting replay. Repeat for P0-5C and P0-6 storage-disabled refresh. |
| P0-4 | From that phone, record baseline private-folder/UploadLog counts, attempt invalid/missing-token uploads and confirm zero additions. Upload the dummy PNG with valid credentials; inspect the actual completed UploadLog association, private Drive sharing, and file integrity. |
| P0-5A/B | Observe readable HTTP-200 business and simulated BUSY envelopes from the deployment; inspect actual Sheet counts for zero writes, including BUSY retry. |
| P0-5C/D | Observe the deployed malformed response and same-order recovery. Correlate the explicit platform exception with sanitized server execution evidence; record browser handling without unhandled exceptions. A simulated HTML response here is not Google platform evidence. |
| P0-5E | Physically disable phone connectivity, observe the handled unknown outcome, reconnect, recover the same committed order and verify no duplicates. A mocked network rejection is not real offline evidence. |
| P0-6 | Open the actual committed-order fragment link and repeat after a real refresh. Verify rejected missing/tampered credentials. Complete checkout refresh recovery with storage disabled. Inspect outgoing API/image/redirect request URLs and Referer headers, actual Pages security headers, and credential-free sanitized logs. |
| Gate metadata | Capture deployed Pages commit/URL, Apps Script source commit/Script ID/version/deployment ID, test Sheet/Drive IDs, complete sanitized execution log, signed-out phone identity and recording, and independent review. |

## Limits

Updated live state evidence after the user supplied the exact test Sheet and receipt folder: see [P0-3/P0-4 live continuation](p0-live-state-continuation.md). P0-3 recovered the independently observed committed order with unchanged row counts after retry and conflict. P0-4 rejected invalid/missing credentials; UploadLog stayed empty, with refreshed private-folder confirmation pending before authorized upload. These observations supersede the earlier missing-Sheet blocker but do not supply the signed-out phone gate or private-file integrity evidence.

Later continuation: the user deployed the updated harness at `https://csv-test-page-1.pages.dev/`. A browser run from that actual Pages origin read the catalogue successfully, then retained enabled Buttons 2–5 after the configured image failed. Browser log timestamp: 28 October 2026 08:53:22 +08:00. See `p0-new-origin-catalogue-log.txt` and `p0-new-origin-catalogue.png`. This is app-browser evidence with unverified Google session state, not signed-out phone evidence. Metadata-only Drive searches did not identify the disposable test Sheet; its link and the private receipt-folder link were requested. No live order/upload mutation was issued.

This run does not prove signed-out phone CORS/redirect behavior, browser enforcement of CSP/referrer policy, genuine lock contention, concurrency, durable Google storage semantics, actual private sharing, live upload integrity, physical network failure, complete DOM interactions, or a real refresh. The local timeout check exercises classification of an AbortError, not a 15-second wall-clock timeout. Fragment reconstruction tests the actual fixture and storage helpers with fresh VM state; full initialize/refresh interaction remains a browser requirement. No architecture, business rules, data model, backend implementation or production frontend was changed.

The existing Phase 0 fixture limitations remain those recorded in the ticket and backend source. This evidence does not constitute Phase 1 acceptance or resolve P0-2.
