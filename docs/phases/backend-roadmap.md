# Backend Engineering Roadmap: Phases 1 to 5

**Authority:** `handoff-v4.md` Section 9 (Phases & Gates), Section 10 (Requirements-to-Test Map), and `handoff-v4-freeze-review.md`.  
**Execution Rule:** Later phases MUST NOT start before Phase 0 passes its gate.

---

## Phase 1: Core Domain Backend
**Scope:**
- Schema and table structures in Google Sheet (`Orders`, `OrderLines`, `Operations`, `StockLedger`, `BankTransactions`, `Allocations`, `TransitionLog`, `Snapshots`, `Health`).
- Append-only stock ledger with single-cell commit point in `Operations` table.
- Centralized `effective_status(order, now)` state machine and transition engine (Section 5.2, Section 7).
- Real-time stock availability calculations (`physical - reserved - allocated`) (Section 5.3).
- **Money Core (F1, F3):** `BankTransactions` (unique `(dest_id, bank_reference)`), `Allocations`, derived numeric balances (`gross_paid, refunded, net_retained, amount_due, refund_owed`), and recording/confirming/refunding/reinstating functions (Section 5.4).
- Checkout idempotency contract: `request_id` in Orders header, canonical cart fingerprint, and quote revalidation (`PRICE_CHANGED`) (Section 5.5, F2).
- Security & Credentials: HMAC-SHA256 token derivation (`HMAC(server_secret, order_id || token_version)`), pickup code HMAC derivation (Section 5.6, F2).
- Concurrency control via `LockService.getScriptLock()` with 30s timeout and `BUSY` envelope response (Section 5.11).
- Automated test suite with **crash injection between every durable write** (P1 tests: T01–T25, T46, T47, T49–T54, T56).
- **Milestone:** Freeze the API Contract for frontend integration.

---

## Phase 2: Integrations & Operational Protocol
**Scope:**
- Receipt Upload Pipeline: Drive file storage, `UploadLog` commit revalidation outside and inside lock (Section 5.2, 5.9).
- Email Queue & Reconciler: `EmailLog` event-keyed messages, prioritised queue, stale email suppression, installable triggers (Section 5.10).
- Staff Command Protocol: `CommandLog` authoritative payload capture, draft → submit → applied/rejected sweep on `PaymentEntries`, `AdjustmentRequests`, `Handover`, and `Actions` (Section 5.12).
- Pickup Slot Management: Slot capacity tracking, booking under lock, material change detection (`needs_new_slot`) (Section 5.8).
- Content Snapshots & Publishing: `Snapshots` tab generation, schema validation, draft content safety (Section 5.7).
- Photos Pipeline: Private staging to public published Drive folder via script copy (Section 5.9).
- Expiry persistence scheduled job (Section 5.2).
- P2 tests (T26–T34, T37, T38, T40, T42, T48, T55, T57, T62, T63, T66).

---

## Phase 3: Frontend Implementation & Integration
**Scope:**
- Implement visual design, layouts, components, and bilingual copy delivered by Claude 2 from `frontend-handoff.md`.
- Mobile-first (380px), large touch targets, accessible bilingual error displays.
- End-to-end integration between static Cloudflare Pages site and Phase 2 Apps Script backend.
- Full buyer journey tests from a real phone (browse, cart, checkout, payment instructions, receipt upload, status check, cancellation, rescheduling).
- Visual and UX review with Claude. Tests P3 (T39).

---

## Phase 4: Hardening & Privacy Automation
**Scope:**
- Data Retention & Privacy Engine: 90-day post-closure personal data anonymisation, receipt file deletion, and backup age cap (~120 days) (Section 5.9, F4).
- Daily Automated Backups: Script-driven daily copy of Sheet to private Backups folder while shop is open, age-based pruning (Section 5.13, F4).
- Live Pause Condition Evaluation: Automatic pause on `staff_backlog`, `worker_stale`, `integrity`, `manual`, or `abuse` (Section 5.13).
- Daily Health Digest: Automated daily status email sent to committee (even on all-clear days) (Section 5.13).
- Orphan Asset Cleaner: Reconcile Drive files against `UploadLog` (Section 5.9).
- P4 tests (T35, T36, T41, T58–T61).

---

## Phase 5: Handover Drills & Production Launch
**Scope:**
- Disaster Recovery Drill: Reconstruct database state from backup, bank statement, Gmail Sent, and Drive receipt files (Section 5.13, F2, T43).
- Schema Rollback Drill: Procedure for Apps Script version rollback after a schema change (Section 5.13).
- Committee Successor Drill: Operational rehearsal executed by committee members using only non-technical README and Tech Steward guide (Section 12, T44, T45).
- **Production Smoke Test:** Controlled real RM1 purchase with test SKU (`is_public=false`, `is_test=true`), real DuitNow QR payment, confirmation, collection, and manual refund; auditable records retained in ledgers (Section 9, Section 11).
- Launch Checklist Completion (Section 11).
