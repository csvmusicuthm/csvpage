# Handoff v4: Club Merch Online Shop

**Companion file:** `frontend-handoff.md` (contract for the frontend design session). **v4.1 (28 Oct):** Phase 0 test P0-2 showed Drive images cannot be embedded cross-site (Google serves them with `Cross-Origin-Resource-Policy: same-site`), so **photos are published into the site by the script (5.9)** and the QR is returned inline (5.7). **Status:** Supersedes v1-v3. All 16 club decisions (Q1-Q16) are confirmed. v4 makes the v3 rules **internally consistent and executable** after the third independent review. It adds no new product features.
**Phase 0 is approved to start now.** Phase 0 needs no frontend design and no live data.

## Changes from v3 (so agents can diff mentally)
| Review finding | Fixed in |
|---|---|
| #1 multi-SKU collection commit | 5.1 (Operations table: one commit marker for all ledger lines) |
| #2 derived expiry vs stored state | 5.2 (one `effective_status()` used everywhere; upload revalidation) |
| #3 checkout commit vs idempotency | 5.5 (the Orders header **is** the idempotency record; CheckoutAttempts removed) |
| #4 hash-only token vs recovery | 5.6 (server-derived HMAC token; no stored token; rotate = bump `token_version`) |
| #5, #6 money while final; balances | 5.4 (BankTransactions + Allocations; numeric balances; record money in any state) |
| #7 sweep submit boundary | 5.12 (draft → submitted → applied/rejected; CommandLog is authoritative) |
| #8 lifecycle contradictions | 5.2, 5.14, section 7 (`closed_at`; late evidence window; caps at checkout only) |
| #9 email keys / quota | 5.10 (event-keyed messages, priorities, stale-email suppression) |
| #10 auto-pause | 5.13 (live evaluation, separate pause reasons, daily all-clear digest) |
| #11 retention | 5.9 (`closed_at`; backup max retention stated; anonymisation scope) |
| #12 pickup readiness | 5.8 (slot versions, capacity unit, pickup code) |
| #13 destination/catalogue immutability | 5.7 (immutable versions, published snapshots) |
| #14 HTTP status | 4, 5.5 (JSON envelope; token in URL fragment) |
| #15 phases / production test | 9 (explicit overlap; money core in Phase 1; test-SKU smoke test; deterministic loss injection) |
| #16 restore vs rollback | 5.13 (daily backups; real restore and rollback procedures) |
| #17 photo permissions | 5.9, 6 (private staging; script-published public folder) |
| #18 smaller semantics | 5.14, 6 |

**Four of your earlier answers were refined, not reversed (flagged for you in the Decision Register, section 13):** daily backups while the shop is open (was weekly); photos are approved through a Photos tab row (was "name the file by SKU"); the privacy notice states a true maximum retention of about 120 days in backups; international phone numbers are rejected at checkout.

## 0. Pipeline and ground rules
- **Claude (planning/review session):** planner and reviewer of this spec and of every gate.
- **Frontend design:** done by a **separate Claude session**, working from `frontend-handoff.md` (the API and content contract extracted from this spec). Its design output is an input to Phase 3. If the contract and this spec ever disagree, **this spec wins**; raise the difference in the Decision Register.
- **Antigravity (Gemini Flash):** reads this spec, splits it into phases, manages dependencies, writes Codex prompts.
- **Codex:** main implementor.

Rules:
1. **Cite sections by number; never paraphrase rules.** Each phase prompt lists the sections and test IDs it implements.
2. Codex may choose **reversible technical details** (file layout, libraries, names). It must **stop and escalate** anything that changes policy, money handling, the data model, or a section-5 rule.
3. **Gates need evidence:** frontend git SHA, Apps Script source commit + version + deployment IDs, Sheet/Drive/Cloudflare environment IDs, test log, and a recording for phone tests.
4. **Allowed overlap (the only one):** Phase 3 (frontend) may start against **fixtures** once Phase 1's API contract is frozen. Integration with the real backend still waits for Phase 2's gate.
5. Report to Claude after each gate.
6. **Test and live data are separate**, except the defined production smoke test (9, Phase 5).

## 1. Goal and operating model
Clear existing club merch (about 266 units, 11 SKUs) through an e-commerce-style shop that costs **RM0** (no hosting or gateway fees), looks good, and can be run after handover by non-technical committee members using **only a Google Sheet and a Drive folder** for routine work. **RM0 hosting is not zero staff time:** the treasurer checks Payments and Health daily while the shop is open; a named backup covers absences (5.13).

## 2. Confirmed decisions
| # | Decision |
|---|---|
| Base | Existing stock only, open-ended. Campus pickup only, fixed slots. No shipping, no accounts. |
| Base | Manual **DuitNow QR** to the treasurer's account. No gateway. Advisor's written OK before launch. |
| Base | Static site on **Cloudflare Pages** + **Google Sheet** + **Apps Script web app**. Free `*.pages.dev` domain for now. |
| Base | Bilingual (Chinese + English). 理事服 never sold publicly. |
| Base | Stock gathered at one custodian before launch; the shop lists only physically held stock. |
| Base | Shop starts **closed** until the launch checklist (11) is complete. **Phase 0 proof first.** |
| Base | No partial collection. Cancel before payment allowed. |
| Q1 | After a receipt upload, the order **never auto-expires**; it holds stock until staff resolve it. Reminders day 3 and 5. Committee can reject. |
| Q2 | The treasurer can mark an order **paid from the bank record** with no receipt. |
| Q3 | **Club account owns** everything for recovery only; the president and treasurer use **own Google accounts as editors**; restricted protection on system columns. |
| Q4 | Stock is an **append-only ledger**, with operation IDs and one commit marker per operation. |
| Q5 | Payments are a **ledger** (payments and refunds), separate from fulfilment status. A refund never cancels an order or returns stock. Committee cancellation is only before collection, with a reason. |
| Q6 | Catalogue **version + quote**; price changes require buyer reconfirmation; **integer sen**. |
| Q7 | Each order stores its **payment destination version**; old versions stay valid until settled. |
| Q8 | Slot IDs; buyer reschedules via link until cutoff; "ready" is **derived**; paid no-shows stay allocated until committee cancels. |
| Q9 | Retention: personal data and receipts removed **90 days after closure** (5.9); links stop **30 days after closure**. |
| Q10 | Refund policy: no refunds/exchanges for change of mind or wrong size; **defective or wrongly described items remedied**. Club confirms policy and notices with advisor/student affairs. Privacy notice in **Malay, English, Chinese**. (Not legal advice.) |
| Q11 | **Order acknowledgement** shown on screen immediately and emailed promptly (queued). |
| Q12 | Daily treasurer review; named backup; **auto-pause** when payment review stalls (5.13); backups. |
| Q13/15 | Content-driven shop; photos staged in Drive and **published into the site by the script** (5.9). |
| Q14 | Club inventory (instruments etc.) is a **separate Sheet**, outside this build. |
| Q16 | One **tech steward** per term. |

## 3. What non-technical staff can and can't do
**Routine (Sheet + Drive only):** add/remove(archive)/hide products and sizes; change prices and descriptions; adjust stock (logged); add collections; add announcements/events with dates; edit text/FAQ/policy/size guides in all languages; add photos (upload to staging + approve in the Photos tab; live in about 1-2 minutes); create/cancel slots; open/close/pause; record and confirm payments; hand over orders; resend emails; resend a buyer's link.
**Needs the tech steward:** layout/design changes, new page types, new features, broken Google authorisation or Cloudflare settings, code rollback. The spec must not promise that non-technical staff can redesign the site.

## 4. Architecture
```
Phone ─► Static site (Cloudflare Pages)     security headers set at Pages (_headers)
            │  POST/GET JSON (token only in POST body)
            ▼
        Apps Script web app  ◄── ALL logic, locks, validation (ONE project)
            ├─► Google Sheet (data, ledgers, commands)
            ├─► private Drive: "Receipts", "Photos Staging", "Backups"
            ├─► GitHub repo (club-owned) ─► Cloudflare Pages deploy: approved photos published by the script
            └─► club Gmail (email queue)
```
- All availability-changing code (web, command triggers, scheduled jobs) is in the **same Apps Script project** so one script lock is really shared.
- **Transport contract:** Apps Script `ContentService` cannot set HTTP status codes or response headers. Therefore **every application response is HTTP 200 with a JSON envelope** `{ok, data}` or `{ok:false, error:{code, message, detail}}`. Codes such as `PRICE_CHANGED`, `REQUEST_CONFLICT`, `BUSY`, `SHOP_CLOSED` live inside the envelope. Any non-JSON reply (platform error, timeout) is treated by the client as **"unknown outcome → safe idempotent retry"**. Phase 0 must prove this works from the real origin.
- The resume link keeps the credential in the **URL fragment** (`/order#o=<order_id>&t=<token>`), which browsers never send to servers or in the `Referer` header. Calls carrying it use **POST body**, never a query string to Apps Script.
- Pages `_headers`: `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on order pages, a strict CSP (`img-src 'self' data:` only; **no Google image hosts**).

## 5. Binding rules

### 5.1 Operations, stock ledger, commit points
- **Operations** (script-owned): `op_id, type (create_order|collect|adjust|opening|record_payment|…), ref (order_id|request_id|command_id), status (prepared|committed|voided), expected_lines, created_at, committed_at`.
- **StockLedger** (append-only): `entry_id, op_id, time, sku_id, delta, reason`. A ledger line is **effective only if its operation is `committed`**. `physical(sku) = Σ delta` over effective lines. Prepared/voided lines never count.
- **Commit sequence for any multi-line operation (collection, opening count, multi-line adjustments):**
  1. Under the lock, write the Operations row `prepared` with `expected_lines = n`.
  2. Append all n ledger lines (all SKUs of an order).
  3. Flip that Operations row's `status` to `committed` (one-cell write) = **the commit point**.
  4. Update derived/display cells.
- `collect`: allowed once per order (unique `(type, ref)`). An order is `collected` **iff** its `collect` operation is committed; the status cell is a cache that recovery repairs. A retry that finds a committed op does nothing.
- **Order creation commit:** write OrderLines (tagged `op_id`) first, then the **Orders header last**; the header is the commit point (and carries `request_id`, see 5.5). OrderLines without a header are ignored and cleaned up.
- **Recovery** runs (a) at the start of every stock-changing operation for the affected SKUs/orders and (b) as a scheduled job. Rules: a `prepared` operation older than N minutes with all `expected_lines` present is rolled **forward** (commit); otherwise it is **voided** with its lines. Every repair is logged to TransitionLog. Unresolved operations raise an **integrity freeze** on the affected SKUs (new orders blocked, 5.13). Recovery is built in **Phase 1**.

### 5.2 Effective state and lifecycle
Fulfilment statuses stored in Orders: `pending_payment, payment_submitted, paid, collected, expired, cancelled`. Money status is derived (5.4).

**One function `effective_status(order, now)`**, with `now` captured **once per operation** from server time. If stored `pending_payment` and `now ≥ expires_at` → effective `expired`. **Every** stock calculation and **every** transition decision uses effective status, never the stored cell alone. The scheduled job only persists the stored transition.

```
pending_payment ─upload/any payment recorded─► payment_submitted ─confirm_payment─► paid ─collect─► collected
      │                                          │ ▲                                │
      │ effective expiry (48h)                   │ └─ reject_receipt (hold = reject_hold_hours, persisted in expires_at)
      ▼                                          ▼
   expired ──reinstate (committee; needs fresh availability)──► pending_payment | paid
   cancelled ──reinstate (committee, reason)──► same targets      (cancel: buyer only from pending_payment; committee any non-collected)
```
- **Stock reservation:** `pending_payment` (not effectively expired), `payment_submitted`, and `paid` orders hold stock. `payment_submitted` never expires on its own (Q1).
- **Late evidence:** `expired` and `cancelled` orders are **not read-only until closed** (5.9). For `late_evidence_days` (default 14) after becoming expired/cancelled, receipt uploads and bank payments may still be recorded. A receipt on an effectively-expired order stores the file and sets flag `late_receipt`; it does **not** change status or re-reserve stock.
- **Upload commit revalidation:** receipt upload is a 3-step flow: (1) under lock: validate effective state, write UploadLog `prepared`; (2) **outside the lock**: write the Drive file; (3) under lock: **revalidate effective state** with a fresh `now` and commit (status → `payment_submitted` only if still effectively `pending_payment`, else set `late_receipt`). Validation before the Drive write is never sufficient.
- **Money before status:** recording a payment (even partial) against an effectively-`pending_payment` order moves it to `payment_submitted` (hold, contact buyer). If the order is effectively expired, the payment is still **recorded**, and the order stays expired with `late_receipt`/`unreconciled_payment` flags until staff reinstate (needs fresh availability) or refund.
- **Confirm payment** on an effectively-expired order = "reinstate and confirm": it requires fresh availability, else the confirm is refused and the money goes to refund.
- **Buyer cancel:** `pending_payment` → plain cancel. If any money is recorded on it, a reconciliation task and `refund_owed` are created (5.4). In `payment_submitted` the buyer can only `request_cancel` (flag `cancel_requested`); the treasurer resolves.
- **Collection** is allowed only from effective `paid`, with the pickup code (5.8).
- Every transition runs through one server function checking the table in section 7 against effective state, writing TransitionLog (`op_id, from, to, actor, reason, time`) and rejecting illegal transitions.

### 5.3 Availability
```
reserved  = Σ qty of lines on orders with effective status in {pending_payment, payment_submitted}
allocated = Σ qty of lines on orders with effective status = paid   (not collected)
available = physical − reserved − allocated
```
- Public shows `max(0, available)`. Internal value keeps the truth. If `available < 0` the SKU is **blocked** from sale, flagged in Health, and affected orders listed.
- Multi-item orders are all-or-nothing. Missing price/stock/flags are unavailable, never RM0 or unlimited. Blank ≠ 0.
- `sellable(sku) = sku.is_public ∧ sku.active ∧ collection.active ∧ price present`. An inactive collection also **blocks new orders** for its SKUs (not only navigation).

### 5.4 Money: bank transactions, allocations, balances
- **BankTransactions** (script-owned, accepted records): `txn_id, dest_id, bank_reference, amount_sen, txn_time, recorded_by(self-reported), recorded_at, status (recorded|voided)`. **`(dest_id, bank_reference)` is unique.**
- **Allocations**: `alloc_id, txn_id, order_id, type (payment|refund), amount_sen, status (recorded|voided), corrects (alloc_id), reason`. One bank transaction can fund several orders. **Σ allocations ≤ txn amount** (so overriding a duplicate reference can never create money; reallocation or void-and-re-record is the correction path).
- Treasurers enter **PaymentEntries** (input rows, 5.12). Accepted records live only in BankTransactions/Allocations. Editing an accepted record is impossible; corrections are voids plus new records, with history preserved.
- **Recording** a payment or refund is allowed against **any order state** (including expired, cancelled, collected). It is validated and duplicate-protected. Refund allocations cannot exceed net retained money unless an **override** with reason records an exception.
- **Numeric balances per order** (derived):
  - `gross_paid = Σ payment allocations`, `refunded = Σ refund allocations`, `net_retained = gross_paid − refunded`
  - `required = total_sen` if effective status ∈ {pending_payment, payment_submitted, paid, collected}; else `0` (cancelled, or expired and not reinstated)
  - `amount_due = max(0, required − net_retained)`, `refund_owed = max(0, net_retained − required)`
  - Labels derived from these plus disposition: `unpaid, partially_paid, paid_in_full, overpaid (active order with refund_owed > 0), refund_owed (cancelled/expired with net_retained > 0), refunded`.
- `confirm_payment` requires `net_retained ≥ total_sen` (**net**, after refunds) and no unresolved flags. Overpayment may be confirmed; the excess creates `refund_owed`. A refund never changes fulfilment status or stock.
- **Blocking flags** (unresolved block confirmation): duplicate `(dest_id, reference)`, `amount_due > 0`, unexplained mismatch, `cancel_requested`, exceeding refund, allocation > txn amount. Staff can **override_flag** with a required reason, which cannot bypass `Σ allocations ≤ txn amount`.
- Underpayment, duplicate payment, missing reference, third-party payer: default is **hold and contact the buyer**; record exceptions as flags with reason, never silently balance them away.
- Verification is against the **bank statement**, not the screenshot. Refunds are sent manually and recorded.

### 5.5 Checkout contract
- Client creates `request_id` (random 128-bit UUID). It is a **secret-like** value: never logged or put in analytics. It is stored in memory and `localStorage` (try/catch) **and in the URL fragment** (`#r=…` via `history.replaceState`) so a page refresh still recovers it. (If all are lost, the buyer uses "find my order": 5.6.)
- `create_order` request: `{request_id, lines:[{sku_id, qty}], quoted_version, quoted_total_sen, name, whatsapp, email, slot_id, consent_policy_version}`.
- **Fingerprint** = canonical hash of {aggregated lines, normalised contact, slot_id}. **Quote fields are excluded.**
- Server, under the lock:
  1. Look up `request_id` in **Orders** (it is a unique column; the header is the idempotency record). Found: same fingerprint → **return the original order** (including its token and instructions) even if the shop is now closed or the order expired; different fingerprint → `REQUEST_CONFLICT`.
  2. Check shop open / not paused / integrity freeze for the SKUs.
  3. Normalise and validate contact (5.6); enforce limits.
  4. Aggregate duplicate SKU lines; validate caps and **fresh** availability (bypass the cache).
  5. If `quoted_version` ≠ current published snapshot or server total ≠ `quoted_total_sen` → `PRICE_CHANGED` with the new quote; **no reservation, nothing stored**. The client shows the new quote; on reconfirm it sends the **same `request_id`** (the quote is not in the fingerprint, so it succeeds).
  6. Write OrderLines, then the Orders header (commit). The header stores `request_id, fingerprint, catalogue_version, dest_id, instructions_version, slot snapshot + slot_version, total_sen, consent_policy_version, consent_at`.
  7. **Outside the lock:** enqueue `order_ack`. If the process dies before this, the email **reconciler** (5.10) creates it, because the reconciler derives the required messages from order state.
- Failures are **not stored**. A definitive rejection has no server state; an uncertain outcome simply retries with the same `request_id`.
- Closing/pausing blocks **new** orders only; retries, resume links, uploads still work. A request already running when the shop closes completes against the **config snapshot taken at its start**, recorded on the order.
- The browser **never** supplies trusted prices. Tampered price/status/stock fields are ignored; a mismatched total returns `PRICE_CHANGED`.

### 5.6 Public endpoint security, credentials, limits
- Whitelisted buyer operations only: read published catalogue/content, create order, read own order, cancel own pending order, `request_cancel`, upload receipt, reschedule, request link resend. Nothing else.
- **Catalogue allowlist:** `sku_id, collection_id, names, variant, price, available, images+alt, description, size guide, sellable`. Never serialise a whole tab; never expose holder, notes, or internal tabs. 理事服 is also rejected at **order submission**.
- Validate: whole-number `1 ≤ qty ≤ cap` on **aggregated** quantity, only `sellable` SKUs, valid slot, lengths, formats.
- **Normalise identifiers:** email (trim, lowercase). Phone: accept valid **Malaysian** mobile formats (`01x…`, `+601x…`, `601x…`) and convert to `+601x…`; reject others with a clear message (international numbers are not supported; outsiders contact the committee).
- **Contact key for limits:** an order belongs to a contact if **either** its normalised email **or** phone matches. Limits (all in Config, enforced **server-side**, not only in the page): max open orders per contact (default: 2 `pending_payment` and **1 `payment_submitted` waiting for review**, checked at **checkout**); max units per order; global orders/hour circuit breaker; max receipt uploads/replacements per order (default 3). **Uploads for an existing order are never refused for cap reasons** (so a buyer who really paid can always report it). Apps Script cannot see client IPs reliably, so do not rely on IP limits. Abuse response: pause reservations and bulk-cancel suspicious batches. Contact details do not prove identity.
- **Credentials (replaces v3 hash-only tokens):**
  - `token = HMAC-SHA-256(server_secret, order_id ‖ token_version)`, base64url. **Nothing is stored except `token_version` (integer).** `server_secret` lives in Script Properties of the club-owned script and is never in the Sheet or front end. Verification recomputes and compares in constant time.
  - **Resend** the link = re-send the **same** token. **Rotate** = committee action `reissue_link` that increments `token_version` (revokes the old link). Rotation is never triggered by an unauthenticated request.
  - Contact-based recovery ("find my order"): the public request always returns the **same generic message** whether or not an order matches; if a match exists, the existing link is emailed to the order's email on file (queued, rate-limited to 3 per order per day). Recovery never rotates.
  - Retry with the original `request_id` returns the token for that order (the `request_id` is a 128-bit secret held by the buyer).
  - **Pickup code:** `HMAC(server_secret, order_id ‖ 'pickup')` truncated to 6 digits, shown on the order page and in the acknowledgement. It is **not** the order ID, which is also used as the payment reference and is not secret.
  - Staff-issued reissue after closure can extend link access by at most **7 days** with a reason; it never bypasses anonymisation (after anonymisation no reissue).
  - Threat note for the README: leaking `server_secret` lets anyone forge links; it is rotated by the tech steward (bump a global `secret_epoch`; all buyers get re-sent links).
  - Never log tokens or `request_id`; no third-party scripts on order pages; resume page shows minimum data and never the receipt.
- Treat **all** text as untrusted, **including Sheet-controlled content**: render text with `textContent` (no HTML from the Sheet), neutralise formula injection (`= + - @`), allow only images from same-origin `/photos/` paths (and the inline QR `data:` URL), validate URLs.

### 5.7 Destinations, snapshots, versions
- **PaymentDestinations**: `dest_id, recipient_name, qr_file_id, fallback_details, status (current|legacy|withdrawn), effective_from, content_hash`. **Referenced rows are immutable:** the script records `content_hash` at creation; any later edit is flagged in Health as a violation. The QR file for a destination is **never overwritten**: a QR change creates a **new `dest_id`** (and a new file). Old destinations become `legacy`, stay valid until their orders settle, and reconciliation continues against that account. The QR image is read from its private Drive file by the script and returned **inlined as a `data:` URL** in the order payload (never hotlinked from Drive).
- `withdraw_destination` blocks new use. For orders still on it, the committee runs `reissue_instructions`, which moves the **same order** to a new `dest_id` (increments `instructions_version`, logged in TransitionLog), with no new order, no stock change and no duplicate money. A page cannot stop someone paying an already-saved old QR, so **late bank evidence is always recordable** against the old destination.
- **Published snapshots:** staff edit draft content. A scheduled job and a `publish` command validate the draft (prices numeric and positive, required bilingual fields, image references valid, SKUs unique, no half-finished rows). Valid → write a new numbered snapshot to **Snapshots** (`version, published_at, json`) and make it current. Invalid → the **previous snapshot stays live** and Health lists the errors with tab/row references. Public reads, quotes and order records use the snapshot version. Only **availability** is live.
- QR fixes: the static DuitNow QR does **not** carry an amount. The page states the buyer **types the exact amount and the order ID as the reference** (copy buttons), shows the recipient name, offers "save QR image", and gives instructions for importing it in common Malaysian banking apps, plus copyable account details. Test in at least two banking apps before launch.

### 5.8 Pickup
- **Slots:** `slot_id, date, start, end, location, capacity_orders, booking_cutoff, status (open|cancelled), version`. Times are Asia/Kuala_Lumpur.
- **Capacity unit = orders** (one order = one booking). Occupancy = orders with effective status `pending_payment, payment_submitted, paid` on that slot. Booking and rescheduling happen **under the lock** with the capacity check.
- The order stores `slot_id`, a snapshot (date/time/location) and `slot_version_booked`. A material edit (date, time, location, cancel) increments `version` and sets `needs_new_slot` on affected orders, and the buyer is emailed. Capacity/cutoff edits do not.
- **Ready for pickup** = effective `paid` ∧ no `needs_new_slot` ∧ slot open ∧ slot not past ∧ `slot_version_booked == slot.version`. A slot may be booked before payment is verified, but "ready" is shown only when all of the above hold.
- **Rescheduling** is allowed while `now < current slot's cutoff` **and** `now < target slot's cutoff`, **except** when the current slot was invalidated by staff, then any open slot with space can be chosen regardless of the old cutoff. Staff can run `assign_slot` for buyers who can't self-serve.
- **Collection** requires the order **pickup code** (or the secure link). Proxy pickup: the buyer gives the proxy their code.
- Paid no-shows stay `paid`/allocated; the committee decides when to cancel. Paid orders never collected appear in Health after the final slot + 30 days.

### 5.9 Receipts, photos, privacy, retention
- **Receipts:** private Drive folder owned by the club account; never link-shared; the buyer only sees "receipt received". JPG, PNG, PDF; HEIC rejected clearly; size cap in Config; replacement supersedes (old kept for audit until cleanup); repeat uploads **never extend or restart any hold**. **UploadLog** (`upload_id, order_id, file_id, sha256, created_at, status, superseded_by`) is written `prepared` **before** the Drive write, so a crash leaves a findable record; an orphan job reconciles the Drive folder against UploadLog. Dedupe by hash **only within the same order**.
- **Photos (private staging → published into the site by the script; approved only):**
  1. Staff upload an image to the private **Photos Staging** folder and add a row to **Photos**: `file_id` (script-filled), `target` (`sku:<id>` | `collection:<id>` | `announcement:<id>`), `sort`, `alt_zh`, `alt_en`, `model_permission`, `approved`.
  2. A model photo cannot be approved without `model_permission`.
  3. On approval, **the script publishes the photo into the site repo** (the club-owned GitHub repo that Cloudflare Pages deploys). It reads the file from staging with its own Drive access and produces web-sized versions (preferred: Drive's resized thumbnail fetched with the script's OAuth token; fallback: commit the original, size-capped, and let the Pages build resize it). It commits with a **repo-scoped fine-grained GitHub token** (Contents read/write on that one repo, stored in Script Properties, never in the Sheet or front end). Images are served from the site's **own origin** at `/photos/<file_id>-<width>.jpg`. The manifest is keyed by **`file_id`**, never by filename or row position. Photos row `status`: `staged → approved → published | failed`. A photo enters the published snapshot only after the sweep confirms the file is live (HTTP 200 on the site). **Google Drive images are never embedded** (Google serves them with `Cross-Origin-Resource-Policy: same-site`; proven in Phase 0).
  4. A replacement is a new file needing its own approval. `replaces: <old file_id>` may carry over alt text but **never permission**. Un-approving or removing a row removes the committed files. Broken images show a placeholder. Never commit a receipt or unapproved asset. The GitHub token **expires** (set a 1-year limit); Health warns 30 days ahead and the tech steward renews it (12).
- Collect only name, WhatsApp, email. Show the privacy notice (Malay, English, Chinese from the Text tab) at checkout; store `consent_policy_version` and `consent_at` on the order.
- **Closure:** an order is **closed** (`closed_at` set) when fulfilment has ended (`collected`, `cancelled`, or `expired` and not reinstated after `late_evidence_days`) **and** money is resolved (`amount_due = 0`, `refund_owed = 0`, no unresolved flags). A partial refund on an active order does **not** close it. Reinstatement clears `closed_at`. Paid-never-collected orders are never closed until the committee collects or cancels them.
- **Retention (clock starts at `closed_at`):**

| Record | Rule |
|---|---|
| Receipts (Drive) | Delete 90 days after closure |
| Name, WhatsApp, email | Anonymise 90 days after closure; also scrub notes, command payloads, free-text transition reasons (keep reason codes) and EmailLog recipients |
| Order link | Stops 30 days after closure (extension rule in 5.6) |
| Order lines (including v4.2-W1 `bundle_id`, `bundle_instance_id`, `component_index`), amounts, ledgers, TransitionLog | Kept for accounting |
| Bank references, timestamps, staff self-reported names | Kept for accounting. **These can identify people**, so the README and notice say so; do not claim ledgers contain no personal data. |
| Backup copies | Daily, last 28 kept. **True maximum retention of personal data in backups ≈ 90 + 28 = about 120 days**; state this in the privacy notice |
- A **cleanup job** runs on a schedule; failures show in Health.

### 5.10 Email
- **EmailLog**: `message_key (unique: order_id + type + event_ref), order_id, type, priority, status, attempts, last_error, queued_at, sent_at, instructions_version`. Types and event_refs: `order_ack`; `payment_confirmed`; `reminder` (`d3`, `d5`); `slot_changed` (slot event id); `refund_notice` (allocation id); `link_resend` (request id). Ordinary re-edits reuse the same key; genuinely new events create new keys.
- **Priorities** when quota is short: `payment_confirmed` > `order_ack` > `refund_notice/slot_changed` > `link_resend` > `reminder` > digest. Deferred messages queue for the next day and Health shows it.
- Show **immediate on-screen confirmation**; the email is queued and sent promptly. Never promise "immediate email".
- **Reconciler:** a scheduled job derives required messages from order state (every committed order needs `order_ack`; `paid` needs `payment_confirmed`) and creates missing queue rows. Payment state is never rewritten.
- **Stale-message protection:** at send time re-check the order. Suppress (e.g. `order_ack` for a cancelled order) or **regenerate** if `instructions_version` or `token_version` changed since queueing.
- Use an **installable** trigger owned by the club account (simple `onEdit` cannot send email). Script edits don't fire edit triggers, so state-change code enqueues itself.
- Capacity: a completed order uses at least 2 recipient sends; consumer Apps Script limits are about 100 recipients/day (may change), so about 50 full same-day cycles. Count sends and show quota remaining in Health. Email delivery stays **outside** the stock-critical section. Staff can correct a mistyped email; a buyer-facing note says "email may not have arrived; use this link".

### 5.11 Locking and concurrency
- One script lock (`LockService.getScriptLock()`, never document locks) around **every** availability- or money-changing operation, all in one Apps Script project. Lock wait 30 s, retry once, then `BUSY` in the envelope. Slow work (Drive, email, image processing) stays outside.
- Locks are not transactions and do not stop human cell edits. This is why staff input is commands (5.12) and why recovery (5.1) exists.
- Race outcomes (confirm vs expiry, last unit, slot capacity) are decided by reading **effective state under the lock**.

### 5.12 Staff access, commands, protection
- **Accounts:** club account = owner for recovery only; president and treasurer = their own accounts as editors. System columns are protected **restricted**. Google cannot remove the owner from protected ranges, so staff must **not work as the owner**; if they do, protections are advisory and T40's guarantee is downgraded, stated in the README. Operator names from dropdowns are **self-reported**, not authenticated.
- **Command protocol (all staff input tabs: PaymentEntries, AdjustmentRequests, Handover, Actions):**
  1. Rows start as **draft**. The script assigns a stable `row_id` to any non-empty row.
  2. A row is acted on only when its **`submit`** cell is set to `SUBMIT`. A single-cell `onEdit` triggers immediate processing; a **sweep every few minutes** handles pastes and anything missed.
  3. On pick-up the script captures the row's inputs into **CommandLog** (`command_id, row_id, payload_json, payload_hash, submitted_at, self_reported_by`) and processes **that captured payload once**, under the lock. Results (`applied | rejected + message`) are written to the row by locating `row_id`.
  4. **CommandLog is authoritative.** Later edits to a visible processed row are ignored; Health flags any visible row whose hash differs from its payload.
  5. Typing never triggers anything (a draft or half-filled row is never read as a command).
- **Collection:** staff set `submit` on the Handover row (with the pickup code); the page tells them **not to hand over goods until the result says `APPLIED`**. If processing is delayed or fails, record the physical handover on the fallback paper log and enter it afterwards; the committee reconciles.
- **Stock adjustments:** only through AdjustmentRequests; accepted ones are never edited; corrections are new compensating requests.
- **Sorting:** system tabs are keyed by IDs. Whole-table sorting is safe. Staff use filter views, not partial-column sorts. Health detects duplicate/missing IDs.

### 5.13 Health, pause, backups, restore, rollback
- **Health** (script-owned tab) lists: failed/uncertain emails and quota; submitted orders older than 3 and 5 days; `late_receipt` and `unreconciled_payment`; orders in `refund_owed`/`cancel_requested`/`needs_new_slot`; SKUs with negative `available` (and v4.2-W1 bundles whose components have negative `available`); prepared/voided operations and integrity freezes; destination hash violations; draft validation errors (including invalid `Bundles`/`BundleComponents` rows with tab/row); last successful run of each job; GitHub publishing token expiry (warn 30 days ahead) and photos stuck unpublished; paid-uncollected orders past the last slot + 30 days; command rows whose hash changed.
- **Pause reasons are a set:** `manual`, `staff_backlog`, `abuse`, `worker_stale`, `integrity`. **Evaluated live on every new-order request** from current data, not set only by a scheduled job:
  - `staff_backlog`: any `payment_submitted` order with `last_reviewed_at` older than 3 days (a **review** = any staff command on the order: record payment, confirm, reject, cancel, or `mark_reviewed` with a note). It clears automatically once reviewed.
  - `worker_stale`: a required job (recovery, reconciler) hasn't run for 6 hours.
  - `integrity`: unresolved recovery operations for the affected SKUs; **cleared only by recovery, never by a manual resume**.
  - `manual`/`abuse`: set and cleared by committee commands only.
  - A general "open shop" command cannot clear `integrity`. Existing buyers can still use their links while paused.
- **Daily digest email, always sent**, even on a healthy day ("all clear"), so a missing digest is a diagnostic signal. Plus the daily manual Health check as the stated fallback.
- **Backups:** **daily** dated copy of the entire Sheet (including v4.2-W1 `Bundles`, `BundleComponents`, and extended `OrderLines`) to the private Backups folder while the shop is open (weekly when closed), keep the last 28. Acceptable **data-loss window: up to 24 hours**.
- **Restore procedure** (tested in Phase 5): pause the shop (`integrity`); restore the copy as the new Sheet; reconstruct post-backup events from: the **bank statement** (payments/refunds since the backup), the Gmail **Sent** folder (acknowledgement/confirmation emails reveal orders created after the backup), Receipts Drive files (filenames include order IDs and timestamps), and physical handover notes. Do **not** auto-send anything. Rebuild EmailLog from Gmail Sent; unknown ones are marked `uncertain` for a manual decision. Token rotations/revocations since the backup are lost, so after a restore the committee runs `reissue_link` for open orders. Verify stock, then reopen.
- **Code rollback is not one click.** Cloudflare Pages rollback to the previous deployment **is** one click. For Apps Script: each code version declares `APP_SCHEMA_VERSION_` and `SUPPORTED_SCHEMA_RANGE_` (v4 = `1`, `{ min: 1, max: 1 }`; v4.2-W1 Bundles = `2`, `{ min: 2, max: 2 }`); roll back only within that range (`checkSchemaCompatibility_` halts scheduled triggers and raises `schema_incompatible` in Health on mismatch); procedure is (1) `git checkout` the previous commit, (2) push to the Apps Script project **HEAD** (installable triggers run HEAD, not the deployed version), (3) create a version, (4) point the production deployment at it, (5) archive any older deployment so no obsolete write path stays live, (6) verify triggers and run the smoke checks. Phase 5 / W3 tests a rollback **after a schema change**.

### 5.14 Boundary decision table
| Case | Rule |
|---|---|
| Second/repeat receipt | No clock change; per-order upload cap only |
| Hold hours changed | Applies to new orders only |
| Rejected receipt | `expires_at = now + reject_hold_hours` is **persisted**; it overrides the creation-based value |
| Price changed after order | Order keeps purchase price |
| Product deactivated after a valid order | Order honoured; no new orders |
| SKU row deletion | Blocked by protection; archive via `active=false`; Health flags if found |
| Collection inactive | Its SKUs are not orderable |
| Shop closed/paused | Blocks new orders; retries/links/uploads still work |
| No future slots | Checkout blocked with a message |
| Actions on closed orders | Read-only (link works until it expires); no uploads or new payments except a **refund** record |
| Cancelled order later found paid | Record the payment; refund, or `reinstate` with reason if stock allows |
| Cancel during `payment_submitted` | `cancel_requested`; treasurer reconciles |
| Announcements | Times Asia/Kuala_Lumpur; `show_from` inclusive, `show_until` exclusive; events are announcements with dates |
| Currency/time | Integer sen; UTC stored, MYT displayed |
| Browser refresh/back at checkout | Success remains on screen and recoverable via the fragment; test back-button behaviour |
| `is_test` orders | Excluded from reports; used only for the smoke test (9) |

## 6. Data dictionary
**Staff content (draft, published via snapshots):**
- **Merch** (per SKU): `sku_id, item_id, collection_id, name_zh, name_en, variant_label, price_rm, description_zh, description_en, materials, size_guide_key, is_public, active` · derived read-only: `physical, reserved, allocated, available, shortage`
- **Collections**: `collection_id, title_zh, title_en, sort_order, active`
- **Bundles** *(v4.2-W1, `schema_version = 2`)*: `bundle_id, name_zh, name_en, description_zh, description_en, bundle_price_sen (entered as RM in the Sheet, stored as integer sen), sort_order, active`
- **BundleComponents** *(v4.2-W1, `schema_version = 2`)*: `bundle_id, component_index, component_item_id, slot_label_zh, slot_label_en` (one row per unit slot; `(bundle_id, component_index)` unique, 1-based contiguous)
- **Announcements**: `id, title_zh, title_en, body_zh, body_en, photo_ref, show_from, show_until, active`
- **Text**: `key, zh, en, ms` (`ms` required for policy and privacy notice; includes `policy_version`)
- **SizeGuides**: `guide_key, size_label, chest_cm, length_cm, notes_zh, notes_en`
- **Photos**: see 5.9
- **Slots**, **PaymentDestinations**, **Config** (`shop_open, pause switches, hold_hours, reject_hold_hours, late_evidence_days, caps, limits, upload limits, quotas, contact, job-stale thresholds`)

**Script-owned records:** **Orders** (`order_id, request_id, fingerprint, token_version, created_at, name, whatsapp_norm, email_norm, status, expires_at, first_receipt_at, paid_at, collected_at, closed_at, last_reviewed_at, slot_id, slot_snapshot, slot_version_booked, dest_id, instructions_version, total_sen, catalogue_version, consent_policy_version, consent_at, flags, notes, is_test, op_id`) · **OrderLines** *(v4.2-W1 adds `bundle_id, bundle_instance_id, component_index`, nullable for standalone lines)* · **Operations** · **StockLedger** · **BankTransactions** · **Allocations** · **UploadLog** · **EmailLog** · **TransitionLog** · **CommandLog** · **Snapshots** · **Health**
**Staff input tabs (command protocol):** **PaymentEntries**, **AdjustmentRequests**, **Handover**, **Actions** (each with `row_id, submit, result`).
There is **no** CheckoutAttempts tab and **no** stored token.

## 7. Action table (effective state; every action writes TransitionLog and returns a plain-language result)
| Action | Actor | Allowed from (effective) | Key inputs | To | Effect |
|---|---|---|---|---|---|
| create_order | buyer | — | 5.5 | pending_payment | reserve |
| cancel_pending | buyer | pending_payment | token | cancelled | release; if money recorded → `refund_owed` |
| request_cancel | buyer | payment_submitted | token | same + `cancel_requested` | none |
| upload_receipt | buyer | pending_payment, payment_submitted, expired/cancelled (within late-evidence window) | token, file | payment_submitted, or `late_receipt` flag if effectively expired | none |
| reschedule | buyer | pending_payment, payment_submitted, paid | token, slot_id | same | slot capacity check |
| find_my_order | anyone (rate-limited) | — | contact | — | generic reply; resend link (no rotation) |
| record_payment / record_refund | treasurer | **any state** | txn, allocation(s), reference, time, reason | per 5.2 (pending → payment_submitted) | ledger records |
| void_entry | treasurer | any | alloc/txn id, reason | same | void + audit |
| confirm_payment | treasurer | pending_payment, payment_submitted (expired = reinstate+confirm) | — | paid | reserve → allocated |
| override_flag | treasurer | any with a flag | reason (required) | same | clears the block (never the allocation ≤ txn rule) |
| mark_reviewed | committee | payment_submitted | note | same | sets `last_reviewed_at` |
| reject_receipt | committee | payment_submitted | reason | pending_payment (`expires_at=now+reject_hold_hours`) | none |
| reinstate | committee | expired, cancelled | reason; fresh availability | pending_payment or paid | re-reserve |
| cancel | committee | any non-collected | reason (required) | cancelled | release; `refund_owed` if money |
| assign_slot | committee | any non-final | slot_id | same | capacity check |
| mark_collected | committee | paid | pickup code | collected | `collect` operation committed; physical and allocated decrease |
| reissue_link / resend_email / correct_email / reissue_instructions | committee | any | reason | same | per 5.6/5.7 |
| pause/resume | committee | — | reason | — | pause set (cannot clear `integrity`) |
| adjust_stock | committee | — | sku, delta, reason | — | operation committed |
| publish | committee/sweep | — | — | — | snapshot |
| expire | system | pending_payment past `expires_at` | — | expired (persisted) | none (already effective) |

## 8. Frontend
- **A separate Claude session delivers the design** (visual design, layout, components, copy, states, bilingual), working from `frontend-handoff.md`. Codex implements that design and invents none. Phase 3 needs the delivered design; Phases 0-2 do not. Brand, photos and tone are that session's concern.
- Pages: home (announcements, collections), collection, product (gallery, size guide), cart, checkout (contact, slot, privacy notice, quote), payment instructions, order status/resume (fragment link), closed/paused, "find my order", FAQ/policy.
- States: closed, paused, sold out, low stock, per-variant unavailable, unavailable at checkout, `PRICE_CHANGED` re-confirm, `BUSY`, non-JSON/unknown outcome retry, expired, awaiting verification, paid, ready for pickup, needs new slot, collected.
- Mobile-first at about 380 px; large touch targets; readable bilingual errors; contrast; keyboard access; lazy images; useful empty states. Dark mode is not a priority.

## 9. Phases and gates
| Phase | Scope | Gate |
|---|---|---|
| **0. Proof of concept** (test project; unstyled page; no live data) | On the **real Cloudflare Pages origin**, from a **signed-out real phone**: (a) read catalogue; (b) **P0-2:** load a static image served from the **same Pages origin**, and render a small PNG returned inline as a `data:` URL (the QR mechanism); **P0-2b (photo publisher):** Apps Script reads a dummy file from the private staging folder, commits it to the test GitHub repo with a repo-scoped token, Pages deploys it, and it loads on the signed-out phone (Codex picks the first working route: Drive thumbnail with the OAuth token, or commit-original plus build-time resize). *Drive hotlinking was tested and failed (P0-2, 27-28 Oct); do not retry it.* (c) **deterministic lost response**: a test-only flag makes Apps Script commit the order then return an error or hang; prove from the Sheet that the server committed, then recover via the same `request_id`; (d) upload a receipt and read the result; (e) response envelope cases: **business error, `BUSY`, non-JSON platform error, network failure**; (f) fragment-based link works and nothing leaks into query strings/`Referer`. | All pass, with Pages SHA + Apps Script commit/version/deployment IDs + Sheet/Drive IDs + recording. If CORS/redirect handling, the envelope, or the photo publisher path fails: **stop and report**. The harness must not stop all later tests because one test fails; record each result separately. |
| **1. Core domain backend** | 5.1-5.6, 5.11 plus section 7 transitions: data model, Operations/ledger and recovery, effective state, availability, **money core** (BankTransactions/Allocations, balances, record/confirm/refund/reinstate as server functions), idempotent checkout and quote check, credentials, limits, allowlist, minimal Health/error view, test harness. Freeze the API contract. | Tests marked P1 in section 10, including **crash injection between every durable write** and concurrency. |
| **2. Integrations** | Receipts/uploads and UploadLog, email queue + reconciler, command protocol (CommandLog, sweep), protections, slots, snapshots/content tabs, photo staging/approval and the **photo publisher** (5.9), expiry persistence job. | Tests marked P2. |
| **3. Frontend** | Implement the design delivered by the frontend session, to `frontend-handoff.md` (may start on fixtures after the Phase 1 contract freeze; integrate after Phase 2). | Full buyer journeys on a real phone; all section-8 states reachable; Claude visual review. Tests P3. |
| **4. Hardening** | Retention/cleanup, backups, pause evaluation, digest, orphan cleanup, rotation, accessibility, notice text, README, steward kit. | Tests P4 + a full re-run of P1-P3 tests on the integrated system. |
| **5. Handover drills** | Successor drill (README only) incl. an operational failure; staff absence; **restore** drill; **rollback after schema change**; account transfer; **production smoke test**. | Tests P5; launch checklist (11) complete. |

**Production smoke test (Phase 5):** use a designated **test SKU** (`is_public=false` for the public, orderable only by committee link, RM1, own stock entry, orders flagged `is_test`). Run a real order with a **real RM1 transfer**, confirm, collect, refund. These records **remain in the ledgers as auditable history** (never deleted); only disposable data that never touched live money or stock may be removed.

## 10. Requirements-to-test map (assert buyer-visible behaviour **and** final stock/money records)
| ID | Scenario | Required result | Phase |
|---|---|---|---|
| T01 | Receipt day 1, review day 6, another buyer wants the last unit | Stock stays reserved; no silent release | P1 |
| T02 | Money before expiry, no upload | Treasurer records bank payment; reinstates (stock free) or refunds; trail intact | P1 |
| T03 | Confirm and expiry race | One outcome; correct stock/money | P1 |
| T04 | Two buyers, last unit | One wins, one clear message | P1 |
| T05 | Crash between OrderLines and header | Nothing exposed; no leak; deterministic retry | P1 |
| T06 | Lost response, retry | Same order returned | P1 |
| T07 | Same `request_id`, different cart | `REQUEST_CONFLICT` | P1 |
| T08 | Crash during collection (see T46) | One deduction per SKU | P1 |
| T09 | Response lost, then shop closes | Retry recovers the order | P1 |
| T10 | Multi-item, one line unavailable | Nothing reserved; failing line shown | P1 |
| T11 | Direct calls: 理事服, inactive SKU, bad qty, altered totals, setting status/paid | Rejected; no state change | P1 |
| T12 | Price changes at final confirm | `PRICE_CHANGED`, reconfirm works with same request id | P1 |
| T13 | Duplicate SKU lines, varied phone/email | Caps on aggregated qty; normalised keys; non-Malaysian phone rejected | P1 |
| T14 | Direct calls bypassing the page | Limits still enforced | P1 |
| T15 | Guess order number / forge token | Nothing revealed; HMAC verified; pickup code distinct | P1 |
| T16 | Catalogue response | Allowlisted fields only | P1 |
| T17 | Unknown price/stock; blank vs 0 | Unavailable | P1 |
| T18 | Closed shop | Blocks new; links/uploads/retries work; stale cache can't admit an order | P1 |
| T19 | Physical below commitments | Shortage kept; SKU blocked; affected orders listed | P1 |
| T20 | Lock contention | Clean `BUSY`; no partial state | P1 |
| T21 | Duplicate/mismatched bank transaction | Confirm blocked until resolved/overridden; no double counting | P1 |
| T22 | Two transfers cover one order; one transfer funds two orders | Both correct; Σ allocations ≤ txn | P1 |
| T23 | Overpayment partly refunded | Order stays paid/allocated; balances right | P1 |
| T24 | Cancel after payment | Stock released; `refund_owed`; refund recorded | P1 |
| T25 | Paid from bank record, no receipt | Allowed with payment fields | P1 |
| T26 | Drive upload ok, Sheet write fails | No duplicate effect; orphan found and cleaned | P2 |
| T27 | Repeat uploads | No clock change; upload cap | P2 |
| T28 | Late receipt on expired order | `late_receipt`; reinstate or refund | P2 |
| T29 | Paid commits, email job doesn't | Reconciler creates it | P2 |
| T30 | Re-editing paid | No duplicate email | P2 |
| T31 | Receiving account changes | Old orders keep old destination; reconciliation continues | P2 |
| T32 | Slot edited/cancelled/passed | `needs_new_slot`; buyer emailed; no false "ready" | P2 |
| T33 | Adjustment edited/pasted/processed twice | Applies once; accepted record untouched | P2 |
| T34 | Sort, bulk paste, partial-column sort | Protections hold; IDs intact | P2 |
| T35 | Submitted order unreviewed 3+ days | Health flag; pause; clears on review | P4 |
| T36 | Retention for each closure type, incl. refunded-before-collection | Per 5.9; accounting data kept | P4 |
| T37 | Link rotation | Old dead; new works | P2 |
| T38 | Lost link | Generic recovery email works; no rotation | P2 |
| T39 | New collection/announcement/text/photo | Appears with no code; signed-out phone check | P3 |
| T40 | Owner vs editor | Protected columns reject editors (or documented advisory mode) | P2 |
| T41 | All jobs stop | Missing digest/stale indicator; pause evaluated live | P4 |
| T42 | Email quota exhausted | Priorities respected; nothing lost | P2 |
| T43 | Restore after newer unpaid orders, late receipts, token revocation | Reconstructed per 5.13; no auto-sends | P5 |
| T44 | Successor drill, normal + operational failure | Done from README only | P5 |
| T45 | Staff absent several days | Pause behaves; backup person can cover | P5 |
| T46 | Collect order with 3+ SKUs; crash after each ledger line and before/after commit | All SKUs deducted once; no stock released early | P1 |
| T47 | Last unit sold after A's deadline, before expiry job; A then uploads/confirms | A cannot reclaim without reinstate + availability | P1 |
| T48 | Deadline passes during Drive upload | Revalidated at commit; no stock reacquired | P2 |
| T49 | Header commits; crash before email/anything else | Retry finds the order; reconciler adds email | P1 |
| T50 | Price rejection then reconfirm | Same `request_id`; no duplicate order | P1 |
| T51 | Response and ack both lost | Link recovered via `request_id` or find-my-order | P1 |
| T52 | Partial/full payment recorded near expiry | Moves to `payment_submitted`; hold preserved | P1 |
| T53 | Payment after expiry/cancellation/collection | Recorded and reconciled; refund or reinstate | P1 |
| T54 | Refund before confirmation; duplicate-ref override | Net balance correct; no double counting | P1 |
| T55 | Sweep during typing, sorting, accepted-row edit | Only captured submissions apply; right row id | P2 |
| T56 | Two pending orders submit receipts; cap reached after real payment | Uploads accepted; checkout caps hold | P1 |
| T57 | Two reminders, two slot changes, two refunds | Each notifies once; retries don't duplicate | P2 |
| T58 | All jobs stopped; overdue review | New checkout evaluates the pause condition itself | P4 |
| T59 | Manual resume during integrity freeze | Affected SKUs stay blocked | P4 |
| T60 | Overpayment refund before collection | Link and contact data not cleaned early | P4 |
| T61 | Backup just before anonymisation | Retention matches the stated maximum | P4 |
| T62 | Slot edited; race for last space | No false ready; no overbooking | P2 |
| T63 | Mutate legacy destination/QR; withdraw | Hash violation flagged; reissue works; late money recordable | P2 |
| T64 | Non-JSON platform error; deferred email | Client treats as unknown outcome; retries safely | P0/P1 |
| T65 | Restore + token revocation | Lost obligations reconciled; revoked links re-issued | P5 |
| T66 | Unapproved/replacement model photo; un-approval | Never committed or served; permission not inherited; a published copy is removed on un-approval | P2 |

## 11. Launch checklist (shop stays closed until all are done)
- [ ] Stock counted and gathered at the custodian; opening operation committed
- [ ] Prices set for every sellable SKU; photos, alt text, model permissions approved
- [ ] Real DuitNow QR loaded; tested in at least two banking apps (amount and reference entry)
- [ ] Advisor's written OK for payments to the treasurer's account
- [ ] Club confirmed refund-policy wording, privacy notice (ms/en/zh) incl. the true backup retention, and any consumer/privacy/university requirements
- [ ] Treasurer trained on bank-statement verification; treasurer and backup named; daily-check commitment agreed
- [ ] Pickup slots set
- [ ] Club account owns Sheet, Drive folders, Apps Script, GitHub, Cloudflare, Gmail; 2FA on; recovery methods recorded; president and treasurer added as editors (not working as owner); `server_secret` stored; GitHub publishing token created (repo-scoped, expiry date recorded)
- [ ] Tech steward named
- [ ] Phases 0-5 gates passed; production smoke test done (kept in the ledger)
- [ ] Daily backups running; restore and rollback drills done

## 12. Handover kit
- **README (non-technical):** content edits; photo staging and approval; verify payments against the bank; exceptions (under/over/duplicate/late/cancel/refund); handover (wait for APPLIED); Health; pause/resume; resend vs rotate a link; change the receiving account; what to do if a step fails.
- **Tech steward guide:** repo location (club-owned); deploy; **preview deployments**; Cloudflare one-click rollback; **Apps Script rollback procedure (5.13)**; triggers and ownership; `server_secret` rotation; **GitHub publishing token renewal**; backups/restore; 2FA/recovery; removing outgoing members; who to ask.
- **`AGENTS.md`** in the repo: structure, data dictionary, section-5 rules and tests that must not be broken, how to run tests, how to change things safely (preview + test suite before live).
- **Term handover checklist:** accounts, 2FA, steward, treasurer/backup, Config review, backup check, trigger ownership, secret ownership.

## 13. Decision Register (unresolved items; owner)
- Treasurer and named backup (club)
- Advisor's written OK; legal/policy/notice confirmation (club + advisor/student affairs)
- Real DuitNow QR and recipient name (treasurer)
- Slots, location, cutoff (president)
- Final stock count and prices (president)
- Frontend design delivery and any contract differences it raises (frontend session → planning session)
- Model-photo permissions (club)
- **For the president to confirm or reverse (refined since your earlier answers):** daily backups while open; photo approval via the Photos tab; ~120-day true maximum retention in backups; international phone numbers rejected
- ~~Image delivery fallback~~ **Resolved (28 Oct):** Drive hotlinking failed in Phase 0; photos are published into the site by the script (5.9). Residual: GitHub token ownership and renewal (club account + tech steward)
- Anything Codex escalates (see 0.2)

## 14. Seed catalogue (placeholder; real counts from the physical stock-take)
**时光:** 帆布袋 97; 衣 M21/L23/2XL4; 扇子 57; 钥匙扣 18. **共鸣:** 别扣 17; 帆布袋 22; 衣 S5/M1/L1. **Excluded:** 理事服 (M3, XL1). Each size is its own SKU with a stable `sku_id`.

## 15. Out of scope
Shipping, gateways/cards, customer accounts, custom domain (for now), automated refunds, partial collection, selling 理事服, instruments/other inventory (separate Sheet), international phone numbers, dark mode, anything with a monthly fee.

## 16. Suggested skills
- `frontend-design`: for the frontend session; Codex follows the delivered design
- `anthropic-skills:apple-design`: mobile UI review of the finished shop
