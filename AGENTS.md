# AGENTS.md — CSV Music Club Store

## 1. Authority & Hard-Stop Triggers

- **Source of Truth:** `docs/specs/handoff-v4.md` as amended by frozen `docs/specs/CSV Store v4.2 Plan v1.1.md` and `docs/specs/CSV Store v4.2 Plan v1.2.md`. Cite section numbers and test IDs (e.g., `§5.1`, `T68`) when changing or verifying domain logic; never invent alternative business rules.
- **Hard-Stop Triggers (ask the user BEFORE editing or running):**
  - Editing `docs/specs/CONTRACT.md`, `docs/specs/handoff-v4.md`, `docs/specs/CSV Store v4.2 Plan v1.*.md`, `TAB_SCHEMAS_` (`apps-script/Sheets.js`), or the public `doPost` allowlist (`apps-script/Router.js`).
  - Changing business policy, money/allocation math, data model, lock boundaries, or §5 invariants.
  - Any external/live action (Cloudflare Pages deploy, Apps Script push, live Sheet/Drive/Gmail mutation, `git push`).
- **Test Data Safety:** Never use real customer PII, bank credentials, or production accounts in tests.

## 2. Architecture & Transport

- **Buyer Storefront (`web/` -> `dist/`):** Static Cloudflare Pages SPA calling one Apps Script Web App (`apps-script/Router.js`). Never edit `dist/` directly.
- **Public Buyer Protocol (`docs/specs/CONTRACT.md`):**
  - `GET ?op=catalogue` (read-only) and `POST` (`text/plain;charset=UTF-8` JSON body). Never expose staff/admin actions on buyer `doPost` ops.
  - Always HTTP 200 `{ "ok": true, "data": { ... } }` or `{ "ok": false, "error": { "code", "message", "detail" } }`.
  - Non-JSON replies or network breaks = **unknown outcome -> safe idempotent retry** with the same `request_id` (`web/js/api.js`).
- **Apps Script V8 Flat Global Scope:** All `apps-script/*.js` files share one global namespace — **zero** `import`/`export`/`require` and **zero** duplicate top-level identifiers.

## 3. Repository Map & Sheet Ownership

- `apps-script/` — GAS backend & Sheet UI (`Sheets.js` = `TAB_SCHEMAS_` & `SUPPORTED_SCHEMA_RANGE_`; `Router.js` = public allowlist; `AdminUi.js` / `AdminSidebar.html`).
- `web/` — Storefront source; `photos/` + `scripts/build-photos.cjs` -> `dist/` (600w/1200w WebP + 1200w JPG).
- `w0-harness/` — Isolated v4.2 W0 `/admin` & Pages Functions feasibility harness.
- `tests/` — Node test suite (`phase1/`–`phase5/`, `v4.2/`).
- `docs/` — `specs/`, `evidence/`, `archive/`, and handover guides (`STAFF_README.md`, `TECH_STEWARD_GUIDE.md`, `TERM_HANDOVER_CHECKLIST.md`, `NOTICE_TEMPLATES.md`).
- **Sheet Ownership Tiers (`TAB_SCHEMAS_` in `Sheets.js`):**
  - **Green (Read-only views):** `Dashboard`, `Health`.
  - **Blue (Staff draft content -> published via `Snapshots`):** `Merch`, `Collections`, `Announcements`, `Slots`, `Photos`, `Text`, `SizeGuides`, `Bundles`, `BundleComponents`.
  - **Amber (Staff command queues with `row_id`, `submit`, `result`):** `PaymentEntries`, `AdjustmentRequests`, `Handover`, `Actions`.
  - **Hidden (Script-owned ledgers/state):** `Orders`, `OrderLines`, `Operations`, `StockLedger`, `BankTransactions`, `Allocations`, `UploadLog`, `EmailLog`, `TransitionLog`, `CommandLog`, `Snapshots`, `Config`, `PaymentDestinations`.

## 4. Binding Section 5 Invariants

- **Single `effectiveStatus_(order, nowMs)` (§5.2):** Sole authority for status, availability, transitions, and uploads; capture `now` once per operation.
- **Stock & Operations (§5.1, §5.3):** `available = physical - reserved - allocated` (public `max(0, available)`). `collect`, `adjust`, `opening`, `record_payment`, and `record_refund` commit via single-cell `Operations.status`. `is_public = false` (e.g. 理事服) is never orderable or bundleable.
- **Money (§5.4):** `(dest_id, bank_reference)` is unique among effective `BankTransactions`. `Σ allocations <= txn amount` is unbreakable (even via `override_flag`). Closed orders allow refunds only.
- **Locks (§5.11):** Availability/money mutations run under `LockService.getScriptLock()` (30s wait + 1 retry -> `BUSY`). Drive I/O, `MailApp.sendEmail`, and `UrlFetchApp.fetch` **never** run inside `ScriptLock`.
- **Security & Retention (§5.6, §5.9):** HMAC-SHA-256 tokens (`server_secret` + `secret_epoch`), never stored or logged; credentials (`#o=`, `#t=`, `#r=`) never in query strings. `manual_pause`/`resume` never clear `integrity` freezes. `closed_at` requires ended fulfilment + `amount_due === 0 && refund_owed === 0 && flags.length === 0`; at `closed_at + 90d` trash receipts and redact PII while preserving ledgers (backups capped at 28 copies).

## 5. Verification Gates

- **After `apps-script/*.js` edits (V8 flat-global check):**
  `node -e "const fs=require('fs'),h=require('./tests/phase1/harness');const f=fs.readdirSync('./apps-script').filter(x=>x.endsWith('.js')).sort();h.assertFlatGlobalNamespace(f);console.log('globals:',h.assertUniqueGlobals(f))"`
- **After `web/` or `photos/` edits:** `npm.cmd run build`
- **Before reporting task completion:** `npm.cmd test`
