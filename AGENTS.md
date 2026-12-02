# AGENTS.md — CSV Music Club Store

## 1. Project Ground Rules & Authority
- **Authoritative Specification:** `handoff-v4.md` is the sole source of truth for functional, technical, and business rules.
- **Frozen API Contract:** `CONTRACT.md` defines the public HTTP/JSON contract between `web/` and `apps-script/Router.js`. **Do NOT alter `CONTRACT.md` or expose any staff/admin actions on `doPost`.**
- **Rule Integrity:** Cite rules by section number (e.g. `Section 5.1`, `Section 5.5`). Never paraphrase or invent alternative rules.
- **Escalation Boundary:** You may choose reversible technical implementation details (code structure, helper names, test harnesses). You **MUST stop and escalate** any decision that affects business policy, money handling, the data model, or Section 5 rules.
- **Data & Credentials Safety:** Never use real customer data, real bank credentials, or production accounts in automated tests. Test and live data are strictly separated.

---

## 2. Architecture & Transport Contract
```
Phone / Browser ──► Cloudflare Pages (Static Origin: web/ -> dist/)
                          │ GET ?op=catalogue | POST (text/plain; JSON body)
                          │ Credentials (#o=&t=, #r=) NEVER in query strings
                          ▼
                    Google Apps Script Web App (apps-script/Router.js)
                          ├─► Google Sheet (Database, Ledgers & In-Sheet Admin UX)
                          ├─► Google Drive (Private Receipts, Photos Staging, Backups)
                          └─► Gmail (Priority-Queued EmailLog)
```
- **Apps Script V8 Flat Global Scope:** All `apps-script/*.js` files share one flat global namespace. **Zero** `import`, `export`, or `require` statements, and **zero** duplicate top-level `function`/`var`/`let`/`const` declarations.
- **Standard Envelope:** ALL `doGet` / `doPost` responses return HTTP 200 with `{ "ok": true, "data": { ... } }` or `{ "ok": false, "error": { "code", "message", "detail" } }`.
- **Unknown Outcome:** Any non-JSON response or network break is treated by `web/js/api.js` as **"unknown outcome → safe idempotent retry"** using the same `request_id`.

---

## 3. Directory Layout
- `handoff-v4.md` — Authoritative product and system requirements specification.
- `CONTRACT.md` — Frozen Phase 1 public API & domain contract.
- `apps-script/` — Google Apps Script V8 backend & In-Sheet Admin UX:
  - `Sheets.js` — Tab schemas (`TAB_SCHEMAS_`), `APP_SCHEMA_VERSION_`, `SUPPORTED_SCHEMA_RANGE_`, `DEFAULT_CONFIG_`, `withScriptLock_`, `escapeFormula_`, `readTable_`/`appendRows_`/`updateRowFields_`.
  - `Security.js` — Constant-time HMAC-SHA-256 order tokens (`secret_epoch`-aware) & 6-digit pickup codes, Malaysian phone/email normalization, checkout fingerprinting, `isLinkAccessible_`, `pickAllowlistedSku_`.
  - `Operations.js` — `Operations` + `StockLedger` single-cell commit points & deterministic `runRecovery_`.
  - `Catalogue.js` — Public catalogue builder, `computeAvailability_`, `isSkuSellable_`, `evaluateLivePauseReasons_`.
  - `Orders.js` — `effectiveStatus_`, `computeDisplayState_`, buyer `handleOrder*` endpoints, internal committee transitions (`confirmPayment_`, `rejectReceipt_`, `markReviewed_`, `reinstateOrder_`, `committeeCancel_`, `markCollected_`, `reissueLink_`, `setPause_`).
  - `Money.js` — `BankTransactions`, `Allocations`, `computeOrderBalances_`, `recordPayment_`, `recordRefund_`, `voidEntry_`, `overrideFlag_`.
  - `Receipts.js` — 3-step receipt upload (`prepared` -> outside-lock Drive write -> fresh-`now` inside-lock revalidation), magic-byte validation (HEIC rejected), `reconcileOrphanReceipts_`.
  - `Emails.js` — Priority-queued `EmailLog`, `reconcileEmails_`, `processEmailQueue_` (stale suppression + quota deferral).
  - `Publishing.js` — `PaymentDestinations` `content_hash` integrity, `Slots` material-edit versioning, `publishSnapshot_`, `syncPhotos_` (staging -> GitHub), `persistExpiredOrders_`.
  - `Commands.js` — Staff command protocol (`PaymentEntries`, `AdjustmentRequests`, `Handover`, `Actions`), `CommandLog`, `sweepCommands_`, `applySheetProtections_`.
  - `Hardening.js` — `evaluateOrderClosures_`, `runRetentionCleanup_` (90d), `runDailyBackup_` (28-copy cap), `evaluateOperationalHealth_`, `sendDailyDigest_`, `rotateServerSecret_`.
  - `Triggers.js` — Installable trigger entrypoints & `installTriggers_`.
  - `AdminUi.js` & `AdminSidebar.html` — `Dashboard` tab, tab organization, `CSV Store Admin` menu & `HtmlService` sidebar.
  - `Router.js` — Public `doGet` / `doPost` whitelist (buyer ops only).
- `web/` — Production Cloudflare Pages storefront (`index.html`, `_headers`, `css/`, `js/`).
- `scripts/build-photos.cjs` — Build script (`web/` -> `dist/`, processes `photos/` into 600w/1200w WebP + 1200w JPG).
- `tests/` — Integrated Node test suite (`tests/phase1/`, `tests/phase2/`, `tests/phase3/`, `tests/phase4/`).
- `docs/` — Phase specs, evidence, and handover kit (`STAFF_README.md`, `TECH_STEWARD_GUIDE.md`, `TERM_HANDOVER_CHECKLIST.md`, `NOTICE_TEMPLATES.md`).

---

## 4. Data Dictionary (Google Sheet Tabs)
- **Admin UX (Green):** `Dashboard` (read-only Tab 1), `Health`.
- **Staff Draft Content (Blue):** `Merch`, `Collections`, `Announcements`, `Slots`, `Photos`, `Text`, `SizeGuides`.
- **Staff Command Protocol (Amber):** `PaymentEntries`, `AdjustmentRequests`, `Handover`, `Actions` (each with `row_id, submit, result`).
- **Script-Owned Hidden Ledgers/State:** `Orders`, `OrderLines`, `Operations`, `StockLedger`, `BankTransactions`, `Allocations`, `UploadLog`, `EmailLog`, `TransitionLog`, `CommandLog`, `Snapshots`, `Config`, `PaymentDestinations`.

---

## 5. Binding Section 5 Invariants (Never Break)
1. **Single `effectiveStatus_(order, nowMs)` (§5.2):** Every availability, transition, and upload decision uses `effectiveStatus_` with `now` captured once per operation.
2. **Stock & Operations (§5.1, §5.3):** `available = physical - reserved - allocated` (`public = max(0, available)`). `collect`, `adjust`, `opening`, `record_payment`, and `record_refund` commit via single-cell `Operations.status` updates. `理事服` (`is_public = false`) is never orderable.
3. **Money Invariants (§5.4):** `(dest_id, bank_reference)` is unique among effective `BankTransactions`. `Σ allocations <= txn amount` is unbreakable (even via `override_flag`). Payments/refunds are recordable on any non-closed state; closed orders allow refunds only.
4. **Lock Boundaries (§5.11):** All availability/money mutations run under `LockService.getScriptLock()` (`30s` wait, 1 retry, else `BUSY`). **Drive I/O, `MailApp.sendEmail`, and `UrlFetchApp.fetch` MUST NEVER run inside `ScriptLock`.**
5. **Security & Privacy (§5.6, §5.9):** Tokens are HMAC-SHA-256 (`server_secret` + `secret_epoch`), never stored in the Sheet, never logged, and never in URL query strings. `manual_pause` / `resume` can never clear `integrity` freezes.
6. **Closure & Retention (§5.9):** `closed_at` is set only when fulfilment ended AND `amount_due === 0 && refund_owed === 0 && flags.length === 0`. At `closed_at + 90 days`, receipts are trashed and PII is redacted while accounting ledgers remain intact. Backups cap at 28 copies (`~120` days max PII retention).

---

## 6. Commands & Safe Change Workflow
- **Run full integrated test suite (Phases 1–4):**
  ```powershell
  npm.cmd test
  ```
- **Build storefront & resize photos (`web/` → `dist/`):**
  ```powershell
  node scripts/build-photos.cjs
  ```
- **Verify Apps Script V8 flat-global namespace:**
  ```powershell
  node -e "const fs=require('fs'),h=require('./tests/phase1/harness');const f=fs.readdirSync('./apps-script').filter(x=>x.endsWith('.js')).sort();h.assertFlatGlobalNamespace(f);console.log('globals:',h.assertUniqueGlobals(f))"
  ```
- **Before any live deployment:**
  1. All `npm.cmd test` tests (`T01`–`T66` + Admin UI) must pass.
  2. Deploy to a **Cloudflare Pages preview** and verify on a signed-out phone before promoting to production.
  3. Before any Apps Script rollback, verify `Config.schema_version` is within `SUPPORTED_SCHEMA_RANGE_` (`docs/TECH_STEWARD_GUIDE.md` §3).
