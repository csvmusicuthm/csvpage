# CSV Music Club Store — Backend API & Domain Contract

**Status:** `FROZEN — Phase 1 Gate Passed (2 December 2026); Amended v4.2-W1 (Bundles) + v4.2-W1.1 (Banners/Archival) + v4.2-W2A (Admin Proxy Namespace)`  
**Amended:** `v4.2-W1 (bundles)` — frozen 10 Dec 2026; `v4.2-W1.1` in-place addendum (`schema_version = 2`, v1.2 D33); `v4.2-W2A` (`admin.*` proxy-authenticated namespace, v1.1 §2/§4 & v1.2 §6.3).  
**Authority:** `handoff-v4.md` Sections 0, 4, 5.1–5.8, 5.11, 5.13, 5.14, 6, 7 (wins over any discrepancy with `frontend-handoff.md` per Section 0), `CSV Store v4.2 Plan v1.1.md`, and `CSV Store v4.2 Plan v1.2.md`.  
**Allowed Overlap (Section 0 Rule 4):** Once frozen, frontend work may begin against fixtures matching this contract; live backend integration still waits for the backend gate.

---

## 1. Transport, Security & Envelope Contract (Sections 4, 5.5, 5.6)

- **Single Backend Origin:** All buyer API calls go to one Apps Script Web App `/exec` URL (`API_URL`).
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
- **Internal-Only Staff/Ledger Operations (Section 5.6):** Buyer `doPost` operations never expose staff, money, or ledger actions. Staff operations from `/admin` use the separate `admin.*` namespace (§2.9) proxied exclusively through Cloudflare Pages Functions (`/api/admin/*`) and gated by constant-time `proxy_secret` verification in the POST JSON body (`UNAUTHORIZED_PROXY` on missing/invalid secret).

---

## 2. Public Buyer Operations (`op`)

### 2.1 `GET ?op=catalogue` *(Phase 1 Live; Amended v4.2-W1)*

Returns allowlisted public catalogue, collections, bundles, active announcements, open slots, size guides, bilingual/trilingual text (`policy_version` + `zh`/`en`/`ms`), and live availability.

- **No write lock, no `SpreadsheetApp.flush()`.** Uses two-tier `CacheService.getScriptCache()` (60 s TTL for both the static snapshot portion — including the static part of `bundles[]` — and the full serialized response envelope), with a **95 KB UTF-8 byte guard (`CATALOGUE_CACHE_MAX_BYTES_ = 95000`)** so payloads approaching Apps Script's 100 KB cache limit skip caching cleanly without error. Full-cache hits return without opening the spreadsheet (lazy sheet initialization); cache misses compute live availability (`max(0, physical - reserved - allocated)`) for `skus[]`, bundle `options[]`, and bundle `available` from current effective order states (Sections 5.3, 5.6). Every stock, order, slot, config, or publish mutation invalidates the full response cache (`invalidateCatalogueResponseCache_()`), and checkout always bypasses cache under `ScriptLock`.
- **`version`:** Increments when catalogue, slots, or `Bundles`/`BundleComponents` are published; `quoted_version` therefore covers bundle edits.
- **Allowlist & Exclusions (Section 5.6):**
  - `skus[]`: returns only `sku_id, item_id, collection_id, name_zh, name_en, variant_label, price_sen, available, description_zh, description_en, materials, size_guide_key, images, sellable`. Never exposes `physical`, `reserved`, `allocated`, `shortage`, holders, notes, internal tabs, or `is_public = false` (including 理事服). Blank/missing price or stock is treated as unavailable (`sellable = false`), never RM0 or unlimited.
  - `bundles[]`: returns only `bundle_id, name_zh, name_en, description_zh, description_en, sort, price_sen, min_retail_sen, savings_sen, sellable, available, components[]`; each component has `component_index, item_id, label_zh, label_en, options[]`; each option has `sku_id, variant_label, unit_price_sen, available`. Never exposes Sheet notes, internal tabs, or components referencing `is_public = false` items.
- **Bundle Definitions (v4.2-W1 + W1.1 Archival Rule):**
  - **Publish validation (§5.7, T78(c)):** each bundle has `>= 2` components; `(bundle_id, component_index)` is unique starting at `1` with no gaps; no orphan `BundleComponents` rows; `price_sen` is a positive integer; bilingual names present; 理事服 items are **never** bundleable (even on inactive rows). For **active** bundles (`Bundles.active = TRUE`), every `component_item_id` must be `is_public`, in an active collection, have `>= 1` sellable variant, and satisfy `price_sen <= min_retail_sen` (guaranteeing `savings_sen >= 0`). For **inactive** bundles (`Bundles.active = FALSE`), `publishSnapshot_` skips active-sellability checks on archived/non-public (non-理事服) items so archived drops and smoke-test bundles never block future publishes (v1.2 D32). Invalid rows keep the previous snapshot live and appear in `Health` with tab/row.
  - `min_retail_sen` = sum over components of the lowest `unit_price_sen` among that component's sellable options. `savings_sen = min_retail_sen - price_sen` (a guaranteed lower bound; the exact value for a chosen combination is returned on the order).
  - `sellable` (omission rule): a bundle is sellable iff `bundle.active` AND every component has `>= 1` sellable option AND no component references a non-public item (including 理事服) or inactive collection. Inactive bundles or bundles referencing any non-public item / inactive collection are always omitted from `GET ?op=catalogue`.
  - `available` (bundle): for each distinct `item_id` appearing in `k` components, `sum(available)` over its sellable options `>= k`.
  - No low-stock tag on bundles in W1. Bundle imagery is derived by the frontend from the component SKUs' images; there is no `bundle:<id>` `Photos` target.
- **Banner Slots, Size-Guide Photos & Manifest Embedding (v4.2-W1.1, D34/D35/D42, T78):**
  - Valid `Photos.target` patterns: `sku:<id>`, `collection:<id>`, `announcement:<id>`, `hero:home:<slide_id>` (unbounded slides ordered deterministically by `<slide_id>`), and `sizeguide:<guide_key>`.
  - Banner targets (`hero:home:<slide_id>`, `collection:<id>`) use `sort = 1` (desktop) and `sort = 2` (phone). Valid `focal_point`: `top-left | top | top-right | left | center | right | bottom-left | bottom | bottom-right` (default `center`). Valid `scrim_tone`: `light | dark | none` (default `dark`).
  - **Hard rejection (`T78(a)`):** invalid `target`, `focal_point`, `scrim_tone`, banner `sort` not in `{1, 2}`, or duplicate approved `(target, sort)` keeps the previous snapshot live and lists tab/row in `Health`.
  - **Graceful half-pair fallback (`T78(b)`):** an incomplete banner pair (only desktop or only phone published & approved) does **not** block publish; the incomplete slot/slide is omitted from `hero_slides[]` / `collection_banners{}` (frontend renders hardcoded default art) and upserts `Health` `alert_key = banner_incomplete:<target>`, clearing automatically once the second file publishes or both files are unapproved.
  - **Additive catalogue fields:** `hero_slides[]` (`{ slide_id, target, desktop, phone }`), `collection_banners{}` (`{ "<collection_id>": { collection_id, target, desktop, phone } }`), and `size_guide_images{}` (`{ "<guide_key>": [{ file_id, url, alt_zh, alt_en, widths, formats }] }`) — keeping `data.size_guides[guide_key]` an **Array** of measurement rows. Each banner `desktop`/`phone` embeds `{ file_id, url, alt_zh, alt_en, focal_point, scrim_tone, widths, formats, edge_color }` from `/photos-manifest.json` (`Cache-Control: no-cache`, outside `/photos/*`).
- **Policy & Malay (`ms`) Text (Sections 5.9, 6):** Includes top-level `policy_version` and `text` entries (`policy` and `privacy_notice` require `zh`, `en`, and `ms`).
- **`low_stock` (Q2):** Computed client-side for SKUs from `available <= 5`; `sale_price`, `featured`, and club-site tabs are out of scope.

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
```

---

### 2.2 `POST` `{ "op": "order.create", ... }` *(Phase 1 Live; Amended v4.2-W1)*

Idempotent checkout under `LockService.getScriptLock()` (`30_000 ms` wait, retry once, else `BUSY`) (Sections 5.1, 5.3, 5.5, 5.6, 5.11).

**Request (`Content-Type: text/plain;charset=UTF-8`):**  
`lines[]` is a union. An entry with no `type` is a standalone SKU line exactly as before. One bundle entry = one bundle instance (`qty` is implicitly `1`; three bundles = three entries).

```json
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
```

**Server Sequence:**

- **Pre-lock (strictly structural):**
  1. Validate schema/lengths, field types, non-empty `components`, unique positive integer `component_index`, and string `sku_id` (do not reject `bundle_id` existence or component-list matching against a cached snapshot pre-lock). Malformed or tampered bundle entries return `INVALID_INPUT` with `detail.fields` (e.g. `"lines[1].components": "..."`).
  2. Aggregate duplicate standalone `sku_id` lines, normalize email (`trim().toLowerCase()`) and Malaysian mobile (`+601x...`; reject international), trim name, and compute SHA-256 fingerprint over `{ aggregated standalone lines, bundle instances as (bundle_id, [(component_index, sku_id)] ordered by component_index) sorted canonically, contact: { name, whatsapp_norm, email_norm }, slot_id }` (quote fields excluded).
- **Under lock (unchanged order of checks):**
  1. **Check `request_id` replay first (Section 5.5):** Lookup `request_id` in `Orders`:
     - Found + same fingerprint → return original `{ order, token }` even if shop is now closed/paused or order expired.
     - Found + different fingerprint → `REQUEST_CONFLICT` (zero writes).
  2. Run `Operations` crash recovery for affected SKUs.
  3. Evaluate live shop state (`shop_open`, `manual`, `abuse`, `staff_backlog`, `worker_stale`, `integrity` on affected SKUs) → `SHOP_CLOSED` / `SHOP_PAUSED` (public-safe message only; never expose internal pause reasons).
  4. Validate `consent_policy_version === current_policy_version` → `INVALID_INPUT` / `PRICE_CHANGED` if mismatched.
  5. Enforce server-side contact and unit caps (`max_pending_per_contact` default 2, `max_submitted_per_contact` default 1, `max_units_per_order`, aggregated per-SKU caps, global hourly circuit breaker) → `LIMIT_REACHED`. Every bundle component counts as 1 unit toward caps.
  6. **Bypass cache; validate against the fresh current snapshot:**
     - For each bundle instance: verify `bundle_id` exists, is active and sellable, every `component_index` of the bundle is present exactly once, and each `sku_id` is a sellable option of its component → `UNAVAILABLE` (or `INVALID_INPUT` for structural mismatch).
     - Aggregate required quantity by `sku_id` across the whole order (standalone lines + all bundle instances' components; two components on the same SKU require `available >= 2`). Validate `sellable(sku)` (rejects 理事服/inactive) and fresh `available >= aggregated_qty` (all-or-nothing) → `UNAVAILABLE`.
  7. Validate slot open/cutoff/capacity → `SLOT_INVALID` / `SLOT_FULL`.
  8. Revalidate `quoted_version === current_version` and `server_total_sen === quoted_total_sen` where `server_total_sen = sum(standalone unit_price_sen * qty) + sum(bundle price_sen)` → `PRICE_CHANGED` with zero writes; reconfirm reuses the same `request_id` (T70).
  9. Assign deterministic `bundle_instance_id`: `"<order_id>-B<n>"`, where `n` is the 1-based position of the instance after canonical sorting (so replays return identical IDs).
  10. **Commit:** batch-write `OrderLines` (`op_id`) — one row per standalone line and one row per bundle component (with `bundle_id`, `bundle_instance_id`, `component_index`, and allocated `unit_price_sen`) — then write `Orders` header last (commit point, neutralising formula injection `= + - @`), log `TransitionLog` (`'' -> pending_payment`, `actor: 'buyer'`, `reason: 'create_order'`), and call `invalidateCatalogueResponseCache_()`.
- **Response (`ok: true`, outside `ScriptLock`):** Fetches/caches `payment.qr_data_url` from Drive outside `ScriptLock` (Section 5.11), and returns `{ "order": { ... }, "token": "..." }` where `order` has the exact same shape as `order.get` (and lines are returned from memory without re-reading `OrderLines`).

---

### 2.3 `POST` `{ "op": "order.get", "order_id": "...", "token": "..." }` *(Phase 1 Live; Amended v4.2-W1)*

Authenticated order read (no write lock, no `flush()`).

- Always executes constant-time HMAC verification and checks link expiry: `now < max(closed_at + 30 days, link_extended_until)` (where a staff reissue extends access by at most 7 days from reissue time and never bypasses anonymisation at `closed_at + 90 days`).
- Returns uniform `TOKEN_INVALID` for unknown `order_id`, invalid token, or expired/anonymised post-closure access (preventing order enumeration per Section 5.6 / T15).
- Never returns `token`, `request_id`, `fingerprint`, or receipt image data.
- `payment.qr_data_url` is fetched/cached outside `ScriptLock` and includes `instructions_version`.
- `pickup_code` (Q1, Section 5.6): returns the derived 6-digit code for all active states (`awaiting_payment`, `awaiting_verification`, `paid`, `needs_new_slot`, `ready_for_pickup`), and `null` on `expired`/`cancelled`/`collected`.
- `lines[]` (v4.2-W1): includes `bundle_id` (string or `null`), `bundle_instance_id` (string or `null`), `component_index` (integer or `null`). For bundle components, `qty` is `1` and `unit_price_sen` is the allocated price.
- `bundles[]` (v4.2-W1): empty array `[]` when none; one entry per instance with `bundle_instance_id, bundle_id, name_zh, name_en, price_sen, retail_sen, savings_sen` where `retail_sen = sum(retail of chosen SKUs at snapshot version)` and `savings_sen = retail_sen - price_sen` (exact for the chosen combination). The order page groups lines under their bundle and shows the bundle price, not the allocated line prices.

```json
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
```

**Bundle Price Allocation Rule (v4.2-W1):** At the snapshot version, each component's allocated price is:

`allocated_i = floor(price_sen * retail_i / sum(retail_j))`

Any rounding remainder (`price_sen - sum(allocated_i)`) goes to the **last component in order `(component_index, sku_id)`** so `sum(allocated_i) === price_sen` exactly (T68). Prices are positive by publish validation, so `sum(retail_j) !== 0`.

---

### 2.4 `POST` `{ "op": "order.cancel", "order_id": "...", "token": "..." }` *(Phase 1 Live)*

- Constant-time HMAC verify (`TOKEN_INVALID` on unknown/bad/expired).
- Allowed only from effective `pending_payment` (`INVALID_STATE` otherwise) (Section 5.2, Section 7).
- Releases stock reservation for all standalone and bundle component lines; if `net_retained > 0`, sets `refund_owed` flag; writes `TransitionLog`; invalidates catalogue response cache.
- Does **NOT** set `closed_at` immediately — cancelled orders remain open for `late_evidence_days` (default 14) per Sections 5.2/5.9 so late receipts/payments can still be recorded.

### 2.5 `POST` `{ "op": "order.requestCancel", "order_id": "...", "token": "..." }` *(Phase 1 Live)*

- Constant-time HMAC verify (`TOKEN_INVALID` on unknown/bad/expired).
- Allowed only from effective `payment_submitted` when `cancel_requested` is not already set (`INVALID_STATE` otherwise) (Section 5.2, Section 7).
- Sets `cancel_requested` flag (no status/stock change); writes `TransitionLog`.

### 2.6 `POST` `{ "op": "order.reschedule", "order_id": "...", "token": "...", "slot_id": "..." }` *(Contract Frozen in Phase 1; Full Slot-Edit Workflow in Phase 2)*

- Constant-time HMAC verify (`TOKEN_INVALID` on unknown/bad/expired).
- Allowed from effective `pending_payment`, `payment_submitted`, `paid` (`INVALID_STATE` on final states) while `now < current_slot.cutoff && now < target_slot.cutoff` (unless `needs_new_slot` is set, in which case any open slot with capacity is allowed) (Section 5.8). Invalidates catalogue response cache on commit.

### 2.7 `POST` `{ "op": "order.uploadReceipt", "order_id": "...", "token": "...", "mime_type": "...", "file_base64": "..." }` *(Phase 2 Live)*

- Constant-time HMAC verify (`TOKEN_INVALID` on unknown/bad/expired).
- 3-step flow (lock `UploadLog` `prepared` → Drive write outside lock → lock revalidate `effective_status` with fresh `now` and commit); includes Phase 0 C3 mandatory receipt error-code logging (Section 5.2, 5.9). Never refused for checkout caps (Section 5.6). Invalidates catalogue response cache on commit.

### 2.8 `POST` `{ "op": "order.find", "contact": "..." }` *(Phase 2 Live)*

- Accepts email or Malaysian WhatsApp. Always returns identical generic success message; if matched, enqueues existing link (never rotates token, max 3/order/day) (Sections 5.6, 5.10).

### 2.9 Proxy-Authenticated Admin Operations (`admin.*`, v4.2-W2A)

All `admin.*` operations require `{ "op": "admin.<name>", "proxy_secret": "<ADMIN_PROXY_SECRET>", "admin_id": "<verified_session_admin>", "payload": { ... } }` in the POST JSON body (`text/plain;charset=UTF-8`). Never passed in headers or query strings. Missing/wrong `proxy_secret` returns HTTP 200 `{ "ok": false, "error": { "code": "UNAUTHORIZED_PROXY", ... } }` with zero Sheet/Drive access (`T67`).

- **`admin.workspace` (read-only):** Returns shop status, `revenue_sen` (`Σ net_retained` on non-`is_test` orders), queue counts, 45-day GitHub token expiry banner state (`T79`), open `Health` alerts, Orders queue (with derived balances, `PaymentEntries` pointers, WhatsApp digits without `+`, and receipt metadata), and Stock view.
- **`admin.receipt` (`T74`):** Verifies `(payload.order_id, payload.file_id)` against completed `UploadLog`, reads Drive bytes **outside `ScriptLock`** (§5.11), enforces MIME allowlist (`image/jpeg`, `image/png`, `application/pdf`) and `max_upload_bytes`, logs every view in `TransitionLog` (`actor = admin:<admin_id>`), and returns `{ order_id, file_id, mime_type, raw_bytes, file_base64, sha256 }` for the Pages Function to stream with `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
- **`admin.command` (W2A minimal subset: `publish`):** Records every mutating command once in `CommandLog` (`source = admin`, `payload_hash`) under `ScriptLock`; identical `(command_id, payload_hash)` replays idempotently; differing payload with same `command_id` returns `PAYLOAD_HASH_MISMATCH`.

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
- `can.upload`: `!closed && (effective in {pending_payment, payment_submitted} || (effective in {expired, cancelled} within late_evidence_days)) && upload_count < max_uploads_per_order`
- `can.cancel`: `!closed && effective === pending_payment`
- `can.request_cancel`: `!closed && effective === payment_submitted && !flags.includes('cancel_requested')`
- `can.reschedule`: `!closed && effective in {pending_payment, payment_submitted, paid} && (needs_new_slot || now < current_slot.cutoff)`

---

## 4. Error Code Registry (Sections 4, 5.5, 5.6, 5.11; Amended v4.2-W1)

| Code | When Returned | `detail` Shape |
|---|---|---|
| `SHOP_CLOSED` | `shop_open === false` on `order.create` | `{}` |
| `SHOP_PAUSED` | Live pause set non-empty (public-safe message only; internal reasons kept in `Health`) | `{}` |
| `PRICE_CHANGED` | `quoted_version` or `quoted_total_sen` mismatch on `order.create` | `{ "version": 13, "total_sen": 9500, "lines": [{ "sku_id": "...", "unit_price_sen": 4500, "qty": 2 }], "bundles": [{ "bundle_id": "...", "price_sen": 6000, "savings_sen": 1000 }] }` *(optional `bundles`)* |
| `REQUEST_CONFLICT` | Existing `request_id` with different fingerprint | `{}` |
| `UNAVAILABLE` | One or more SKUs/bundles non-sellable or insufficient fresh `available` | `{ "lines": [{ "sku_id": "...", "available": 0 }], "bundles": [{ "bundle_id": "...", "bundle_instance_id": null, "reason": "inactive" \| "unavailable" }] }` *(optional `bundles`)* |
| `INVALID_INPUT` | Bad format, non-Malaysian WhatsApp, invalid qty, missing/stale consent, 理事服, malformed/tampered bundle entries | `{ "fields": { "whatsapp": "...", "lines[1].components": "..." } }` |
| `INVALID_STATE` | Disallowed state transition (e.g., `order.cancel` outside `pending_payment`, `order.requestCancel` outside `payment_submitted`, `order.reschedule` on final states) | `{ "display_state": "..." }` |
| `LIMIT_REACHED` | Contact open-order cap, order unit cap, or global hourly cap | `{ "limit": "..." }` |
| `SLOT_FULL` | Target slot at capacity | `{ "slot_id": "..." }` |
| `SLOT_INVALID` | Missing/cancelled slot or past booking cutoff | `{ "slot_id": "..." }` |
| `TOKEN_INVALID` | Uniform response for unknown `order_id`, invalid token, or expired/anonymised post-closure access | `{}` |
| `UNKNOWN_OP` | Unsupported `op` or invalid HTTP method for operation | `{}` |
| `FILE_REJECTED` | Bad MIME (e.g. HEIC) or exceeds size cap (Phase 2) | `{ "reason": "..." }` |
| `UPLOAD_LIMIT` | Per-order upload cap reached (Phase 2) | `{ "max": 3 }` |
| `BUSY` | `ScriptLock` acquisition failed after 30 s + 1 retry | `{}` |
| `UNAUTHORIZED_PROXY` | Missing or invalid `proxy_secret` on `admin.*` op (`T67`) | `{}` |
| `PAYLOAD_HASH_MISMATCH` | `admin.command` `command_id` reused with a different payload | `{ "command_id": "..." }` |
| `NOT_FOUND` | Requested admin receipt file not found or trashed (`T74`) | `{ "order_id": "...", "file_id": "..." }` |
| `INTERNAL` | Unexpected internal error (sanitized; never leaks secrets) | `{}` |

---

## 5. Schema Versioning & Compatibility (`v4.2-W1`)

Per `handoff-v4.md` §5.13, `docs/TECH_STEWARD_GUIDE.md` §3B, and `CSV Store v4.2 Plan v1.1.md` §3/§6:

- **Schema Bump (`1 → 2`):**
  - `Config.schema_version`: `2` (was `1` in v4).
  - `SCHEMA_VERSION_` / `APP_SCHEMA_VERSION_` (`apps-script/Sheets.js`): `2`.
  - `SUPPORTED_SCHEMA_RANGE_` (`apps-script/Sheets.js`): `{ min: 2, max: 2 }`.
- **Schema Changes Included in `schema_version = 2` (`v4.2-W1` + in-place `v4.2-W1.1` per v1.2 D33):**
  - New Staff Draft Content tab **`Bundles`**: `bundle_id, name_zh, name_en, description_zh, description_en, bundle_price_sen, sort_order, active` (entered as RM in the Sheet UI / parsed to positive integer sen).
  - New Staff Draft Content tab **`BundleComponents`**: `bundle_id, component_index, component_item_id, slot_label_zh, slot_label_en` (one row per unit slot; `(bundle_id, component_index)` unique, 1-based contiguous; serialized in API `catalogue` as `components[].label_zh` and `components[].label_en`).
  - Extended Script-Owned tab **`OrderLines`**: adds `bundle_id`, `bundle_instance_id`, `component_index` (blank/null for standalone SKU lines).
  - Extended Staff Draft Content tab **`Photos`** (`W1.1`): adds `committed_at`, `focal_point`, `scrim_tone` (supporting two-step `committed` sweep and banner slot rendering within the same `schema_version = 2`).
- **Compatibility & Rollback Rule:**
  - `checkSchemaCompatibility_()` verifies `SUPPORTED_SCHEMA_RANGE_.min <= Config.schema_version <= SUPPORTED_SCHEMA_RANGE_.max`. On mismatch, scheduled triggers halt and `Health` raises `schema_incompatible`.
  - Because `v4.2-W1` requires `Bundles`, `BundleComponents`, and the 3 new `OrderLines` columns, `SUPPORTED_SCHEMA_RANGE_` is strictly `{ min: 2, max: 2 }`. Once a Sheet is migrated to `schema_version = 2`, Apps Script rollback is permitted **only** to commits supporting schema `2` (rolling back to a `schema_version = 1` commit requires restoring a `schema_version = 1` Sheet backup). Rollback after this schema bump is re-verified in W3 / Phase 5 drills.
