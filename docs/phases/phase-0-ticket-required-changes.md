# Phase 0 ticket — required changes before implementation

**Date:** 27 October 2026  
**Ticket:** [phase-0-poc.md](phase-0-poc.md)  
**Authority:** [handoff-v4.md](../../handoff-v4.md)  
**Status:** Proposed ticket corrections; not implementation or gate approval.

This document specifies changes to the Phase 0 ticket. It does not amend `handoff-v4.md`, approve exceptions to Section 5, or authorize a later phase. Keep the production frontend untouched.

## 1. State the Phase 0 boundary explicitly

**Location:** Goal & Scope; Authoritative References; Task 0.1.

Add Sections 5.1 and 5.2 to the references because the ticket describes order commit and receipt-write sequencing.

Add the following scope statement:

> Phase 0 proves transport and the six scenarios in Section 9, Phase 0, using disposable test fixtures. Its abbreviated handlers and payloads are not the production API contract. List fixture limitations and deferred guarantees in the evidence document. References to T06, T16, and T64 identify related coverage; Phase 0 results do not constitute full Phase 1 acceptance.
>
> Follow the applicable Section 5 rules wherever the fixture implements that behavior. If a fixture requires an exception to those rules or a different data model, stop and escalate under Section 0 before implementing it. Full domain recovery and concurrency remain assigned to Phase 1; full receipt integrations remain assigned to Phase 2 under Section 9.

Label the simulated `BUSY` case as **client envelope handling only**. It is not proof that script-lock contention or concurrency is correct.

For the abbreviated checkout request, explicitly identify fields and validations deferred from Section 5.5. Do not describe lookup by `request_id` alone as full Section 5.5 compliance. Any checkout behavior claimed as compliant must also satisfy the applicable fingerprint and locking requirements in Sections 5.5 and 5.11.

Keep monetary fixture values in integer sen under Section 6. Replace the ambiguous `price_rm` field with an explicitly documented integer-sen fixture field; convert to RM only for display. This does not freeze the production catalogue field names.

## 2. Define the browser transport and deployment prerequisites

**Location:** Prerequisites; directory comment for `appsscript.json`; Tasks 0.1 and 0.2.

Replace “no special oauth scopes needed” with:

> The test deployment owner must authorize the Sheets and Drive access used by the script. Apps Script may infer OAuth scopes automatically; inferred scopes do not eliminate authorization. Record the execution identity and anonymous-access deployment settings. Use the deployed `/exec` URL for signed-out tests.

Specify the initial transport configuration to be validated:

- POST a JSON-serialized body using `Content-Type: text/plain;charset=UTF-8`.
- Parse that body as JSON in `doPost`.
- Use CORS mode, omit browser credentials, and follow redirects.
- Do not add custom request headers that trigger preflight.
- Do not use `no-cors`: the client must be able to read and validate the response.
- Keep order credentials in the POST body, as required by Section 4.
- Define a finite client timeout. A timeout is an unknown outcome; it does not prove server cancellation or failure to commit.

This is a candidate transport to prove on the real Pages origin, not a claim that avoiding preflight guarantees success.

Add the strict CSP required by Section 4 to `poc-web/_headers`. Permit the required API and approved image hosts, including necessary redirect destinations, and verify the deployed policy. Determine the exact host list from the test deployment. Keep scripts in local files.

Google's normal ContentService redirect to `script.googleusercontent.com` is expected. An authentication redirect or a redirect chain that prevents reading the result is a failure.

**Technical references:** [Google web apps](https://developers.google.com/apps-script/guides/web), [Google authorization](https://developers.google.com/apps-script/guides/services/authorization), [Google ContentService redirects](https://developers.google.com/apps-script/guides/content), [MDN CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS).

## 3. Make the lost-response proof deterministic

**Location:** Task 0.1 test hooks; Task 0.2 Button 2; P0-3.

Section 9, Phase 0 requires: “prove from the Sheet that the server committed, then recover via the same `request_id`”.

Replace the automatic two-second retry sequence with:

1. Generate and preserve one `request_id` using the Section 5.5 storage behavior. Preserve the checkout payload needed for the same retry. Do not log the credential.
2. Send the request with `crash_after_commit` enabled in the isolated test deployment.
3. Write OrderLines first and the Orders header last, following Sections 5.1 and 5.5. Make the committed record available for independent Sheet inspection before the injected failure.
4. Deliberately return a non-JSON response after that commit. The client reports **“Unknown outcome; awaiting commit verification”**, not “committed successfully.”
5. Before retry, inspect the test Sheet and record the committed order ID, expected lines, and row count. Use a test-case label in evidence instead of recording `request_id`.
6. Retry with the same `request_id` and checkout payload. The fault applies only to the newly committed path, not to recovery of an existing order.
7. Assert that recovery returns the order ID observed before retry and that neither the order header nor its lines were duplicated.

If no committed record exists before retry, the test fails even if retry subsequently creates exactly one order.

Reconcile the hook definitions:

- `crash_after_commit`: deliberate non-JSON response after the fresh commit, for deterministic recovery testing.
- `throw_unhandled`: separate deliberate platform-error test that bypasses the normal envelope wrapper.
- `simulate_busy` and `business_error`: normal HTTP-200 error envelopes, including `detail: {}`.

Permit hooks only when enabled in the test deployment's server configuration. A request parameter alone must not enable them in an ordinary deployment.

**Replacement P0-3 pass criterion:** A committed header and its expected lines are verified before retry; recovery returns that same order; final inspection confirms exactly one header and one expected set of lines.

## 4. Correct the receipt-upload sequence

**Location:** Task 0.1 `upload_receipt`; Task 0.2 Button 3; P0-4.

Section 5.9 states that UploadLog is written `prepared` **before** the Drive write. The current ticket reverses that sequence.

Replace the upload instructions with:

1. Establish a committed test order and its valid test credential as the upload prerequisite.
2. Validate the credential before creating any file. Reject missing or invalid credentials without writing a file or upload record.
3. Validate the dummy file's type and size against the applicable Section 5.9 configuration.
4. Write the prepared UploadLog record before writing the Drive file. Use the Section 5.9 fields rather than introducing an alternative persistent schema.
5. Write the file to the private test receipt folder outside the script lock.
6. Complete the upload record. If the fixture changes order state, apply Section 5.2's upload commit revalidation rather than introducing a simplified alternative transition.
7. Return a receipt acknowledgement. Verify the private file and its association with UploadLog through operator evidence; a public file link is not required.

Keep full lifecycle, replacement, and orphan-reconciliation coverage assigned to the later phases in Section 9. Record those limitations explicitly. Do not claim that a successful upload proves safe retry or deduplication for receipt uploads.

**Replacement P0-4 pass criterion:** An authorized dummy upload returns a readable success envelope; the correct file exists in the private folder and is associated with its completed UploadLog record. A missing or invalid credential creates no file. Confirm file integrity and private sharing settings separately from the browser acknowledgement.

## 5. Replace the fragment test with a working recovery journey

**Location:** Task 0.2 Button 5; P0-6.

Remove the hardcoded `ORD-TEST-001` / `SECRET_TOKEN_123` check and the use of `document.referrer` as outgoing-request evidence.

Replace it with:

1. Obtain the order ID and credential for a committed test order.
2. Open a harness recovery link using `#o=<order_id>&t=<token>`.
3. Read those values from the fragment and POST them to a minimal authenticated test-order read handler.
4. Display only the permitted test-order result. Refresh the page and repeat the read successfully.
5. Inspect outgoing request URLs and headers, including image requests and redirects. Confirm no order credential appears in query strings or `Referer`, and verify the deployed `Referrer-Policy: no-referrer` header.
6. Verify a missing or incorrect credential does not disclose the order.
7. Exercise Section 5.5 request recovery separately: refresh during an uncertain checkout, recover the same `request_id`, and retry without creating another order. Include the localStorage-unavailable path with fragment recovery.

Use the Section 5.6 credential mechanism for any handler claiming compliance with that section. Do not invent a replacement token-storage model for the test.

`document.referrer` describes the referring page, not the headers sent by subsequent requests. See [MDN Document.referrer](https://developer.mozilla.org/en-US/docs/Web/API/Document/referrer).

**Replacement P0-6 pass criterion:** A real test-order fragment link works after refresh; authenticated reads use POST bodies; missing or invalid credentials reveal no order; observed request URLs and headers contain no order credential. Preserve only sanitized evidence.

## 6. Make envelope and network tests unambiguous

**Location:** Task 0.2 Button 4; P0-1 and P0-5.

Use one consistent success-envelope shape throughout the fixture. For example, `{ "ok": true, "data": { "items": [] } }` for the catalogue matches the object-shaped envelope in AGENTS.md. Update P0-1 to match the chosen fixture payload.

Test and report these cases separately:

| Case | Required observation |
|---|---|
| Business error | HTTP-200 JSON error envelope is recognized as a business result, not an unknown outcome. |
| Simulated `BUSY` | Client recognizes the error code and exposes a safe retry path; no claim of actual lock-contention validation. |
| Deliberate malformed response | Client catches the non-JSON result and preserves the checkout retry credential. |
| Deliberate platform exception | Client handles the resulting HTML response or network/CORS-visible failure without an unhandled exception. Do not require Google to expose a particular HTTP status. |
| Real offline/network failure | Disable connectivity on the signed-out test phone, attempt the request, restore connectivity, and exercise recovery with the same checkout request ID. An invalid URL is supplementary evidence only. |

Keep business-error and `BUSY` hooks free of order writes. Record that assertion in the evidence.

## 7. Complete the evidence and stop rules

**Location:** Task 0.3; ticket Section 5.

Require these evidence fields:

- Cloudflare Pages project/environment identifier, deployed commit SHA, and live URL.
- Apps Script source commit SHA, **Script ID**, version, deployment ID, and `/exec` URL. Record a Cloud project ID separately if needed; it is not a substitute for the Script ID.
- Test Sheet ID and IDs for the separate public-image and private-receipt folders.
- Phone/browser details, signed-out state, and execution timestamp with timezone.
- Per-case expected result, observed result, pass/fail, and evidence reference.
- Pre-retry and post-retry Sheet observations for P0-3.
- Sanitized network/header observations for P0-6.
- Complete execution log with secrets excluded at the point of logging.
- Phone recording reference, with credentials kept out of recorded views.
- Deferred guarantees, unresolved failures, and independent gate-review status with reviewer/date/reference.

Sections 5.5 and 5.6 prohibit logging `request_id` and tokens. Use test-case labels for correlation. Do not export raw payloads, credential-bearing fragments, or unsanitized network captures into the evidence file.

Add the missing stop condition:

> Stop and report if the envelope or unknown-outcome recovery test fails, as required by Section 9, Phase 0. Expected injected faults are successful test inputs only when the client handles them correctly and the required state assertions pass. Unexpected CORS/authentication redirects, unreadable responses, failed image loading, or credential leakage fail the gate. Record the failure and report it for review; do not mark the gate passed or start the next phase.

The Phase 0 gate remains pending until all required evidence is present and independently reviewed. Passing local checks or desktop browser tests alone does not satisfy the signed-out real-phone gate.
