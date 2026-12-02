# Phase 0 live state continuation — 28 October 2026

Authority: `handoff-v4.md` Sections 0, 4, 5.1, 5.2, 5.5, 5.6, 5.9, 5.11 and 9. User authorized P0-3 onward to continue independently. Image probing remains stopped. All mutations below use the existing disposable fixture through the deployed harness; no architecture, backend, business-policy or data-model edits.

## Environment and limits

- Pages origin: `https://csv-test-page-1.pages.dev/`.
- Apps Script endpoint: the user-supplied deployment recorded in `phase-0-evidence.md`.
- Test Sheet: `1J4OFtOuXoWQeQSTqpKQGFaGmweGxV1dpWpFqOR5uhHM`, title `test sheet`, timezone Asia/Kuala_Lumpur. Connector metadata exposed Orders (sheetId 1739391863), OrderLines (1358478191), UploadLog (1231293644) and TransitionLog (1782442011). Expected headers verified before mutation.
- Private receipt folder supplied by user: `1-vv_tcc2pZdZSil080KeVA90-u-qFXVi`. User explicitly confirmed Restricted and 0 files before testing. Connector metadata returned 404; empty folder-list response is not accepted as independent empty-folder evidence. Browser access to the exact supplied folder URL was blocked by automatic approval review at the Drive-origin check, citing possible unrelated private content. No retry through another route or permission change was performed. Folder checks therefore require operator evidence.
- Browser: connected desktop app browser, Google session state unverified. It is **not** a signed-out real-phone run. API requests use the existing harness's `credentials: omit` transport.
- Sheet reads deliberately exclude Orders request_id/fingerprint/contact values. Credential-bearing fragments are redacted before browser state is printed. Tokens and request IDs are neither recorded nor exported.
- Source commit/version/deployment identity completeness, signed-out real-phone recordings and independent gate review remain outstanding.

## P0-3A — deterministic lost response and retry

Baseline bounded reads covered all 1000 existing grid rows: Orders A2:A1000 empty; OrderLines A1:E1000 header only; UploadLog A1:G1000 header only. Data-row counts were 0/0/0.

Committed test order: `TEST-b8f88681-1dc6-446c-bbcd-cfeb25b0f998`.
Associated operation: `b968ed98-06fd-4083-b504-9808810796c3`.

| Stage | Observed result | Orders data rows | OrderLines data rows |
|---|---|---:|---:|
| Before request | Headers only, no data | 0 | 0 |
| After deliberate lost response, BEFORE retry | Client: unknown outcome; committed order independently read in Sheet | 1 | 2 |
| After identical retry | Same independently observed order and fixed lines returned; reread counts/IDs/lines unchanged | 1 | 2 |
| After conflicting replay | REQUEST_CONFLICT; reread counts/IDs/lines unchanged | 1 | 2 |

Pre-retry selected values: pending_payment; total_sen 2200; is_test TRUE. TEST-BAG qty 1 at 1200 sen and TEST-PIN qty 2 at 500 sen share the header's operation reference. No request credential was read or saved. Row-count and selected-value comparisons establish no additional header/lines and no changes to the inspected line values; they are not a full-cell write audit.

Browser events (UTC; add eight hours for Asia/Kuala_Lumpur):

```text
2026-10-28T01:19:15.204Z Unknown outcome; awaiting commit verification
2026-10-28T01:20:36.472Z PASS: retry returned the independently observed original order and fixed lines. Duplicate evidence pending.
2026-10-28T01:21:16.948Z PASS: REQUEST_CONFLICT envelope. Zero-write evidence pending.
2026-10-28T01:22:13.959Z PASS: operator verified no duplicate header/lines and zero writes on conflict.
```

Result: live desktop transport/state scenario observed successfully. Required signed-out phone run remains pending; no Phase 0 gate pass claimed.

## P0-4 — receipt authorization and association

Baseline: UploadLog 0 rows by connector; private folder 0 files and Restricted by operator. Using the recovered test order above.

```text
2026-10-28T01:23:10.259Z PASS: invalid upload token rejected. No-file evidence pending.
2026-10-28T01:23:12.225Z PASS: missing upload token rejected. No-file evidence pending.
```

Both calls returned the expected UNAUTHORIZED envelope as asserted by the actual harness. A subsequent connector read of UploadLog A1:G1000 remained header-only (0 data rows). The operator refreshed the private folder and explicitly confirmed it still had 0 files. One authorized dummy PNG upload was then issued; it was never retried.

The client stopped at `2026-10-28T01:26:27.410Z` (09:26:27 +08:00) with:

```text
FAIL: upload outcome is unknown. Inspect UploadLog and Drive; do not blindly repeat the upload.
STOP AND REPORT: Phase 0 gate failed. Preserve sanitized evidence; investigate before reloading.
```

The first Sheet inspection found one `prepared` UploadLog row with an empty file_id. A later read found that same row `completed`, with file_id `1PqXeDHGFsXiVmLNgBU07IYB-t8IzLqZC`. The operator confirmed there was 1 PNG in the private folder. No duplicate upload was sent.

| Observation | Value |
|---|---|
| upload_id | faa7c6f7-8557-4c4f-ae1a-56eb16eac288 |
| associated order_id | TEST-b8f88681-1dc6-446c-bbcd-cfeb25b0f998 |
| prepared created_at | 2026-10-28T01:26:14.036Z |
| first_receipt_at / receipt transition | 2026-10-28T01:26:37.077Z |
| elapsed between recorded preparation and receipt transition | 23.041 seconds |
| final UploadLog status / total data rows | completed / 1 |
| final order status | payment_submitted |
| expires_at | 2026-10-30T01:19:11.242Z, unchanged |
| stored SHA-256 | b5743c28e08ca66932786d36b6aa887b06aeaa420ce0890f2e0837c050168d37 |
| private folder | 0 → 1 PNG, operator-confirmed |

The existing client has a 15-second request/body timeout. The recorded server operation exceeded it; the browser exposed unknown outcome rather than a received acknowledgement. The exact network reason was not separately instrumented, so timeout attribution is supported by timing but not a captured DevTools error. The final file's targeted metadata lookup also returned 404 to the connector; file integrity and exact private-file association were not independently inspected. P0-4 is **not passed** despite server-side completion.

Further test mutations stopped. P0-5/P0-6 full live scenarios were not started. A longer upload-only finite timeout was proposed after the user said continue, but **no timeout code change was made** before the subsequent planning decision arrived. Full sanitized browser log: `p0-live-state-log.txt`; screenshot: `p0-live-state-progress.png`. The halted browser tab is preserved without publishing its credential-bearing fragment.
