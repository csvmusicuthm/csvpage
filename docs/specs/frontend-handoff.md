# Frontend Handoff: Club Merch Online Shop

**For:** the frontend design session. **Source of truth:** `handoff-v4.md` (if anything here disagrees with it, v4 wins; flag the difference). **Contract status:** *proposed*. It becomes frozen at the Phase 1 gate. Changes after that go through the planning session.

## 1. What you are designing
An online shop for a university club to clear leftover merch (about 266 units, 11 SKUs, two collections: **时光** and **共鸣**: tote bags, shirts, hand fans, keychains, pins). Buyers are mostly students on **phones**. Pickup on campus only. No shipping, no accounts, no card checkout. Payment is a manual **DuitNow QR** bank transfer verified by the treasurer, which is why the order and payment screens matter most.

Goals: looks like a real e-commerce shop (product grid, product pages with product + model photos, cart); bilingual **Chinese + English**; mobile-first; fast; calm and clear around money. Brand, colour, tone and photography direction are **yours to decide** with the club's assets.

## 2. What to deliver
1. Visual design for every page and state in sections 5 and 6 (mobile first at about 380 px; tablet/desktop adaptations).
2. A clickable static prototype (plain HTML/CSS/JS with fixtures from section 8 is fine) that Codex can implement against.
3. Component list, design tokens (colours, type, spacing), and all **UI strings as keyed zh/en pairs** (plus `ms` where noted).
4. A states gallery proving every state in section 6 has been designed.
5. A short list of **questions or contract changes** you need. Do not work around the contract silently.

## 3. Hard constraints
- **Static site on Cloudflare Pages.** No server code in the front end, no secrets, no build-time keys.
- Keep it light: no heavy framework required; assume plain JS or a small library. No third-party scripts, fonts or widgets **on order or payment pages** (privacy and token safety). Self-host fonts.
- **Never trust or compute prices on the client.** Show what the server returns. The client may display a running total for convenience, but the server's quote wins.
- **Never show internal data:** holders, notes, stock internals, other tabs.
- All text coming from the Sheet is rendered with `textContent` (no HTML from content). Images only from the URLs the API returns: product/collection photos are **same-origin paths** (`/photos/…`), and the payment QR arrives **inline as a `data:` URL**. Never reference Google Drive image URLs (they cannot be embedded cross-site). Photos appear 1-2 minutes after staff approve them, so show a placeholder on load error. CSP is `img-src 'self' data:`.
- Dark mode is not needed.
- Accessibility basics: touch targets at least 44 px, contrast, keyboard operable, visible focus, alt text from the API, language attributes (`lang="zh"`/`en`), readable error messages in both languages.

## 4. How the page talks to the backend
One backend base URL (Apps Script web app): `API_URL` (config constant).

- **Transport:** `GET API_URL?op=catalogue` for public reads; **POST** (body `Content-Type: text/plain`, JSON text) for everything else. POST avoids CORS preflight. **Tokens and the request ID are only ever in the POST body, never in a query string.**
- **Every response is HTTP 200 with a JSON envelope:** success `{"ok":true,"data":{…}}`, failure `{"ok":false,"error":{"code":"…","message":"…","detail":{…}}}`.
- **Unknown outcome:** if the response is not valid JSON, times out, or the network fails, treat it as **"unknown outcome"**, never as a plain failure. For `order.create` and `order.uploadReceipt`, **retry with the same `request_id`** (idempotent). Show "Checking your order…" and not "Failed", until confirmed.
- **Links:**
  - Order page: `/order#o=<order_id>&t=<token>`. The credential is in the **URL fragment** (never sent to servers or `Referer`).
  - During checkout, put the checkout `request_id` in the fragment too: `#r=<request_id>` via `history.replaceState`, **and** in `localStorage` (wrapped in try/catch; the page must work without it). After a refresh, the page recovers the request and shows the result.
  - After a successful `order.create`, replace the URL with the order link so refresh and the back button keep showing the order.
- Receipt images are compressed client-side before upload (longest side 1600 px, JPEG, about 1.5 MB or less; PNG/PDF allowed; HEIC is not). Sent as base64 in the JSON body.

### Operations
| `op` | Method | Purpose |
|---|---|---|
| `catalogue` | GET | published snapshot + live availability + content + slots + shop state |
| `order.create` | POST | create an order (idempotent by `request_id`) |
| `order.get` | POST | order status by `{order_id, token}` |
| `order.cancel` | POST | cancel own **pending** order |
| `order.requestCancel` | POST | ask staff to cancel after a receipt was submitted |
| `order.uploadReceipt` | POST | upload a payment receipt |
| `order.reschedule` | POST | change the pickup slot |
| `order.find` | POST | "find my order": always the same generic reply; emails the existing link |

### Error codes the UI must handle
`SHOP_CLOSED`, `SHOP_PAUSED` (message from the server), `PRICE_CHANGED` (carries the new quote: show it and ask to reconfirm), `REQUEST_CONFLICT`, `UNAVAILABLE` (carries which lines failed), `INVALID_INPUT` (carries per-field errors), `LIMIT_REACHED`, `SLOT_FULL`, `SLOT_INVALID`, `TOKEN_INVALID`, `NOT_FOUND` (deliberately vague), `FILE_REJECTED`, `UPLOAD_LIMIT`, `BUSY` (the server is busy: automatically retry once, then ask the buyer to try again), `INTERNAL`.

## 5. Pages and flows
1. **Home:** shop banner or announcements (date-limited), collections 时光 / 共鸣, featured products. Shows a clear banner when the shop is `closed` or `paused`.
2. **Collection page:** grid of products with price and a sold-out/low-stock indicator.
3. **Product page:** photo gallery (product + model photos), name zh/en, price, **variant selector** (e.g. shirt sizes S/M/L/2XL, each with its own availability), description, materials, **size guide** table for shirts, quantity, add to cart. Sold-out variants are disabled but visible.
4. **Cart:** lines, quantities, per-line availability warnings, running total (display only).
5. **Checkout:** name, WhatsApp number (Malaysian mobile numbers only; clear error otherwise), email, **pickup slot** picker (shows date, time, location, how many spaces remain if the server says so), privacy notice and policy link with a required consent tick (versions come from the server), review of the **quote** (the server's price/total). Submit → `order.create`.
6. **Order confirmation / payment instructions** (the same as the order page when pending): see 5.1.
7. **Order status page** (the fragment link): the buyer's single home for their order; see section 6 for each state.
8. **Find my order:** one field (email or WhatsApp); always shows the same message ("If an order matches, we've emailed the link").
9. **FAQ / policy / privacy notice:** content from the Text keys (privacy notice and refund policy exist in **zh, en, and ms**).
10. **Closed / paused:** friendly message; existing buyers can still reach their order link.

### 5.1 Payment instructions (most important screen)
Must make all of this unmissable and easy on a phone:
- **Amount to pay**, large, with a copy button. State that the buyer **types this exact amount** in their banking app (the QR does not contain it).
- **Reference to use = the order ID**, with a copy button. State that it goes in the payment reference.
- The **DuitNow QR image**, the **recipient name** (so buyers understand why a club purchase goes to a person), a **"save QR image"** button (works from the inline `data:` image via a download link), and fallback bank details.
- **Same-phone help** (most buyers are paying on the phone showing the QR): short, collapsible instructions for saving the QR and scanning/importing it from the gallery in common Malaysian banking apps (text comes from the `payment_help_banking_apps` key; keep the layout flexible).
- A **deadline**: "your order is held until <time>" (server gives `expires_at`) and the instruction to **upload the receipt right after paying**.
- **Upload receipt** control (camera or gallery), with a progress/retry state and a "receipt received" confirmation. Never display the receipt image back.
- A visible "save this link / we've emailed it" note (the order link works as the buyer's login).

## 6. Order display states (the server sends `display_state`; the client only renders it)
| `display_state` | Meaning to the buyer | Primary UI |
|---|---|---|
| `awaiting_payment` | Held until `expires_at`; not paid yet | Payment instructions, upload receipt, cancel, reschedule |
| `awaiting_verification` | Receipt/payment received; the treasurer is checking | Reassurance, reschedule, request cancel (no new upload prompt) |
| `paid` | Payment confirmed; pickup details | Slot, "not ready yet" note if the slot isn't confirmed |
| `ready_for_pickup` | Ready at the booked slot | Slot, location, **pickup code** (large; needed to collect) |
| `needs_new_slot` | Slot changed or cancelled by the club | Prominent slot picker |
| `collected` | Done | Receipt-style summary |
| `expired` | Hold ended without payment | Explain; if they already paid, upload a receipt or contact the committee (`late_receipt` possible) |
| `cancelled` | Cancelled | Summary; contact the committee if money was sent |
| `refund_pending` | A refund is being processed manually | Plain explanation |
| `refunded` | Refund sent | Summary |

Order payload fields that drive extra messages: `flags` (e.g. `late_receipt`, `cancel_requested`), `can` (booleans: `upload`, `cancel`, `request_cancel`, `reschedule`), `amount_due_sen`. **The server decides what is allowed; the UI only shows the buttons where `can.* = true`.**

Other global states: shop `closed`, shop `paused` (server message), sold out / low stock / per-variant unavailable, item became unavailable during checkout (`UNAVAILABLE`), price changed at checkout (`PRICE_CHANGED`: show the new quote and a reconfirm button; re-submit with the **same** `request_id`), server busy, "checking your order…" for unknown outcomes, upload failed/retry, offline.

## 7. Content and language
- UI languages: **Chinese + English** (a language toggle; remember the choice, wrapped in try/catch). Product names, descriptions and collection titles come bilingual from the API (`name_zh/name_en`, etc.).
- **Malay is required** only for the privacy notice and refund/exchange policy (they appear in zh, en and ms).
- Money is returned as **integer sen** (`price_sen`, `total_sen`); format as `RM 25.00`.
- Dates/times: Asia/Kuala_Lumpur; announcement windows are inclusive from, exclusive until.
- **Required Text keys** (each with `zh`, `en`, and `ms` where marked *): `shop_name`, `tagline`, `about`, `faq`, `pickup_instructions`, `policy`*, `privacy_notice`*, `policy_version`, `closed_message`, `paused_message`, `payment_help_banking_apps`, `consent_label`, `footer_contact`, plus size guides (`SizeGuides` rows) and all UI strings.
- Policy wording to reflect (club-approved text will replace placeholders): no refunds or exchanges for change of mind or wrong size; defective or wrongly described items are remedied.

## 8. Fixtures (shapes are proposals, frozen at the Phase 1 gate)
```json
// GET ?op=catalogue  → data
{
  "version": 12,
  "shop": { "state": "open", "message": null },
  "collections": [
    { "collection_id": "shiguang", "title_zh": "时光", "title_en": "Time", "sort": 1 }
  ],
  "skus": [
    {
      "sku_id": "SG-TEE-M", "item_id": "SG-TEE", "collection_id": "shiguang",
      "name_zh": "时光衣", "name_en": "Time Tee", "variant_label": "M",
      "price_sen": 4500, "available": 21,
      "description_zh": "…", "description_en": "…", "materials": "…",
      "size_guide_key": "tee",
      "images": [ { "url": "/photos/<file_id>-800.jpg", "alt_zh": "…", "alt_en": "…" } ]
    }
  ],
  "announcements": [ { "id": "a1", "title_zh": "…", "title_en": "…", "body_zh": "…", "body_en": "…", "photo": null } ],
  "slots": [ { "slot_id": "S1", "date": "2026-11-06", "start": "18:00", "end": "20:00", "location": "…", "spaces_left": 12, "booking_cutoff": "2026-11-05T18:00:00+08:00" } ],
  "size_guides": { "tee": [ { "size": "M", "chest_cm": 52, "length_cm": 70 } ] },
  "text": { "about": { "zh": "…", "en": "…" } }
}
```
```json
// POST order.create  (body as text/plain JSON)
{ "op": "order.create", "request_id": "uuid", "quoted_version": 12, "quoted_total_sen": 9000,
  "lines": [ { "sku_id": "SG-TEE-M", "qty": 2 } ],
  "name": "…", "whatsapp": "012-3456789", "email": "…@…", "slot_id": "S1",
  "consent_policy_version": "2026-10-a" }
// → ok data
{ "order": { "order_id": "MSH-0042", "token": "…", "display_state": "awaiting_payment",
  "expires_at": "2026-10-29T14:00:00+08:00", "total_sen": 9000, "amount_due_sen": 9000,
  "lines": [ { "name_zh": "…", "name_en": "…", "variant_label": "M", "qty": 2, "unit_price_sen": 4500 } ],
  "slot": { "date": "…", "start": "…", "end": "…", "location": "…" },
  "payment": { "recipient_name": "…", "qr_data_url": "data:image/png;base64,…", "fallback_details": "…", "reference": "MSH-0042" },
  "receipt_status": "none", "pickup_code": null, "flags": [],
  "can": { "upload": true, "cancel": true, "request_cancel": false, "reschedule": true } } }
// → error example
{ "ok": false, "error": { "code": "PRICE_CHANGED", "message": "…", "detail": { "version": 13, "total_sen": 9500, "lines": [ … ] } } }
```
The `token` is returned by `order.create` and by a retry with the same `request_id`. The page builds the order link from it and never stores it anywhere except the URL fragment.

## 9. Do and don't
- **Do** let the server drive states, buttons and money figures. **Do** design for slow, flaky mobile connections: skeletons, retry, never lose the user's cart or form input.
- **Do** keep the pay-then-upload path short and forgiving: buyers leave to their banking app and come back.
- **Don't** write the order ID or token into logs, analytics, console output or share cards. **Don't** add third-party trackers, chat widgets or embeds.
- **Don't** invent states, statuses or API fields. Ask.

## 10. Open items for you to decide or ask
Brand identity, photography direction, tone, layout, copy, and anything in the contract that blocks a good experience. Send contract questions back so the planning session can resolve them before the Phase 1 freeze.
