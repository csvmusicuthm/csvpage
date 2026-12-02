# FRONTEND_ADDENDUM.md — Phase 3 Contract Alignment & Design Sign-Off

Status Owner-approved supplement to `FRONTEND_SPEC.md`  
Binding Precedence (Section 0) `handoff-v4.md`  frozen `CONTRACT.md`  `FRONTEND_ADDENDUM.md`  `FRONTEND_SPEC.md` & `prototype`  `canvas-source`.  
Start Condition (Section 0 Rule 4) Phase 3 frontend implementation may start against mock fixtures only after `CONTRACT.md` is frozen at the Phase 1 Gate. Live backend integration waits for the Phase 2 Gate.

---

## 1. Contract Reconciliations (Resolving `FRONTEND_SPEC.md` Open Questions & Prototype Mismatches)

1. Drop `sale_price`  compare-at strikethrough (Q1)
   - `Merch` has no compare-atsale price column in v1. Do not render a `Sale` badge or strikethrough old price on product tiles or product sheets.
   - Active promotions are communicated via the top accent announcement banner (`announcements[]`).
   - Tile tag priority becomes Sold out  Low stock (`available  0 && available = 5`).

2. Drop `featured` carousel field (Q2)
   - No `featured` field exists in v1. Populate the shop-home carousel deterministically from the first up to 4 sellable items (ordered by `collections[].sort`, then catalogue order). Hide the carousel if fewer than 2 sellable items exist.
   - Use CSS scroll-snap, dot indicators, desktop PreviousNext buttons, and a PausePlay toggle (or manual-only navigation with no forced auto-advance).

3. Low-stock threshold (Q3)
   - Confirmed as client-side logic `available  0 && available = 5` (no backend `Config` key). On multi-size items, show the lowest non-zero stock size on the tile tag.

4. `LIMIT_REACHED` wording (Q4)
   - Display a clear bilingual message stating the purchase or open-order limit has been reached and advising the buyer to adjust quantities or contact the committee.

5. Club-site pages out of Phase 3 scope (Q5)
   - `Events`, `Gallery`, `About`, `Committee`, `Contact`, and `Pages` are excluded from Phase 3.
   - The header menu drawer in Phase 3 links only to storefront destinations Shop, Find my order, Refund policy, Privacy policy (and FAQ anchor if FAQ copy is present in `text`).

6. `order.get`  `order.create` payload alignment (Q6)
   - Confirmed `order` includes `order_id`, `display_state`, `created_at`, `expires_at`, `total_sen`, `amount_due_sen`, `refund_owed_sen`, `lines[]` (`sku_id`, `name_zh`, `name_en`, `variant_label`, `qty`, `unit_price_sen`), `slot` (`slot_id`, `date`, `start`, `end`, `location`), `payment` (`dest_id`, `recipient_name`, `qr_data_url`, `fallback_details`, `reference`, `instructions_version`), `receipt_status`, `pickup_code`, `flags[]`, and `can.`.
   - On `order.create`, `token` is returned as a top-level sibling (`{ order { ... }, token ... }`), not nested inside `order`. Never store `token` in `localStorage`.

7. Find-my-order delivery channel copy fix (Q7 — overrides `07-find` prototype)
   - `order.find` accepts either email or Malaysian WhatsApp number as lookup input, but links are always sent by email (`handoff-v4.md` §5.6).
   - Replace Check your email  WhatsApp. with
     - EN `If a matching order exists, we've sent the link to the email address on your order.`
     - ZH `若找到符合的订单，我们已将订单链接发送至您下单时填写的电邮。`

8. Production URL & recovery schemes (Q8)
   - Authenticated order link `order#o=order_id&t=token` (never `#orderstate`, never query parameters).
   - Checkout recovery fallback `#r=request_id` via `history.replaceState` plus `localStorage` wrapped in `trycatch`. Never log `token` or `request_id`.

9. Error banner registry updates (overrides `09-states` prototype)
   - Remove `NOT_FOUND` Per `CONTRACT.md` and `T15` (anti-enumeration), unknown `order_id`, wrong `token`, and expired post-closure links all return `TOKEN_INVALID`. Show one uniform `TOKEN_INVALID` message.
   - Add `INVALID_STATE`
     - EN `This action isn't available for your order's current status. Refresh to view the latest status.`
     - ZH `当前订单状态无法执行此操作，请刷新页面查看最新状态。`
   - `SHOP_PAUSED` Expect public-safe message only (`detail {}`); never expect internal pause reasons.
   - `UNKNOWN_OP`  `INTERNAL`  non-JSON  offline Treat any non-JSON, timeout, or network failure during `order.create` as unknown outcome → safe idempotent retry preserving the same `request_id`. Never blindly auto-retry `order.uploadReceipt` on unknown outcome.

10. Malaysian WhatsApp client validation regex
    - Match backend normalization strictly after stripping spaces, hyphens, and parentheses `^(+600)1(1d{8}[02-9]d{7})$`. Reject international numbers with a clear bilingual error directing outsiders to contact the committee.

11. `pickup_code` visibility (`handoff-v4.md` §5.6 + `FRONTEND_SPEC.md` §6)
    - Backend returns the 6-digit `pickup_code` on all active states (`awaiting_payment`, `awaiting_verification`, `paid`, `needs_new_slot`, `ready_for_pickup`) and `null` on `expired`, `cancelled`, and `collected`.
    - Render the large prominent pickup-code card only when `display_state === 'ready_for_pickup'`. On `order.create` acknowledgement and earlier active states, show the pickup code subtly in the order details with a clear note that pickup is available only once payment is confirmed and the order is ready for pickup.

---

## 2. Sign-Offs for `P` (Prototype-Only), `N` (Undesigned), and Open Layout Items

### Approved `P` Screens (No Further Mockups Required)
- Screen 6 (Order page — 10 display states) Approved as prototyped, subject to the `N` component specs below and `pickup_code` rule above.
- Screen 7 (Find my order) Approved with the email-only confirmation copy fix (§1.7).
- Screen 10 (Error & global states) Approved with `NOT_FOUND` removed and `INVALID_STATE` added (§1.9).

### Approved Specifications for `N` Items Inside Screen 6 (Order Page)
1. Reschedule  `needs_new_slot` slot picker
   - Triggered when `can.reschedule === true`. Opens a focus-trapped `dialog` (desktop)  bottom sheet (mobile) reusing the exact Checkout slot-button list (date, time, location, `spaces_left`, `booking_cutoff`, fullineligible slots disabled).
   - Submitting calls `POST { op order.reschedule, order_id, token, slot_id }` and refreshes order state on success.
2. Cancel  Request-cancel confirmation dialog
   - Native accessible `dialog` (focus-trapped, Esc-closeable) with Cancel and Confirm buttons
     - When `can.cancel === true` (`order.cancel`) Cancel this order Your reserved items will be released immediately.  确定取消此订单？系统将立即释放已预留的商品库存。
     - When `can.request_cancel === true` (`order.requestCancel`) Request cancellation Your order will be flagged for the treasurer to review. It is not cancelled immediately.  申请取消订单？此订单将标记为待财政审核，不会立即取消。
3. Refund status copy
   - `refund_pending` Refund pending (RM {amount}). The committee will process your refund manually and notify you by email.  退款处理中（RM {amount}）。理事会将人工办理退款并通过电邮通知。
   - `refunded` Refund completed. Check your email or contact the committee if you have questions.  退款已完成。如有疑问，请查看电邮或联系理事会。

### Approved Open Layout & Feature Decisions
- Desktop widths for Checkout, Payment, Order, Find, Policy Centered `560px` single-column layout (as in `07-find-d.png` and `08-policy-d.png`) is approved.
- Tablet breakpoint (`640px–899px`) Fluid product grid (`2` columns `640px`, `3` columns `640–899px`, `4` columns `=900px` inside `1200px` max container) is approved.
- Collection landing pages & standalone FAQ page Deferred for v1. Collections stay as rooms on Shop Home; FAQ items (if present in `text`) render as a simple sectionaccordion on the Policies page.
- Announcement with photo If an active announcement has a non-null `photo` (`photos...`), render a compact dismissiblestatic banner card above the collection rooms with the photo + bilingual titlebody. Text-only announcements stay in the top accent bar.
- Product sheet swipe gallery CSS scroll-snap horizontal gallery with dot indicators and keyboard LeftRight arrow support.

---

## 3. Phase 3 Engineering & Asset Requirements (Beyond Prototype)

- Transport & timeouts Use `POST` with `Content-Type textplain;charset=UTF-8`, `credentials 'omit'`, `referrerPolicy 'no-referrer'`. Set client timeouts to respect the backend's Section 5.11 lock wait (`30s` + 1 retry) `= 65,000 ms` for `order.create` and `order.uploadReceipt`, `20,000 ms` for lock-free `catalogue` and `order.get`. Show an explicit Checking your order... state during long requests and retry `BUSY` cleanly with backoff.
- Receipt upload Use `FileReader` + client-side Canvas JPEG downscalingcompression (no per-byte `String.fromCharCode` loop); accept JPG, PNG, PDF; reject HEIC client-side with a clear bilingual error; never render or preview the uploaded receipt on the order page after upload.
- Security headers (`web_headers`)
  - `` `Referrer-Policy no-referrer`, `X-Content-Type-Options nosniff`, strict CSP (`default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' httpsscript.google.com httpsscript.googleusercontent.com; img-src 'self' data; frame-ancestors 'none'; base-uri 'none'; form-action 'self';` — zero inline stylesscripts, zero third-party fontCDN links).
  - `` and `.html` `Cache-Control no-store`.
  - `photos` `Cache-Control public, max-age=31536000, immutable`.
- Fonts & content data Self-host `.woff2` fonts locally (or fall back to system fonts until `.woff2` assets are committed). All bracketed placeholders (`[+60 number]`, `[shared club email]`, `[Day, time, place]`, `[Year]`, Malay policy wording, real prices, real photos, DuitNow QR) must be rendered safely via `textContent` from Sheet `Text``Config``Photos``PaymentDestinations` data, never hardcoded.