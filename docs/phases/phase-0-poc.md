# Phase 0 Implementation Ticket: Transport & Communication Proof-of-Concept

**Status:** Ready for Review  
**Target Agent:** Codex CLI  
**Prerequisites:** Test Cloudflare Pages project, Test Google Sheet & Drive, Test Apps Script Deployment.  
**Authoritative References:** `handoff-v4.md` Sections 0, 4, 5.5, 5.6, 5.9, 5.11, 8, 9 (Phase 0), 10 (T06, T16, T64).

---

## 1. Goal & Scope
Validate the fundamental communication pipeline between a static **Cloudflare Pages** site and a **Google Apps Script (GAS) Web App** on a **signed-out real mobile phone** before any production backend or frontend UI is built.

### In Scope
1. **Catalogue Read:** Fetch allowlisted catalogue JSON from Apps Script and render basic product list.
2. **Drive Image Hotlink Verification:** Verify whether an image hosted in a public Google Drive folder loads reliably in a mobile browser `<img>` tag without CORS, redirect loops, or broken icons.
3. **Deterministic Lost Response & Idempotent Recovery:** Inject a test-only crash after order commit on the server; client detects network failure / unknown response and retries with the same `request_id`, recovering the committed order.
4. **Receipt Upload:** Upload a dummy image from a phone to Apps Script via base64 POST, save to a private test Drive folder, log in `UploadLog`, and return a clean JSON confirmation.
5. **Response Envelope Protocol:** Confirm that client correctly interprets:
   - Business error (HTTP 200 with `{ ok: false, error: { code, message } }`)
   - `BUSY` lock contention error
   - Non-JSON Google platform error / HTML 500 (safely caught as "unknown outcome → retryable")
   - Network drop / offline failure
6. **URL Fragment Security:** Verify order recovery links using URL fragments (`#o=<order_id>&t=<token>`) keep tokens strictly in client-side memory and POST bodies, with zero query-string leakage and `Referrer-Policy: no-referrer` enforced.

### Out of Scope (Strict Boundaries)
- **NO Frontend Styling:** Do not implement design systems, CSS frameworks, or custom visual components. Use plain, unstyled HTML with readable buttons. (Production frontend is handled separately by Claude 2).
- **NO Real Customer / Financial Data:** Use dummy test SKUs, fake names, and sandbox Drive folders.
- **NO Production Google Accounts:** Use a disposable test Google account for Phase 0 deployment.

---

## 2. Directory & Component Structure
```
d:/Projects/CSV Page/
├── apps-script/
│   ├── appsscript.json          # Apps Script manifest (no special oauth scopes needed)
│   ├── Code.js                  # doGet/doPost routing, envelope wrapper, action handlers
│   └── TestHooks.js             # Crash injection and mock catalogue data
├── poc-web/
│   ├── index.html               # Unstyled single-page mobile test suite
│   ├── test-runner.js           # Client-side test actions and network retry logic
│   └── _headers                 # Cloudflare Pages security headers
└── docs/evidence/
    └── phase-0-evidence.md      # Test run log, SHAs, deployment IDs, and video link
```

---

## 3. Detailed Implementation Tasks for Codex

### Task 0.1: Apps Script Backend (`apps-script/`)
1. **Transport & Envelope Contract:**
   - Every response must return `ContentService.createTextOutput(JSON.stringify(envelope)).setMimeType(ContentService.MimeType.JSON)`.
   - Never let an unhandled exception bubble to Google's default HTML error page, EXCEPT when deliberately requested via `_test_hook="throw_unhandled"`.
   - Envelope format:
     - Success: `{ "ok": true, "data": <payload> }`
     - Error: `{ "ok": false, "error": { "code": "<STRING_CODE>", "message": "<Readable message>", "detail": {} } }`
2. **Action Handlers:**
   - `get_catalogue`: Return mock public items (`sku_id`, `name_zh`, `name_en`, `price_rm`, `image_url`, `available`). Verify allowlist exclusion of internal test columns.
   - `create_order`: Accept `{ request_id, lines, quoted_total_sen, name, whatsapp, email, _test_hook }`.
     - Check if `request_id` already exists in test Sheet `Orders` tab.
     - If exists: Return existing order data and token (idempotent recovery).
     - If new: Append to `OrderLines` and `Orders` header.
     - **Test Hook Handling (`_test_hook`):**
       - If `_test_hook == "crash_after_commit"`: Commit order to Sheet, then immediately throw an unhandled script exception or return broken JSON (simulating timeout/Google 500 crash).
       - If `_test_hook == "simulate_busy"`: Return `{ ok: false, error: { code: "BUSY", message: "Lock timeout simulated" } }`.
       - If `_test_hook == "business_error"`: Return `{ ok: false, error: { code: "PRICE_CHANGED", message: "Price updated" } }`.
   - `upload_receipt`: Accept `{ order_id, token, filename, mime_type, base64_data }`.
     - Decode base64 and create a blob in the designated private test Drive folder.
     - Append row to `UploadLog` tab (`upload_id`, `order_id`, `file_id`, `created_at`, `status="received"`).
     - Return `{ ok: true, data: { upload_id: "...", file_id: "...", status: "received" } }`.

### Task 0.2: Cloudflare Pages Unstyled Test Harness (`poc-web/`)
1. **Pages Config (`poc-web/_headers`):**
   ```
   /*
     Referrer-Policy: no-referrer
     X-Content-Type-Options: nosniff
     Cache-Control: no-store
   ```
2. **Client Test Runner (`poc-web/test-runner.js` & `index.html`):**
   - Provide clear, tap-friendly buttons designed for a 380px mobile screen:
     - **Button 1: [Run Catalogue & Image Test]**
       - Calls `get_catalogue`. Displays list of SKUs.
       - Renders an `<img>` tag with the Drive photo URL. Displays a pass/fail indicator based on `img.onload` vs `img.onerror`.
     - **Button 2: [Run Deterministic Lost-Response & Retry Test]**
       - Generates UUID `request_id`.
       - Sends `create_order` with `_test_hook: "crash_after_commit"`.
       - Catches network failure / 500 / non-JSON response. Displays "Caught expected network failure after commit".
       - Waits 2 seconds, then sends retry with the EXACT same `request_id`.
       - Asserts that response returns `{ ok: true, data: { order_id: "...", ... } }` matching the committed record.
     - **Button 3: [Run Dummy Receipt Upload Test]**
       - Creates a small 100x100 canvas dummy receipt image (or file picker).
       - Sends base64 POST to `upload_receipt`.
       - Displays received `upload_id` and confirmation.
     - **Button 4: [Run Envelope Suite (Business Error, BUSY, Offline)]**
       - Tests `PRICE_CHANGED` response handling.
       - Tests `BUSY` lock contention handling.
       - Tests invalid URL / offline network handling.
     - **Button 5: [Test Fragment Security]**
       - Updates `window.location.hash = "#o=ORD-TEST-001&t=SECRET_TOKEN_123"`.
       - Verifies that token is read from `location.hash` and sent in POST body, and confirms `document.referrer` contains no token.
   - All test outputs must be printed directly onto the screen in an easy-to-read `<pre id="test-log">` log area.

### Task 0.3: Gate Evidence Logging (`docs/evidence/phase-0-evidence.md`)
Record the execution artifact with:
- Cloudflare Pages commit SHA & Live URL (`https://<project>.pages.dev`)
- Apps Script commit SHA, Project ID, Version, Deployment ID, Web App URL (`/exec`)
- Test Google Sheet ID and Test Google Drive folder IDs
- Full raw console output of the test run
- Embedded link or path to the phone video recording

---

## 4. Objective Pass/Fail Conditions

| Condition ID | Description | Pass Criteria | Fail Criteria |
|---|---|---|---|
| **P0-1: Catalogue Read** | Public catalogue retrieval from signed-out client | Returns HTTP 200, `{ ok: true, data: [...] }`. Allowlisted fields only. | CORS error, Google login redirect, missing envelope. |
| **P0-2: Drive Image Hotlink** | Mobile browser loads Drive image in `<img>` | `img.onload` triggers; image visibly renders on real phone. | Broken image icon, `img.onerror`, rate-limit 403. *(Triggers Claude fallback decision).* |
| **P0-3: Deterministic Retry** | Recovery of committed order after crash | Crash drops response; retry returns `{ ok: true }` with original `order_id`; Sheet has exactly 1 order row. | Duplicate order created, retry fails, or crash leaves uncommitted orphan without recovery. |
| **P0-4: Receipt Upload** | Base64 file upload from signed-out phone | File exists in private Drive folder; row in `UploadLog`; client receives `{ ok: true }`. | Upload fails, CORS error, file corrupted, Google auth requested. |
| **P0-5: Envelope Resilience** | Handling of business errors, `BUSY`, and HTML errors | Client cleanly distinguishes business errors, `BUSY`, and catches HTML crashes as retryable unknown outcomes. | Client unhandled exception, white screen, JSON parse failure without recovery. |
| **P0-6: URL Fragment & Referrer** | Fragment credential preservation | Fragment is retained across refresh; omitted from outgoing headers and query strings. | Token appears in query params, server access logs, or `Referer`. |

---

## 5. Escalation & Stop Rules
If any of the following occur during Phase 0, **Codex must immediately STOP and report**:
1. Google Apps Script returns a CORS error or redirects to `accounts.google.com` on the signed-out phone.
2. Google Drive public hotlinking is blocked or throttled by Google.
3. Cloudflare Pages headers fail to suppress the `Referer` or block Apps Script requests due to misconfigured CSP.
