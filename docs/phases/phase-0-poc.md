# Phase 0 Implementation Ticket: Transport & Communication Proof-of-Concept

**Status:** Ready for Review  
**Target Agent:** Codex CLI  
**Prerequisites:** Test Cloudflare Pages project, Test Google Sheet & Drive, Test Apps Script Deployment.  
**Authoritative References:** `handoff-v4.md` Sections 0, 4, 5.1, 5.2, 5.5, 5.6, 5.9, 5.11, 8, 9 (Phase 0), 10 (T06, T16, T64).

---

## 1. Goal & Scope

Validate the fundamental communication pipeline between a static **Cloudflare Pages** site and a **Google Apps Script (GAS) Web App** on a **signed-out real mobile phone** before any production backend or frontend UI is built.

### Scope Statement & Boundaries
> Phase 0 proves transport and the six scenarios in Section 9, Phase 0, using disposable test fixtures. Its abbreviated handlers and payloads are not the production API contract. List fixture limitations and deferred guarantees in the evidence document. References to T06, T16, and T64 identify related coverage; Phase 0 results do not constitute full Phase 1 acceptance.
>
> Follow the applicable Section 5 rules wherever the fixture implements that behavior. If a fixture requires an exception to those rules or a different data model, stop and escalate under Section 0 before implementing it. Full domain recovery and concurrency remain assigned to Phase 1; full receipt integrations remain assigned to Phase 2 under Section 9.

### In Scope
1. **Catalogue Read:** Fetch allowlisted catalogue JSON from Apps Script and render basic product list. Verify integer-sen values in fixtures.
2. **Drive Image Hotlink Verification:** Verify whether an image hosted in a public Google Drive folder loads reliably in a mobile browser `<img>` tag without CORS, redirect loops, or broken icons.
3. **Deterministic Lost Response & Idempotent Recovery:** Inject a server test fault after order commit; verify the committed record in the Sheet before retry; client reports unknown outcome and retries with the same `request_id`, recovering the identical committed order.
4. **Receipt Upload Sequence:** Upload a dummy file from a phone using the Section 5.9 ordering (under lock validate credential and effective state, write `prepared` UploadLog → write private Drive file outside lock → reacquire lock, unconditionally revalidate effective state with fresh `now`, complete upload record).
5. **Response Envelope Protocol:** Confirm that client correctly interprets and reports separately:
   - Business error (HTTP 200 with `{ ok: false, error: { code, message, detail } }`)
   - Simulated `BUSY` error (**client envelope handling only**; not proof of lock-contention correctness)
   - Deliberate malformed response (non-JSON) caught as unknown outcome while preserving checkout retry credentials
   - Platform error producing HTML or a network/CORS-visible failure, handled without an unhandled client exception. No particular HTTP status is required.
   - Real offline/network failure (airplane mode / connection drop toggled during test)
6. **URL Fragment & Referrer Security:** Verify working recovery journey using `#o=<order_id>&t=<token>`: token read from fragment, sent via POST body only, verified via HMAC, suppressed from query strings and `Referer`, with `Referrer-Policy: no-referrer` enforced.

### Out of Scope (Strict Boundaries)
- **NO Frontend Styling:** Do not implement design systems, CSS frameworks, or custom visual components. Use plain, unstyled HTML with readable buttons. (Production frontend is handled separately by Claude 2).
- **NO Real Customer / Financial Data:** Use dummy test SKUs, fake names, and sandbox Drive folders.
- **NO Production Google Accounts:** Use a disposable test Google account for Phase 0 deployment.
- **Deferred Domain Logic:** Full slot capacity/booking, real-time stock availability check, integrity freeze check, consent policy version, slot snapshot, full catalogue version quote check, and post-lock async email queueing remain outside this proof. However, normalization of contact fields required for server-side fingerprint computation (email trim/lowercase, mobile phone normalized to `+601x...`) is implemented and NOT deferred. Lookup by `request_id` alone is not full Section 5.5 compliance.

---

## 2. Browser Transport & Deployment Prerequisites

### Deployment & Authorization
> The test deployment owner must authorize the Sheets and Drive access used by the script. Apps Script may infer OAuth scopes automatically; inferred scopes do not eliminate authorization. Record the execution identity and anonymous-access deployment settings. Use the deployed `/exec` URL for signed-out tests.

### Transport Contract
- POST a JSON-serialized body using `Content-Type: text/plain;charset=UTF-8` (to avoid CORS preflight).
- Parse the body as JSON in `doPost` (`JSON.parse(e.postData.contents)`).
- Client `fetch` options: `mode: 'cors'`, `credentials: 'omit'`, `redirect: 'follow'`.
- Do NOT add custom request headers that trigger preflight.
- Do NOT use `no-cors`: the client must be able to read and validate the response envelope.
- Keep order credentials in the POST body, as required by Section 4.
- Define a finite client timeout (e.g. 15s via `AbortController`). A timeout is treated as an unknown outcome; it does not prove server cancellation or failure to commit.
- *Note:* Google's normal ContentService redirect to `script.googleusercontent.com` is expected. An authentication redirect to `accounts.google.com` or a redirect chain preventing reading the result is an immediate failure.

### Security Headers & CSP (`poc-web/_headers`)
```
/*
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cache-Control: no-store
  Content-Security-Policy: default-src 'self'; script-src 'self'; connect-src 'self' https://script.google.com https://script.googleusercontent.com; img-src 'self' data: https://drive.google.com https://*.googleusercontent.com; style-src 'self' 'unsafe-inline';
```
*(Permit the exact required API and approved image hosts, including necessary redirect destinations. Scripts must remain in local files.)*

### Technical References
- [Google Web Apps Guide](https://developers.google.com/apps-script/guides/web)
- [Google Authorization Guide](https://developers.google.com/apps-script/guides/services/authorization)
- [Google ContentService Redirects](https://developers.google.com/apps-script/guides/content)
- [MDN CORS Overview](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)
- [MDN Document.referrer](https://developer.mozilla.org/en-US/docs/Web/API/Document/referrer)

---

## 3. Directory & Component Structure
```
d:/Projects/CSV Page/
├── apps-script/
│   ├── appsscript.json          # Manifest with explicit oauthScopes if needed
│   ├── Code.js                  # doGet/doPost routing, envelope wrapper, action handlers
│   └── TestHooks.js             # Gated crash injection and mock fixture data
├── poc-web/
│   ├── index.html               # Unstyled single-page mobile test suite
│   ├── test-runner.js           # Client-side test actions and network retry logic
│   └── _headers                 # Cloudflare Pages security headers & strict CSP
└── docs/evidence/
    └── phase-0-evidence.md      # Test run log, SHAs, deployment IDs, and video link
```

---

## 4. Detailed Implementation Tasks for Codex

### Task 0.1: Apps Script Backend (`apps-script/`)
1. **Transport & Envelope Contract:**
   - Every application response must return `ContentService.createTextOutput(JSON.stringify(envelope)).setMimeType(ContentService.MimeType.JSON)`.
   - Standard Envelope Format:
     - Success: `{ "ok": true, "data": <object> }` (Consistent object payload; e.g. catalogue returns `{ "ok": true, "data": { "items": [...] } }`).
     - Error: `{ "ok": false, "error": { "code": "<STRING_CODE>", "message": "<Readable message>", "detail": {} } }`.
2. **Server-Side Test Hooks Gate:**
   - Test hooks (`_test_hook`) must be strictly permitted **only when enabled in server configuration** (e.g. `ENABLE_TEST_HOOKS = true` in Script Properties). A request parameter alone must not enable hooks in an ordinary deployment.
   - Defined hooks:
     - `crash_after_commit`: Deliberate non-JSON response after a fresh commit, for deterministic recovery testing.
     - `throw_unhandled`: Deliberate platform exception that bypasses the normal envelope wrapper.
     - `simulate_busy`: Normal HTTP-200 error envelope with code `BUSY` and `detail: {}` (free of order writes).
     - `business_error`: Normal HTTP-200 error envelope with code `PRICE_CHANGED` and `detail: {}` (free of order writes).
3. **Action Handlers:**
   - `get_catalogue`: Return mock allowlisted items (`sku_id`, `name_zh`, `name_en`, `price_sen`, `image_url`, `available`). Monetary values must be integer sen under Section 6. RM display conversion is done client-side.
   - `create_order`: Accept `{ request_id, lines, quoted_total_sen, name, whatsapp, email, slot_id, _test_hook }`. (Fingerprint is computed on the server, not passed by client).
     - Acquire script lock (`LockService.getScriptLock()`) under Section 5.11.
     - Compute the canonical request fingerprint under Section 5.5: canonical hash of `{ aggregated lines, normalised contact, slot_id }` (quote fields excluded). Contact normalization (email trim/lowercase, phone normalized to `+601x...`) is strictly enforced for fingerprinting.
     - Idempotency check: Look up `request_id` in `Orders` tab.
       - If found: Compare computed fingerprint with stored fingerprint.
         - Match: Return existing order header, derived HMAC token, and instructions (bypassing any test faults).
         - Mismatch: Return `{ ok: false, error: { code: "REQUEST_CONFLICT", message: "Request ID already used with different cart/inputs", detail: {} } }` without writes.
     - If new:
       - Write `OrderLines` rows first (tagged with operation/order reference).
       - Write `Orders` header last (the commit point), following Sections 5.1 and 5.5 (storing `request_id`, computed fingerprint, total_sen, etc.).
       - Ensure committed writes are observable in the Sheet.
       - Release the script lock.
       - If `_test_hook == "crash_after_commit"`: Return deliberate non-JSON from the fresh-commit path. (Recovery of an existing order must bypass this fault and return the normal success envelope).
       - Else: Return `{ "ok": true, "data": { "order_id": "...", "token": "...", ... } }`.
   - `read_order`: Authenticated test-order read.
     - Accepts `{ order_id, token }` in POST body.
     - Recomputes HMAC-SHA256 token using `server_secret` and `token_version` under Section 5.6.
     - Compares in constant time; returns test order details if valid; returns `{ ok: false, error: { code: "UNAUTHORIZED", message: "Invalid credentials", detail: {} } }` if invalid.
   - `upload_receipt`:
     - 1. Under script lock (`LockService.getScriptLock()`), validate credentials and effective state, validate dummy file MIME type (JPEG/PNG/PDF) and size against Section 5.9 limits, then write `UploadLog` row as `status="prepared"`.
     - 2. Outside the script lock, write the file to the private test receipt folder.
     - 3. Reacquire the lock and **always revalidate effective state using a fresh `now`**, then complete the upload record (`status="completed"`) and apply the applicable Section 5.2 result. (Do not make revalidation conditional on a changed stored status; effective expiry can occur without a stored-status update).
     - Return `{ "ok": true, "data": { "upload_id": "...", "status": "received" } }`.

### Task 0.2: Cloudflare Pages Unstyled Test Harness (`poc-web/`)
Provide clear, tap-friendly buttons designed for a 380px mobile screen:

1. **Button 1: [Catalogue & Drive Image Test]**
   - Fetches catalogue. Asserts `{ "ok": true, "data": { "items": [...] } }`. Displays items with prices converted from `price_sen`.
   - Renders `<img>` with the Drive photo URL. Records `img.onload` vs `img.onerror`.
2. **Button 2: [Deterministic Lost-Response & Retry Recovery Test]**
   - Implements Section 5.5 storage behavior:
     - Generates UUID `request_id`.
     - Preserves `request_id` in memory, `localStorage` (guarded with `try/catch`), and URL fragment (`#r=<request_id>` via `history.replaceState`). Note: `#r=` holds only the `request_id`, not the payload.
     - In the disposable harness, uses a deterministic synthetic checkout fixture that reconstructs the identical cart, contact, slot, and quote inputs upon retry or after refresh when `localStorage` is unavailable.
     - Never logs credentials.
   - Sends `create_order` with `_test_hook: "crash_after_commit"`.
   - Post-commit server fault executes: writes lines and header, makes them observable in Sheet, releases lock, and returns non-JSON.
   - Client catches non-JSON response. Displays: **"Unknown outcome; awaiting commit verification"**.
   - **Manual/Operator Inspection Step:** Operator inspects test Sheet and records committed `order_id`, row counts, and expected lines in evidence under a test-case label.
   - User clicks **[Execute Idempotent Retry]** using the recovered `request_id` and reconstructed fixture payload.
   - Asserts that recovery returns the same `order_id` observed in the Sheet, and verifies no duplicate header or lines were created.
   - Test `REQUEST_CONFLICT`: Send retry with same `request_id` but altered line/quantity; verify server returns `REQUEST_CONFLICT` with zero Sheet writes.
3. **Button 3: [Receipt Upload Test]**
   - Validates upload using an authorized test order and derived token.
   - Sends dummy image base64 via POST body. Asserts readable success envelope `{ "ok": true, "data": { "status": "received" } }`.
   - Tests invalid/missing token and asserts that no file or `UploadLog` row is created.
4. **Button 4: [Envelope & Network Suite]**
   - Tests and reports the 5 cases separately:
     - Case A: Business error (`PRICE_CHANGED`): Recognizes HTTP-200 JSON error envelope; confirms no order write.
     - Case B: Simulated `BUSY`: Recognizes error code and exposes retry UI; confirms no order write.
     - Case C: Malformed response: Catches non-JSON result and preserves retry credentials.
     - Case D: Platform exception (`throw_unhandled`): Handles HTML/CORS-visible failure without unhandled client script exceptions. No particular HTTP status is required.
     - Case E: Real offline failure: Instructs operator to toggle Airplane Mode on the phone, attempts request, restores connectivity, and exercises recovery using preserved `request_id`.
5. **Button 5: [Fragment Security & Working Recovery Journey]**
   - Opens recovery link with `#o=<order_id>&t=<token>` for a real committed test order.
   - Reads fragment parameters and sends authenticated `read_order` POST request.
   - Verifies successful read and repeats after a browser refresh.
   - Exercises Section 5.5 recovery: simulates refresh during checkout with `localStorage` unavailable. Recovers `request_id` from `#r=...` fragment, reconstructs the identical synthetic fixture payload, and retries. Asserts successful recovery of previously committed order with no duplicate header or lines.
   - Verifies outgoing requests: confirms no credentials appear in query strings or `Referer` headers, and verifies `Referrer-Policy: no-referrer`.
   - Verifies that tampered/missing credentials reject access.

### Task 0.3: Gate Evidence Logging (`docs/evidence/phase-0-evidence.md`)
Record all execution artifacts strictly adhering to privacy and credential protection (no `request_id` or tokens logged):
- Cloudflare Pages project identifier, commit SHA, and live URL.
- Apps Script commit SHA, **Script ID**, version, deployment ID, and `/exec` URL.
- Test Google Sheet ID and separate folder IDs for public images and private receipts.
- Phone/browser specifications, confirmed signed-out state, execution timestamp with timezone.
- Per-case expected result, observed result, pass/fail, and evidence reference.
- Pre-retry and post-retry Sheet observations for P0-3.
- Sanitized network/header observations for P0-6.
- Full execution log with secrets excluded.
- Phone video recording link with credentials kept out of view.
- Documented fixture limitations, deferred guarantees, and independent review sign-off.

---

## 5. Objective Pass/Fail Conditions

| Condition ID | Description | Pass Criteria | Fail Criteria |
|---|---|---|---|
| **P0-1: Catalogue Read** | Public catalogue retrieval from signed-out client | Returns HTTP 200, `{ "ok": true, "data": { "items": [...] } }`. Allowlisted fields only; integer sen. | CORS error, Google login redirect, missing envelope structure. |
| **P0-2: Drive Image Hotlink** | Mobile browser loads Drive image in `<img>` | `img.onload` triggers; image visibly renders on real phone. | Broken image icon, `img.onerror`, rate-limit 403. *(Triggers Claude fallback decision).* |
| **P0-3: Deterministic Retry** | Recovery of committed order after crash | A committed header and expected lines are verified in Sheet before retry; retry returns that same order; final Sheet inspection confirms exactly one header and one expected set of lines. Replay with altered cart returns `REQUEST_CONFLICT`. | No committed record before retry, duplicate order created, retry fails, `REQUEST_CONFLICT` not enforced on cart mismatch, or crash leaves uncommitted orphan without recovery. |
| **P0-4: Receipt Upload** | Base64 file upload from signed-out phone | An authorized dummy upload returns a readable success envelope; the correct file exists in the private folder and is associated with its completed UploadLog record. Missing or invalid credential creates no file. File integrity and private sharing settings confirmed. | Upload fails, file corrupted, unauthorized upload succeeds, or Google auth requested. |
| **P0-5: Envelope Resilience** | Handling of business errors, `BUSY`, platform crashes, and offline drops | Client cleanly distinguishes business errors, `BUSY`, malformed responses, platform HTML crashes, and real offline drops, preserving recovery state without unhandled exceptions. | Unhandled client exception, white screen, JSON parse failure without recovery UI. |
| **P0-6: URL Fragment & Referrer** | Working recovery journey & credential protection | A real test-order fragment link works after refresh; authenticated reads use POST bodies; missing or invalid credentials reveal no order; observed request URLs and headers contain no order credential. Refresh with localStorage disabled recovers order via `#r=...` fragment and reconstructed fixture payload. | Token appears in query params, server access logs, or `Referer` headers; recovery fails without localStorage. |

---

## 6. Escalation & Stop Rules
> **STOP AND REPORT:** Stop and report immediately if the envelope or unknown-outcome recovery test fails, as required by Section 9, Phase 0. Expected injected faults are successful test inputs only when the client handles them correctly and the required state assertions pass. Unexpected CORS/authentication redirects, unreadable responses, failed image loading, or credential leakage fail the gate. Record the failure and report it for review; do not mark the gate passed or start the next phase.
