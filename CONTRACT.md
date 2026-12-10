CSV Music Club Store — Backend API & Domain Contract

Status: FROZEN — Phase 1 Gate Passed (2 December 2026)

Amended: v4.2-W1 (bundles), 7 December 2026

Authority: handoff-v4.md Sections 0, 4, 5.1–5.8, 5.11, 5.14, 6, 7 (wins over any discrepancy with frontend-handoff.md per Section 0), and CSV Store v4.2 Plan v1.1.

Allowed Overlap (Section 0 Rule 4): Once frozen, frontend work may begin against fixtures matching this contract; live backend integration still waits for the backend gate.

1. Transport, Security & Envelope Contract (Sections 4, 5.5, 5.6)

Single Backend Origin: All buyer API calls go to one Apps Script Web App /exec URL (API_URL).

Methods:

GET API_URL?op=catalogue — public read-only catalogue/content/slots/shop state (no credentials).

POST API_URL with Content-Type: text/plain;charset=UTF-8 and JSON string body { "op": "<operation>", ... } — all mutations and authenticated reads (avoids CORS preflight).

Credentials & Fragments:

Order access link: /order#o=<order_id>&t=<token>. The token is derived via HMAC-SHA-256(server_secret, order_id || '||' || token_version) (base64url, constant-time verified, never stored in Sheet).

Checkout recovery fragment: #r=<request_id> (128-bit UUID) + localStorage fallback wrapped in try/catch.

Credentials (token, request_id) MUST NEVER appear in query strings, logs, analytics, or Referer headers.

Pages Security Headers (_headers): Referrer-Policy: no-referrer, Cache-Control: no-store on order pages, X-Content-Type-Options: nosniff, strict CSP (img-src 'self' data: — never Google Drive image URLs).

Standard JSON Envelope (Always HTTP 200):

Success: { "ok": true, "data": { ... } }

Business/Validation Error: { "ok": false, "error": { "code": "<ERROR_CODE>", "message": "<human-readable>", "detail": { ... } } }

Unknown Outcome: Any non-JSON reply (Apps Script platform error, timeout, network break) is treated by the client as "unknown outcome → safe idempotent retry" using the same request_id.

Internal-Only Staff/Ledger Operations (Section 5.6): All staff, money, and ledger operations (record_payment, record_refund, void_entry, confirm_payment, override_flag, mark_reviewed, reject_receipt, reinstate, committee_cancel, mark_collected, adjust_stock, assign_slot, reissue_link, reissue_instructions, set_pause, run_recovery) are internal server functions only and are NEVER routed through buyer doPost ops.

(Planned W2 Amendment: staff operations from /admin will be introduced via a separate admin.* namespace gated by a constant-time proxy_secret in the POST body + UNAUTHORIZED_PROXY, and an optional second deployment evaluated in W0; formally amended at W2.)

2. Public Buyer Operations (op)

2.1 GET ?op=catalogue (Phase 1 Live; Amended v4.2-W1)

Returns allowlisted public catalogue, collections, bundles, active announcements, open slots, size guides, bilingual/trilingual text (policy_version + zh/en/ms), and live availability.

No write lock, no SpreadsheetApp.flush(). Uses CacheService.getScriptCache() for static/snapshot portions (including the static part of bundles[]) while computing live availability (max(0, physical - reserved - allocated)) for skus[], bundle options[], and bundle available from current effective order states (Sections 5.3, 5.6).

version: Increments when catalogue, slots, or Bundles/BundleComponents are published; quoted_version therefore covers bundle edits.

Allowlist & Exclusions (Section 5.6):

skus[]: returns only sku_id, item_id, collection_id, name_zh, name_en, variant_label, price_sen, available, description_zh, description_en, materials, size_guide_key, images, sellable. Never exposes physical, reserved, allocated, shortage, holders, notes, internal tabs, or is_public = false (including 理事服). Blank/missing price or stock is treated as unavailable (sellable = false), never RM0 or unlimited.

bundles[]: returns only bundle_id, name_zh, name_en, description_zh, description_en, sort, price_sen, min_retail_sen, savings_sen, sellable, available, components[]; each component has component_index, item_id, label_zh, label_en, options[]; each option has sku_id, variant_label, unit_price_sen, available. Never expose Sheet notes, internal tabs, or components referencing is_public = false items.

Bundle Definitions (v4.2-W1):

min_retail_sen = $\sum$ over components of the lowest unit_price_sen among that component's sellable options. savings_sen = min_retail_sen - price_sen (a guaranteed lower bound; the exact value for a chosen combination is returned on the order).

sellable (omission rule): a bundle is sellable iff bundle is active $\land$ every component has $\ge 1$ sellable option $\land$ no component references a non-public item (including 理事服) or inactive collection. Inactive bundles or bundles referencing any non-public item / inactive collection are always omitted from GET ?op=catalogue.

available (bundle): for each distinct item_id appearing in $k$ components, $\sum \text{available}$ over its sellable options $\ge k$.

No low-stock tag on bundles in W1. Bundle imagery is derived by the frontend from the component SKUs' images; there is no bundle:<id> Photos target.

Policy & Malay (ms) Text (Sections 5.9, 6): Includes top-level policy_version and text entries (policy and privacy_notice require zh, en, and ms).

low_stock (Q2): Computed client-side for SKUs from available <= 5; sale_price, featured, and club-site tabs are out of scope.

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
    "bundles": [
      {
        "bundle_id": "BND-01",
        "name_zh": "...",
        "name_en": "Tee + Tote",
        "description_zh": "...",
        "description_en": "...",
        "sort": 1,
        "price_sen": 6000,
        "min_retail_sen": 7000,
        "savings_sen": 1000,
        "sellable": true,
        "available": true,
        "components": [
          {
            "component_index": 1,
            "item_id": "SG-TEE",
            "label_zh": "...",
            "label_en": "Shirt 1",
            "options": [
              { "sku_id": "SG-TEE-M", "variant_label": "M", "unit_price_sen": 4500, "available": 1 },
              { "sku_id": "SG-TEE-L", "variant_label": "L", "unit_price_sen": 4500, "available": 4 }
            ]
          },
          {
            "component_index": 2,
            "item_id": "SG-TOTE",
            "label_zh": "...",
            "label_en": "Tote",
            "options": [
              { "sku_id": "SG-TOTE-01", "variant_label": "", "unit_price_sen": 2500, "available": 97 }
            ]
          }
        ]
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


2.2 POST { "op": "order.create", ... } (Phase 1 Live; Amended v4.2-W1)

Idempotent checkout under LockService.getScriptLock() (30_000 ms wait, retry once, else BUSY) (Sections 5.1, 5.3, 5.5, 5.6, 5.11).

Request (Content-Type: text/plain;charset=UTF-8):

lines[] is a union. An entry with no type is a standalone SKU line exactly as before. One bundle entry = one bundle instance (qty is implicitly 1; three bundles = three entries).

{
  "op": "order.create",
  "request_id": "uuid-v4",
  "quoted_version": 12,
  "quoted_total_sen": 9000,
  "lines": [
    { "sku_id": "SG-FAN-01", "qty": 2 },
    {
      "type": "bundle",
      "bundle_id": "BND-01",
      "components": [
        { "component_index": 1, "sku_id": "SG-TEE-M" },
        { "component_index": 2, "sku_id": "SG-TOTE-01" }
      ]
    }
  ],
  "name": "Buyer Name",
  "whatsapp": "012-3456789",
  "email": "buyer@example.com",
  "slot_id": "S1",
  "consent_policy_version": "2026-10-a"
}


Server Sequence:

Pre-lock (strictly structural):

Validate schema/lengths, field types, non-empty components, unique positive integer component_index, and string sku_id (do not reject bundle_id existence or component-list matching against a cached snapshot pre-lock). Malformed or tampered bundle entries return INVALID_INPUT with detail.fields (e.g. "lines[1].components": "...").

Aggregate duplicate standalone sku_id lines, normalize email (trim().toLowerCase()) and Malaysian mobile (+601x...; reject international), trim name, and compute SHA-256 fingerprint over { aggregated standalone lines, bundle instances as (bundle_id, [(component_index, sku_id)] ordered by component_index) sorted canonically, contact: { name, whatsapp_norm, email_norm }, slot_id } (quote fields excluded).

Under lock (unchanged order of checks):

Check request_id replay first (Section 5.5): Lookup request_id in Orders:

Found + same fingerprint → return original { order, token } even if shop is now closed/paused or order expired.

Found + different fingerprint → REQUEST_CONFLICT (zero writes).

Run Operations crash recovery for affected SKUs.

Evaluate live shop state (shop_open, manual, abuse, staff_backlog, worker_stale, integrity on affected SKUs) → SHOP_CLOSED / SHOP_PAUSED (public-safe message only; never expose internal pause reasons).

Validate consent_policy_version === current_policy_version → INVALID_INPUT / PRICE_CHANGED if mismatched.

Enforce server-side contact and unit caps (max_pending_per_contact default 2, max_submitted_per_contact default 1, max_units_per_order, aggregated per-SKU caps, global hourly circuit breaker) → LIMIT_REACHED. Every bundle component counts as 1 unit toward caps.

Bypass cache; validate against the fresh current snapshot:

For each bundle instance: verify bundle_id exists, is active and sellable, every component_index of the bundle is present exactly once, and each sku_id is a sellable option of its component → UNAVAILABLE (or INVALID_INPUT for structural mismatch).

Aggregate required quantity by sku_id across the whole order (standalone lines + all bundle instances' components; two components on the same SKU require available >= 2). Validate sellable(sku) (rejects 理事服/inactive) and fresh available >= aggregated_qty (all-or-nothing) → UNAVAILABLE.

Validate slot open/cutoff/capacity → SLOT_INVALID / SLOT_FULL.

Revalidate quoted_version === current_version and server_total_sen === quoted_total_sen where server_total_sen = $\sum$ standalone unit_price_sen * qty + $\sum$ bundle price_sen → PRICE_CHANGED with zero writes; reconfirm reuses the same request_id (T70).

Assign deterministic bundle_instance_id: "<order_id>-B<n>", where n is the 1-based position of the instance after canonical sorting (so replays return identical IDs).

Commit: batch-write OrderLines (op_id) — one row per standalone line and one row per bundle component (with bundle_id, bundle_instance_id, component_index, and allocated unit_price_sen) — then write Orders header last (commit point, neutralising formula injection = + - @), and log TransitionLog ('' -> pending_payment, actor: 'buyer', reason: 'create_order').

Response (ok: true, outside ScriptLock): Fetches/caches payment.qr_data_url from Drive outside ScriptLock (Section 5.11), and returns { "order": { ... }, "token": "..." } where order has the exact same shape as order.get (and lines are returned from memory without re-reading OrderLines).

2.3 POST { "op": "order.get", "order_id": "...", "token": "..." } (Phase 1 Live; Amended v4.2-W1)

Authenticated order read (no write lock, no flush()).

Always executes constant-time HMAC verification and checks link expiry: now < max(closed_at + 30 days, link_extended_until) (where a staff reissue extends access by at most 7 days from reissue time and never bypasses anonymisation at closed_at + 90 days).

Returns uniform TOKEN_INVALID for unknown order_id, invalid token, or expired/anonymised post-closure access (preventing order enumeration per Section 5.6 / T15).

Never returns token, request_id, fingerprint, or receipt image data.

payment.qr_data_url is fetched/cached outside ScriptLock and includes instructions_version.

pickup_code (Q1, Section 5.6): returns the derived 6-digit code for all active states (awaiting_payment, awaiting_verification, paid, needs_new_slot, ready_for_pickup), and null on expired/cancelled/collected.

lines[] (v4.2-W1): includes bundle_id (string or null), bundle_instance_id (string or null), component_index (integer or null). For bundle components, qty is 1 and unit_price_sen is the allocated price.

bundles[] (v4.2-W1): empty array [] when none; one entry per instance with bundle_instance_id, bundle_id, name_zh, name_en, price_sen, retail_sen, savings_sen where retail_sen = $\sum$ retail of the chosen SKUs at the snapshot version and savings_sen = retail_sen - price_sen (exact for the chosen combination). The order page groups lines under their bundle and shows the bundle price, not the allocated line prices.

{
  "ok": true,
  "data": {
    "order": {
      "order_id": "MSH-0042",
      "display_state": "awaiting_payment",
      "created_at": "2026-10-28T06:00:00.000Z",
      "expires_at": "2026-10-30T06:00:00.000Z",
      "total_sen": 6000,
      "amount_due_sen": 6000,
      "refund_owed_sen": 0,
      "lines": [
        {
          "sku_id": "SG-TEE-M",
          "name_zh": "时光衣",
          "name_en": "Time Tee",
          "variant_label": "M",
          "qty": 1,
          "unit_price_sen": 3857,
          "bundle_id": "BND-01",
          "bundle_instance_id": "MSH-0042-B1",
          "component_index": 1
        },
        {
          "sku_id": "SG-TOTE-01",
          "name_zh": "...",
          "name_en": "Tote",
          "variant_label": "",
          "qty": 1,
          "unit_price_sen": 2143,
          "bundle_id": "BND-01",
          "bundle_instance_id": "MSH-0042-B1",
          "component_index": 2
        }
      ],
      "bundles": [
        {
          "bundle_instance_id": "MSH-0042-B1",
          "bundle_id": "BND-01",
          "name_zh": "...",
          "name_en": "Tee + Tote",
          "price_sen": 6000,
          "retail_sen": 7000,
          "savings_sen": 1000
        }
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


Bundle Price Allocation Rule (v4.2-W1): At the snapshot version, each component's allocated price is:


$$\text{allocated}_i = \left\lfloor \text{price\_sen} \times \frac{\text{retail}_i}{\sum_j \text{retail}_j} \right\rfloor$$


Any rounding remainder ($\text{price\_sen} - \sum_i \text{allocated}_i$) goes to the last component in order (component_index, sku_id) so $\sum_i \text{allocated}_i = \text{price\_sen}$ exactly (T68). Prices are positive by publish validation, so $\sum_j \text{retail}_j \ne 0$.

2.4 POST { "op": "order.cancel", "order_id": "...", "token": "..." } (Phase 1 Live)

Constant-time HMAC verify (TOKEN_INVALID on unknown/bad/expired).

Allowed only from effective pending_payment (INVALID_STATE otherwise) (Section 5.2, Section 7).

Releases stock reservation for all standalone and bundle component lines; if net_retained > 0, sets refund_owed flag; writes TransitionLog.

Does NOT set closed_at immediately — cancelled orders remain open for late_evidence_days (default 14) per Sections 5.2/5.9 so late receipts/payments can still be recorded.

2.5 POST { "op": "order.requestCancel", "order_id": "...", "token": "..." } (Phase 1 Live)

Constant-time HMAC verify (TOKEN_INVALID on unknown/bad/expired).

Allowed only from effective payment_submitted when cancel_requested is not already set (INVALID_STATE otherwise) (Section 5.2, Section 7).

Sets cancel_requested flag (no status/stock change); writes TransitionLog.

2.6 POST { "op": "order.reschedule", "order_id": "...", "token": "...", "slot_id": "..." } (Contract Frozen in Phase 1; Full Slot-Edit Workflow in Phase 2)

Constant-time HMAC verify (TOKEN_INVALID on unknown/bad/expired).

Allowed from effective pending_payment, payment_submitted, paid (INVALID_STATE on final states) while now < current_slot.cutoff && now < target_slot.cutoff (unless needs_new_slot is set, in which case any open slot with capacity is allowed) (Section 5.8).

2.7 POST { "op": "order.uploadReceipt", "order_id": "...", "token": "...", "mime_type": "...", "file_base64": "..." } (Contract Frozen in Phase 1; Phase 1 Stub / Implemented in Phase 2)

Constant-time HMAC verify (TOKEN_INVALID on unknown/bad/expired).

Phase 1 behavior: Authenticates the order first (TOKEN_INVALID on failure), then returns INVALID_STATE ("Receipt upload pipeline is scheduled for Phase 2 integration").

Phase 2 behavior: 3-step flow (lock UploadLog prepared → Drive write outside lock → lock revalidate effective_status with fresh now and commit); includes Phase 0 C3 mandatory receipt error-code logging (Section 5.2, 5.9). Never refused for checkout caps (Section 5.6).

2.8 POST { "op": "order.find", "contact": "..." } (Contract Frozen in Phase 1; Email Dispatch Implemented in Phase 2)

Accepts email or Malaysian WhatsApp. Always returns identical generic success message; if matched, enqueues existing link (never rotates token, max 3/order/day) (Sections 5.6, 5.10).

3. Server-Driven display_state & can.* Rules (Sections 5.2, 5.4, 5.8)

display_state

Server Condition (effective_status(order, now) + money/slot)

awaiting_payment

Effective pending_payment

awaiting_verification

Effective payment_submitted

needs_new_slot

Effective paid AND needs_new_slot flag (or slot cancelled/version mismatch)

ready_for_pickup

Effective paid AND no needs_new_slot AND slot open, not past, slot_version_booked === slot.version

paid

Effective paid (when not needs_new_slot and not ready_for_pickup)

collected

Effective collected

refund_pending

Effective cancelled or expired AND refund_owed > 0

refunded

Effective cancelled or expired AND refunded > 0 AND net_retained === 0 AND refund_owed === 0

expired

Effective expired (when not refund_pending/refunded)

cancelled

Effective cancelled (when not refund_pending/refunded)

can.* Booleans (Server-Computed):

can.upload: !closed AND (effective ∈ {pending_payment, payment_submitted} OR (effective ∈ {expired, cancelled} within late_evidence_days)) AND upload_count < max_uploads_per_order

can.cancel: !closed AND effective === pending_payment

can.request_cancel: !closed AND effective === payment_submitted AND !flags.includes('cancel_requested')

can.reschedule: !closed AND effective ∈ {pending_payment, payment_submitted, paid} AND (needs_new_slot OR now < current_slot.cutoff)

4. Error Code Registry (Sections 4, 5.5, 5.6, 5.11; Amended v4.2-W1)

Code

When Returned

detail Shape

SHOP_CLOSED

shop_open === false on order.create

{}

SHOP_PAUSED

Live pause set non-empty (public-safe message only; internal reasons kept in Health)

{}

PRICE_CHANGED

quoted_version or quoted_total_sen mismatch on order.create

{ "version": 13, "total_sen": 9500, "lines": [{ "sku_id": "...", "unit_price_sen": 4500, "qty": 2 }], "bundles": [{ "bundle_id": "...", "price_sen": 6000, "savings_sen": 1000 }] } (optional bundles)

REQUEST_CONFLICT

Existing request_id with different fingerprint

{}

UNAVAILABLE

One or more SKUs/bundles non-sellable or insufficient fresh available

{ "lines": [{ "sku_id": "...", "available": 0 }], "bundles": [{ "bundle_id": "...", "bundle_instance_id": null, "reason": "inactive" | "unavailable" }] } (optional bundles)

INVALID_INPUT

Bad format, non-Malaysian WhatsApp, invalid qty, missing/stale consent, 理事服, malformed/tampered bundle entries

{ "fields": { "whatsapp": "...", "lines[1].components": "..." } }

INVALID_STATE

Disallowed state transition (e.g., order.cancel outside pending_payment, order.requestCancel outside payment_submitted, order.reschedule on final states)

{ "display_state": "..." }

LIMIT_REACHED

Contact open-order cap, order unit cap, or global hourly cap

{ "limit": "..." }

SLOT_FULL

Target slot at capacity

{ "slot_id": "..." }

SLOT_INVALID

Missing/cancelled slot or past booking cutoff

{ "slot_id": "..." }

TOKEN_INVALID

Uniform response for unknown order_id, invalid token, or expired/anonymised post-closure access

{}

UNKNOWN_OP

Unsupported op or invalid HTTP method for operation

{}

FILE_REJECTED

Bad MIME (e.g. HEIC) or exceeds size cap (Phase 2)

{ "reason": "..." }

UPLOAD_LIMIT

Per-order upload cap reached (Phase 2)

{ "max": 3 }

BUSY

ScriptLock acquisition failed after 30 s + 1 retry

{}

INTERNAL

Unexpected internal error (sanitized; never leaks secrets)

{}