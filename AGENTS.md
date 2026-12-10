# AGENTS.md — CSV Music Club Store

## 1. Project Ground Rules & Hard-Stop Triggers

- **Authoritative Specification:** `handoff-v4.md` is the sole source of truth for functional, technical, and business rules.
- **Frozen API Contract:** `CONTRACT.md` defines the public HTTP/JSON contract between `web/` and `apps-script/Router.js`. **Do NOT alter `CONTRACT.md` or expose any staff/admin actions on `doPost`.**
- **Rule Integrity:** When changing or verifying business/domain logic, cite rules by section number (e.g., `Section 5.1`, `Section 5.5`). Never paraphrase or invent alternative rules.
- **Delegated Scope:** You may choose reversible technical implementation details (code structure, helper names, test harnesses) without asking.
- **Hard-Stop Triggers (STOP and ask the user BEFORE editing or running):**
  - Any edit to `CONTRACT.md`, `handoff-v4.md`, `TAB_SCHEMAS_` (`apps-script/Sheets.js`), or the public `doPost` allowlist in `apps-script/Router.js`.
  - Any decision affecting business policy, money handling or allocation math, the data model, lock boundaries, or Section 5 invariants.
  - Any external or live action (Cloudflare Pages deploy, Apps Script push, live Sheet/Drive/Gmail mutations, or `git push`).
- **Data & Credentials Safety:** Never use real customer data, real bank credentials, or production accounts in automated tests. Keep test and live data strictly separated.

---

## 2. Architecture & Transport Contract

```text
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
- **Unknown Outcome:** Any non-JSON response or network break is treated by `web/js/api.js` as **"unknown outcome -> safe idempotent retry"** using the same `request_id`.

---

## 3. Repository Map

- `handoff-v4.md` — Authoritative product, business, and Section 5 requirements.
- `CONTRACT.md` — Frozen public API & domain contract (Phase 1 base + v4.2-W1 Bundles amendment).
- `apps-script/` — Google Apps Script V8 backend & In-Sheet Admin UX. Read `Sheets.js` for exact tab schemas/versions, `Router.js` for the public buyer endpoint allowlist, and `AdminUi.js` / `AdminSidebar.html` for in-sheet UI.
- `web/` — Storefront source (`index.html`, `_headers`, `css/`, `js/`). Never edit `dist/` directly.
- `scripts/build-photos.cjs` — Builds `web/` -> `dist/` and processes `photos/` into 600w/1200w WebP + 1200w JPG.
- `tests/` — Integrated Node test suite (`tests/phase1/` through `tests/phase5/`).
- `docs/` — Phase specs, evidence, and handover kit (`STAFF_README.md`, `TECH_STEWARD_GUIDE.md`, `TERM_HANDOVER_CHECKLIST.md`, `NOTICE_TEMPLATES.md`).

---

## 4. Google Sheet Ownership Boundaries

Exact column schemas live in `apps-script/Sheets.js` (`TAB_SCHEMAS_`). Respect these four ownership tiers:

- **Admin UX (Green):** Read-only views (`Dashboard` Tab 1, `Health`).
- **Staff Draft Content (Blue):** Staff-edited catalogue/site inputs (`Merch`, `Collections`, `Announcements`, `Slots`, `Photos`, `Text`, `SizeGuides`, plus v4.2-W1 `Bundles`, `BundleComponents`).
- **Staff Command Protocol (Amber):** Staff submission queues (`PaymentEntries`, `AdjustmentRequests`, `Handover`, `Actions` — each with `row_id`, `submit`, `result`).
- **Script-Owned Hidden Ledgers/State:** Mutated only by script code (`Orders`, `OrderLines`, `Operations`, `StockLedger`, `BankTransactions`, `Allocations`, `UploadLog`, `EmailLog`, `TransitionLog`, `CommandLog`, `Snapshots`, `Config`, `PaymentDestinations`).

---

## 5. Binding Section 5 Invariants (Never Break)

- **Single `effectiveStatus_(order, nowMs)` (§5.2):** Every availability, transition, and upload decision uses `effectiveStatus_` with `now` captured once per operation.
- **Stock & Operations (§5.1, §5.3):** `available = physical - reserved - allocated` (public = `max(0, available)`). `collect`, `adjust`, `opening`, `record_payment`, and `record_refund` commit via single-cell `Operations.status` updates. 理事服 (`is_public = false`) is never orderable (nor bundleable).
- **Money Invariants (§5.4):** `(dest_id, bank_reference)` is unique among effective `BankTransactions`. `Σ allocations <= txn amount` is unbreakable (even via `override_flag`). Payments/refunds are recordable on any non-closed state; closed orders allow refunds only.
- **Lock Boundaries (§5.11):** All availability/money mutations run under `LockService.getScriptLock()` (30s wait, 1 retry, else `BUSY`). Drive I/O, `MailApp.sendEmail`, and `UrlFetchApp.fetch` MUST NEVER run inside `ScriptLock`.
- **Security & Privacy (§5.6, §5.9):** Tokens are HMAC-SHA-256 (`server_secret` + `secret_epoch`), never stored in the Sheet, never logged, and never in URL query strings. `manual_pause` / `resume` can never clear `integrity` freezes.
- **Closure & Retention (§5.9):** `closed_at` is set only when fulfilment ended AND `amount_due === 0 && refund_owed === 0 && flags.length === 0`. At `closed_at + 90 days`, receipts are trashed and PII is redacted while accounting ledgers remain intact. Backups cap at 28 copies (~120 days max PII retention).

---

## 6. Environment, Commands & Verification Gates

- **Shell & Generated Output:** Windows PowerShell (`npm.cmd`, PowerShell-safe syntax; avoid Unix-only shell commands). Treat `dist/` as build output — edit `web/` or `photos/` and rebuild.

### Tier 1 — Fast Inner Loop (during iteration)

- Apps Script V8 flat-global check (required after any `apps-script/*.js` edit):

```powershell
node -e "const fs=require('fs'),h=require('./tests/phase1/harness');const f=fs.readdirSync('./apps-script').filter(x=>x.endsWith('.js')).sort();h.assertFlatGlobalNamespace(f);console.log('globals:',h.assertUniqueGlobals(f))"
```

- Targeted phase/test run: Run the specific test entrypoint for the phase you touched (check `package.json` scripts or execute the relevant file under `tests/phase<1-5>/` with `node`).
- Build storefront & resize photos (`web/` -> `dist/`):

```powershell
node scripts/build-photos.cjs
```

### Tier 2 — Task Done Gate (before reporting completion)

- Full integrated test suite (Phases 1–5, T01–T66 + Admin UI + v4.2 tests):

```powershell
npm.cmd test
```

- Confirm any `apps-script/*.js` change passes the flat-global check and any `web/` change keeps credentials (`#o=`, `#t=`, `#r=`) out of query strings (and rebuilds `dist/` if assets changed).

### Tier 3 — Pre-Deployment Gate (only after explicit user approval)

- `npm.cmd test` passes cleanly.
- Deploy to a Cloudflare Pages preview and verify on a signed-out phone before promoting to production.
- Before any Apps Script rollback, verify `Config.schema_version` is within `SUPPORTED_SCHEMA_RANGE_` (`docs/TECH_STEWARD_GUIDE.md` §3).
