# CSV Music Club Store — Backend API & Domain Contract

**Status:** `FROZEN — Phase 1 Gate Passed (2 December 2026)`  
**Authority:** `handoff-v4.md` Sections 0, 4, 5.1–5.8, 5.11, 5.14, 6, 7 (wins over any discrepancy with `frontend-handoff.md` per Section 0).  
**Allowed Overlap (Section 0 Rule 4):** Once frozen at the Phase 1 Gate, Phase 3 (frontend) may begin against fixtures matching this contract; live backend integration still waits for Phase 2's gate.

---

## 1. Transport, Security & Envelope Contract (Sections 4, 5.5, 5.6)

- **Single Backend Origin:** All API calls go to one Apps Script Web App `/exec` URL (`API_URL`).
- **Methods:**
  - `GET API_URL?op=catalogue` — public read-only catalogue/content/slots/shop state (no credentials).
  - `POST API_URL` with `Content-Type: text/plain;charset=UTF-8` and JSON string body `{ "op": "<operation>", ... }` — all mutations and authenticated reads (avoids CORS preflight).
- **Credentials & Fragments:**
  - Order access link: `/order#o=<order_id>&t=<token>`. The `token` is derived via `HMAC-SHA-256(server_secret, order_id || '||' || token_version)` (base64url, constant-time verified, never stored in Sheet).
  - Checkout recovery fragment: `#r=<request_id>` (128-bit UUID) + `localStorage` fallback wrapped in `try/catch`.
  - **Credentials (`token`, `request_id`) MUST NEVER appear in query strings, logs, analytics, or `Referer` headers.**
- **Pages Security Headers (`_headers`):** `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on order pages, `X-Content-Type-Options: nosniff`, strict CSP (`img-src 'self' data:` — never Google Drive image URLs).
- **Standard JSON Envelope (Always HTTP 200):**
  - Success: `{ "ok": true, "data": { ... } }`
  - Business/Validation Error: `{ "ok": false, "error": { "code": "<ERROR_CODE>", "message": "<human-readable>", "detail": { ... } } }`
  - **Unknown Outcome:** Any non-JSON reply (Apps Script platform error, timeout, network break) is treated by the client as **"unknown outcome → safe idempotent retry"** using the same `request_id`.
- **Internal-Only Staff/Ledger Operations (Section 5.6):** All staff, money, and ledger operations (`record_payment`, `record_refund`, `void_entry`, `confirm_payment`, `override_flag`, `mark_reviewed`, `reject_receipt`, `reinstate`, `committee_cancel`, `mark_collected`, `adjust_stock`, `assign_slot`, `reissue_link`, `reissue_instructions`, `set_pause`, `run_recovery`) are **internal server functions only** and are **NEVER** routed through `doPost`.

---

## 2. Public Buyer Operations (`op`)

### 2.1 `GET ?op=catalogue` *(Phase 1 Live)*
Returns allowlisted public catalogue, collections, active announcements, open slots, size guides, bilingual/trilingual text (`policy_version` + `zh`/`en`/`ms`), and live availability.
- **No write lock, no `SpreadsheetApp.flush()`.** Uses `CacheService.getScriptCache()` for static/snapshot portions while computing live availability (`max(0, physical - reserved - allocated)`) from current effective order states (Sections 5.3, 5.6).
- **Allowlist & Exclusions (Section 5.6):** Returns only `sku_id, item_id, collection_id, name_zh, name_en, variant_label, price_sen, available, description_zh, description_en, materials, size_guide_key, images, sellable`. Never exposes `physical`, `reserved`, `allocated`, `shortage`, holders, notes, internal tabs, or `is_public = false` (including 理事服). Blank/missing price or stock is treated as unavailable (`sellable = false`), never RM0 or unlimited.
- **Policy & Malay (`ms`) Text (Sections 5.9, 6):** Includes top-level `policy_version` and `text` entries (`policy` and `privacy_notice` require `zh`, `en`, and `ms`).
- **`low_stock` (Q2):** Computed client-side from `available <= 5`; `sale_price`, `featured`, and club-site tabs are out of Phase 1 scope.

```json
{
  "ok": true,
  "data": {
    "version": 12,
    "policy_version": "2026-10-a",
    "shop": { "state": "open", "message": null },
    "collections": [
      { "collection_id": "shiguang", "title_zh": "时光", "title_en": "Time", "sort": 1 }
    ],
    "skus": [
      {
        "sku_id": "SG-TEE-M",
        "item_id": "SG-TEE",
        "collection_id": "shiguang",
        "name_zh": "时光衣",
        "name_en": "Time Tee",
        "variant_label": "M",
        "price_sen": 4500,
        "available": 21,
        "sellable": true,
        "description_zh": "...",
        "description_en": "...",
        "materials": "...",
        "size_guide_key": "tee",
        "images": [{ "url": "/photos/<file_id>-1200.jpg", "alt_zh": "...", "alt_en": "..." }]
      }
    ],
    "announcements": [
      { "id": "a1", "title_zh": "...", "title_en": "...", "body_zh": "...", "body_en": "...", "photo": null }
    ],
    "slots": [
      { "slot_id": "S1", "date": "2026-11-06", "start": "18:00", "end": "20:00", "location": "...", "spaces_left": 12, "booking_cutoff": "2026-11-05T18:00:00+08:00" }
    ],
    "size_guides": {
      "tee": [{ "size": "M", "chest_cm": 52, "length_cm": 70, "notes_zh": "", "notes_en": "" }]
    },
    "text": {
      "about": { "zh": "...", "en": "..." },
      "policy": { "zh": "...", "en": "...", "ms": "..." },
      "privacy_notice": { "zh": "...", "en": "...", "ms": "..." }
    }
  }
}
```

---

### 2.2 `POST` `{ "op": "order.create", ... }` *(Phase 1 Live)*
Idempotent checkout under `LockService.getScriptLock()` (`30_000 ms` wait, retry once, else `BUSY`) (Sections 5.1, 5.3, 5.5, 5.6, 5.11).

**Request (`Content-Type: text/plain;charset=UTF-8`):**
```json
{
  "op": "order.create",
  "request_id": "uuid-v4",
  "quoted_version": 12,
  "quoted_total_sen": 9000,
  "lines": [{ "sku_id": "SG-TEE-M", "qty": 2 }],
  "name": "Buyer Name",
  "whatsapp": "012-3456789",
  "email": "buyer@example.com",
  "slot_id": "S1",
  "consent_policy_version": "2026-10-a"
}
```

**Server Sequence:**
1. **Pre-lock:**
   - Validate schema/lengths, aggregate duplicate `sku_id` lines, normalize email (`trim().toLowerCase()`) and Malaysian mobile (`+601x...`; reject international), trim `name`, and compute SHA-256 `fingerprint` over `{ aggregated lines, contact: { name, whatsapp_norm, email_norm }, slot_id }` (**quote fields excluded**).
2. **Under lock:**
   - **Check `request_id` replay first (Section 5.5):** Lookup `request_id` in `Orders`:
     - Found + same `fingerprint` → return original `{ order, token }` even if shop is now closed/paused or order expired.
     - Found + different `fingerprint` → `REQUEST_CONFLICT` (zero writes).
   - Run `Operations` crash recovery for affected SKUs.
   - Evaluate live shop state (`shop_open`, `manual`, `abuse`, `staff_backlog`, `worker_stale`, `integrity` on affected SKUs) → `SHOP_CLOSED` / `SHOP_PAUSED` (public-safe message only; never expose internal pause reasons).
   - Validate `consent_policy_version === current_policy_version` → `INVALID_INPUT` / `PRICE_CHANGED` if mismatched.
   - Enforce server-side contact limits (`max_pending_per_contact` default 2, `max_submitted_per_contact` default 1, `max_units_per_order`, global hourly circuit breaker) → `LIMIT_REACHED`.
   - Bypass cache; validate `sellable(sku)` (rejects 理事服/inactive), fresh `available >= qty` (all-or-nothing) → `UNAVAILABLE`, and slot open/cutoff/capacity → `SLOT_INVALID` / `SLOT_FULL`.
   - Revalidate `quoted_version === current_version` and `server_total_sen === quoted_total_sen` → `PRICE_CHANGED` (using `unit_price_sen` in `detail.lines`) with **zero writes**.
   - Commit: batch-write `OrderLines` (`op_id`), write `Orders` header last (commit point, neutralising formula injection `= + - @`), and log `TransitionLog` (`'' -> pending_payment`, `actor: 'buyer'`, `reason: 'create_order'`).
3. **Response (`ok: true`, outside `ScriptLock`):** Fetches/caches `payment.qr_data_url` from Drive outside `ScriptLock` (Section 5.11), and returns `{ "order": { ... }, "token": "..." }` where `order` has the **exact same shape** as `order.get` (and `lines` are returned from memory without re-reading `OrderLines`).

---

### 2.3 `POST` `{ "op": "order.get", "order_id": "...", "token": "..." }` *(Phase 1 Live)*
Authenticated order read (no write lock, no `flush()`).
- Always executes constant-time HMAC verification and checks link expiry: `now < max(closed_at + 30 days, link_extended_until)` (where a staff reissue extends access by at most 7 days from reissue time and never bypasses anonymisation at `closed_at + 90 days`).
- Returns uniform **`TOKEN_INVALID`** for unknown `order_id`, invalid `token`, or expired/anonymised post-closure access (preventing order enumeration per Section 5.6 / T15).
- Never returns `token`, `request_id`, `fingerprint`, or receipt image data.
- `payment.qr_data_url` is fetched/cached outside `ScriptLock` and includes `instructions_version`.
- `pickup_code` (Q1, Section 5.6): returns the derived 6-digit code for all active states (`awaiting_payment`, `awaiting_verification`, `paid`, `needs_new_slot`, `ready_for_pickup`), and `null` on `expired`/`cancelled`/`collected`.

```json
{
  "ok": true,
  "data": {
    "order": {
      "order_id": "MSH-0042",
      "display_state": "awaiting_payment",
      "created_at": "2026-10-28T06:00:00.000Z",
      "expires_at": "2026-10-30T06:00:00.000Z",
      "total_sen": 9000,
      "amount_due_sen": 9000,
      "refund_owed_sen": 0,
      "lines": [
        { "sku_id": "SG-TEE-M", "name_zh": "时光衣", "name_en": "Time Tee", "variant_label": "M", "qty": 2, "unit_price_sen": 4500 }
      ],
      "slot": { "slot_id": "S1", "date": "2026-11-06", "start": "18:00", "end": "20:00", "location": "..." },
      "payment": {
        "dest_id": "D1",
        "instructions_version": 1,
        "recipient_name": "...",
        "qr_data_url": "data:image/png;base64,...",
        "fallback_details": "...",
        "reference": "MSH-0042"
      },
      "receipt_status": "none",
      "pickup_code": "482910",
      "flags": [],
      "can": { "upload": true, "cancel": true, "request_cancel": false, "reschedule": true }
    }
  }
}
```

---

### 2.4 `POST` `{ "op": "order.cancel", "order_id": "...", "token": "..." }` *(Phase 1 Live)*
- Constant-time HMAC verify (`TOKEN_INVALID` on unknown/bad/expired).
- Allowed only from effective `pending_payment` (`INVALID_STATE` otherwise) (Section 5.2, Section 7).
- Releases stock reservation; if `net_retained > 0`, sets `refund_owed` flag; writes `TransitionLog`.
- **Does NOT set `closed_at` immediately** — cancelled orders remain open for `late_evidence_days` (default 14) per Sections 5.2/5.9 so late receipts/payments can still be recorded.

### 2.5 `POST` `{ "op": "order.requestCancel", "order_id": "...", "token": "..." }` *(Phase 1 Live)*
- Constant-time HMAC verify (`TOKEN_INVALID` on unknown/bad/expired).
- Allowed only from effective `payment_submitted` when `cancel_requested` is not already set (`INVALID_STATE` otherwise) (Section 5.2, Section 7).
- Sets `cancel_requested` flag (no status/stock change); writes `TransitionLog`.

### 2.6 `POST` `{ "op": "order.reschedule", "order_id": "...", "token": "...", "slot_id": "..." }` *(Contract Frozen in Phase 1; Full Slot-Edit Workflow in Phase 2)*
- Constant-time HMAC verify (`TOKEN_INVALID` on unknown/bad/expired).
- Allowed from effective `pending_payment`, `payment_submitted`, `paid` (`INVALID_STATE` on final states) while `now < current_slot.cutoff && now < target_slot.cutoff` (unless `needs_new_slot` is set, in which case any open slot with capacity is allowed) (Section 5.8).

### 2.7 `POST` `{ "op": "order.uploadReceipt", "order_id": "...", "token": "...", "mime_type": "...", "file_base64": "..." }` *(Contract Frozen in Phase 1; Phase 1 Stub / Implemented in Phase 2)*
- Constant-time HMAC verify (`TOKEN_INVALID` on unknown/bad/expired).
- **Phase 1 behavior:** Authenticates the order first (`TOKEN_INVALID` on failure), then returns `INVALID_STATE` (`"Receipt upload pipeline is scheduled for Phase 2 integration"`).
- **Phase 2 behavior:** 3-step flow (lock `UploadLog` `prepared` → Drive write outside lock → lock revalidate `effective_status` with fresh `now` and commit); includes Phase 0 C3 mandatory receipt error-code logging (Section 5.2, 5.9). Never refused for checkout caps (Section 5.6).

### 2.8 `POST` `{ "op": "order.find", "contact": "..." }` *(Contract Frozen in Phase 1; Email Dispatch Implemented in Phase 2)*
- Accepts email or Malaysian WhatsApp. Always returns identical generic success message; if matched, enqueues existing link (never rotates `token`, max 3/order/day) (Sections 5.6, 5.10).

---

## 3. Server-Driven `display_state` & `can.*` Rules (Sections 5.2, 5.4, 5.8)

| `display_state` | Server Condition (`effective_status(order, now)` + money/slot) |
|---|---|
| `awaiting_payment` | Effective `pending_payment` |
| `awaiting_verification` | Effective `payment_submitted` |
| `needs_new_slot` | Effective `paid` AND `needs_new_slot` flag (or slot cancelled/version mismatch) |
| `ready_for_pickup` | Effective `paid` AND no `needs_new_slot` AND slot open, not past, `slot_version_booked === slot.version` |
| `paid` | Effective `paid` (when not `needs_new_slot` and not `ready_for_pickup`) |
| `collected` | Effective `collected` |
| `refund_pending` | Effective `cancelled` or `expired` AND `refund_owed > 0` |
| `refunded` | Effective `cancelled` or `expired` AND `refunded > 0` AND `net_retained === 0` AND `refund_owed === 0` |
| `expired` | Effective `expired` (when not `refund_pending`/`refunded`) |
| `cancelled` | Effective `cancelled` (when not `refund_pending`/`refunded`) |

**`can.*` Booleans (Server-Computed):**
- `can.upload`: `!closed AND (effective ∈ {pending_payment, payment_submitted} OR (effective ∈ {expired, cancelled} within late_evidence_days)) AND upload_count < max_uploads_per_order`
- `can.cancel`: `!closed AND effective === pending_payment`
- `can.request_cancel`: `!closed AND effective === payment_submitted AND !flags.includes('cancel_requested')`
- `can.reschedule`: `!closed AND effective ∈ {pending_payment, payment_submitted, paid} AND (needs_new_slot OR now < current_slot.cutoff)`

---

## 4. Error Code Registry (Sections 4, 5.5, 5.6, 5.11)

| Code | When Returned | `detail` Shape |
|---|---|---|
| `SHOP_CLOSED` | `shop_open === false` on `order.create` | `{}` |
| `SHOP_PAUSED` | Live pause set non-empty (public-safe message only; internal reasons kept in `Health`) | `{}` |
| `PRICE_CHANGED` | `quoted_version` or `quoted_total_sen` mismatch on `order.create` | `{ "version": 13, "total_sen": 9500, "lines": [{ "sku_id": "...", "unit_price_sen": 4500, "qty": 2 }] }` |
| `REQUEST_CONFLICT` | Existing `request_id` with different `fingerprint` | `{}` |
| `UNAVAILABLE` | One or more SKUs non-sellable or insufficient fresh `available` | `{ "lines": [{ "sku_id": "...", "available": 0 }] }` |
| `INVALID_INPUT` | Bad format, non-Malaysian WhatsApp, invalid qty, missing/stale consent, 理事服 | `{ "fields": { "whatsapp": "..." } }` |
| `INVALID_STATE` | Disallowed state transition (e.g., `order.cancel` outside `pending_payment`, `order.requestCancel` outside `payment_submitted`, `order.reschedule` on final states) | `{ "display_state": "..." }` |
| `LIMIT_REACHED` | Contact open-order cap, order unit cap, or global hourly cap | `{ "limit": "..." }` |
| `SLOT_FULL` | Target slot at capacity | `{ "slot_id": "..." }` |
| `SLOT_INVALID` | Missing/cancelled slot or past booking cutoff | `{ "slot_id": "..." }` |
| `TOKEN_INVALID` | Uniform response for unknown `order_id`, invalid `token`, or expired/anonymised post-closure access | `{}` |
| `UNKNOWN_OP` | Unsupported `op` or invalid HTTP method for operation | `{}` |
| `FILE_REJECTED` | Bad MIME (e.g. HEIC) or exceeds size cap *(Phase 2)* | `{ "reason": "..." }` |
| `UPLOAD_LIMIT` | Per-order upload cap reached *(Phase 2)* | `{ "max": 3 }` |
| `BUSY` | `ScriptLock` acquisition failed after 30 s + 1 retry | `{}` |
| `INTERNAL` | Unexpected internal error (sanitized; never leaks secrets) | `{}` |
