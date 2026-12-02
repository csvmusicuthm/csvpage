# Phase 1 Implementation Plan: Core Domain Backend

**Authority:** `handoff-v4.md` Sections 0, 4, 5.1–5.6, 5.11, 5.14, 6, 7, 9, and 10; `CONTRACT.md` (draft).  
**Precondition:** Phase 0 C7 Gate Verdict = **PASS** (`2026-12-02`; `docs/evidence/phase-0-c7-gate-verdict-2026-12-02.md`).  
**Execution Mode:** Sequential Orchestrator Mode. **Stop for owner review of this plan and `CONTRACT.md` before modifying `apps-script/`.**

---

## 1. Exact Scope Boundary

### In Scope (Phase 1 ONLY)
- **Sections 5.1 & 5.3 (Operations, StockLedger, Recovery, Availability):**
  - `Operations` (`op_id, type, ref, status, expected_lines, created_at, committed_at`) and append-only `StockLedger` (`entry_id, op_id, time, sku_id, delta, reason`).
  - Single-cell `Operations.status = 'committed'` commit point for multi-line ops (`collect`, `adjust`, `opening`).
  - `OrderLines` before `Orders` header commit for `order.create`.
  - Deterministic crash recovery (`runRecovery_`): roll forward `prepared` ops older than N minutes with all `expected_lines` present; void incomplete ops; raise SKU `integrity` freeze on unresolved ops; log every repair to `TransitionLog`.
  - `available = physical - reserved - allocated` (blank ≠ 0; `sellable(sku) = is_public && active && collection.active && price present`; 理事服 hard-rejected; negative availability blocks SKU + flags `Health`).
- **Section 5.2 & Section 7 (Effective State & Transition Engine):**
  - Single `effective_status(order, now)` with `now` captured once per operation; fail closed on blank/malformed timestamps (`!Number.isFinite(Date.parse(...))`).
  - Centralized transition engine validating Section 7 rules against effective state and logging every transition to `TransitionLog`.
- **Section 5.4 (Money Core):**
  - `BankTransactions` (`(dest_id, bank_reference)` unique) and `Allocations` (`Σ allocations ≤ txn.amount_sen`).
  - Derived numeric balances (`gross_paid`, `refunded`, `net_retained`, `required`, `amount_due`, `refund_owed`) and blocking flags + `override_flag` (cannot bypass `Σ allocations ≤ txn`).
  - Server domain functions: `recordPayment_`, `recordRefund_`, `voidEntry_`, `confirmPayment_`, `overrideFlag_`, `markReviewed_`, `rejectReceipt_`, `reinstateOrder_`, `committeeCancel_`, `markCollected_`, `adjustStock_`, `assignSlot_`, `reissueLink_`, `reissueInstructions_`, `setPause_`.
- **Section 5.5 (Idempotent Checkout & Quote Check):**
  - `Orders` header is the idempotency record (`request_id`, SHA-256 `fingerprint` excluding quote fields).
  - Live pause evaluation (`manual`, `abuse`, `staff_backlog`, `worker_stale`, `integrity`), fresh availability & quote revalidation (`PRICE_CHANGED` with zero writes).
- **Section 5.6 (Security, Credentials & Limits):**
  - `HMAC-SHA-256(server_secret, order_id || token_version)` + constant-time verify; 6-digit pickup code `HMAC(server_secret, order_id || 'pickup')`.
  - Malaysian mobile normalization (`+601x...`, reject international), email normalization, server-side contact/unit/hourly limits (checked at checkout only), catalogue allowlist, formula-injection escaping (`= + - @`) on all Sheet writes.
- **Section 5.11 (Locking):**
  - Single `LockService.getScriptLock()`, wait `30_000 ms`, retry once, else `BUSY` envelope.

### Explicitly OUT of Scope (Deferred to Phases 2–4)
- **Phase 2:** Drive receipt upload & `UploadLog` (including C3 mandatory receipt error-code logging), `EmailLog` queue & reconciler, `CommandLog` + `onEdit`/sweep protocol, sheet protections, full slot-edit invalidation & email, `Snapshots` publishing, `PhotoPublisher.js`, expiry persistence trigger.
- **Phase 3:** Production frontend UI (waits for Phase 1 `CONTRACT.md` freeze + Phase 2 backend gate for live integration).
- **Phase 4:** 90-day anonymisation, daily backups, orphan Drive cleaner, daily digest email.

---

## 2. Architecture & Reversible Technical Optimizations (Section 0 Rule 2)

- **Apps Script V8 Flat Global Namespace:** Split `apps-script/` into focused files with **zero `import`/`export`/`require`** and unique global identifiers:
  - `apps-script/Router.js` — `doGet`, `doPost`, JSON envelope, request dispatch, `ScriptLock` wrapper.
  - `apps-script/Sheets.js` — single-read `ScriptProperties` cache per request, validated tab-handle cache per execution, batched `setValues()`, formula-injection escaping.
  - `apps-script/Security.js` — HMAC-SHA-256 token & pickup-code derivation, constant-time compare, SHA-256 fingerprint, contact normalization & limits.
  - `apps-script/Operations.js` — `Operations` + `StockLedger` commit protocol, deterministic crash recovery, `Health` freeze/alert writes.
  - `apps-script/Catalogue.js` — allowlisted `catalogue` builder, `CacheService` read path (bypassed on `order.create`), live availability calculation.
  - `apps-script/Money.js` — `BankTransactions`, `Allocations`, derived balances, blocking flags, `recordPayment_`, `recordRefund_`, `voidEntry_`, `confirmPayment_`, `overrideFlag_`.
  - `apps-script/Orders.js` — `effective_status`, Section 7 transition engine, `createOrder_`, `readOrder_`, `buyerCancel_`, `requestCancel_`, `rescheduleSlot_`, `markCollected_`, `reinstateOrder_`, `committeeCancel_`, `rejectReceipt_`, `markReviewed_`.
- **Phase 0 Cleanup on `phase-1` Branch:**
  - Remove `apps-script/TestHooks.js` and Phase 0 `TEST-` / `P0-5E` fixtures from production `apps-script/` (Phase 1 crash-injection hooks stay strictly in the test harness, never deployed to production).
  - Move `apps-script/PhotoPublisher.js` out of public `apps-script/` (e.g. archived/staged for Phase 2) ahead of Phase 2.
- **Performance & Lock Hygiene:**
  - Read `PropertiesService.getScriptProperties().getProperties()` once per request.
  - Run pure input validation, canonicalization, and SHA-256 hashing **before** acquiring `ScriptLock`.
  - Do **not** acquire `ScriptLock` or call `SpreadsheetApp.flush()` on read-only endpoints (`catalogue`, `order.get`).
  - Batch multi-row writes (`OrderLines`, `StockLedger`) in single `setValues()` calls; return in-memory lines on fresh `order.create`.

---

## 3. Mandatory Phase 1 Gate Test Suite (`handoff-v4.md` Section 10)

Automated local Node test suite (`tests/phase1/`, wired to `npm test` in `package.json`) loading `apps-script/*.js` into a Node `vm` flat-global context with faithful Apps Script mocks (`SpreadsheetApp`, `LockService`, `PropertiesService`, `CacheService`, `Utilities`) and **deterministic crash injection between every durable write**.

**Required `P1` Test IDs (34 total):**
- **Stock, Operations & Crash Recovery:** `T01`, `T05`, `T08`, `T19`, `T46` (3+ SKUs collect crash after each ledger line & before/after commit), `T49` (header commits, crash before email/post-commit).
- **Concurrency & Races:** `T03` (confirm vs expiry race), `T04` (two buyers, last unit), `T20` (`ScriptLock` contention → `BUSY`), `T47` (last unit sold after A's deadline before expiry job).
- **Checkout, Idempotency & Security (incl. C3 Carry-Forwards):** **`T06`**, **`T07`**, **`T09`**, **`T51`**, `T10`, `T11` (理事服/tampered totals/direct calls), `T12`, `T13`, `T14`, `T15`, `T16`, `T17`, `T18`, `T50`, `T56`, `T64`.
- **Money Core & Transitions:** `T02`, `T21`, `T22`, `T23`, `T24`, `T25`, `T52`, `T53`, `T54`.

---

## 4. Execution Sequence (After Owner Approval)
1. Tag Phase 0 closure commit `phase-0-closed` and branch `phase-1`.
2. Clean Phase 0 test artifacts from `apps-script/` (`TestHooks.js`, `PhotoPublisher.js`).
3. Implement `Sheets.js` + `Security.js` + `Operations.js` + unit/crash tests.
4. Implement `Catalogue.js` + `Money.js` + `Orders.js` + `Router.js`.
5. Run full `npm test` covering all 34 `P1` test IDs (asserting both buyer envelopes and final stock/money ledger records).
6. Freeze `CONTRACT.md` and submit Phase 1 gate evidence for independent review.
