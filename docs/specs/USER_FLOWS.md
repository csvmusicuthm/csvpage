# USER_FLOWS.md — buyer journeys

Business logic is owned by `handoff-v4.md`. Where this file and v4 differ, v4 wins. All API calls follow the envelope `{ok,data}` / `{ok:false,error:{code,message,detail}}`; HTTP is always 200. Only `?op=catalogue` is GET; everything else is POST `text/plain` JSON.
Status: **[A]** approved design · **[P]** prototype/proposed, needs sign-off · **[N]** not designed.

## 1. Shopping [A]
1. Land on /shop: `catalogue` (skeleton while loading [A] Fallback board). Closed/paused → banner, add buttons disabled. [P]
2. Tap tile → product sheet with its own link (SKUs grouped by `item_id`). Pick size (sold-out sizes disabled, low stock tag), quantity, Add. Client-side cap by stock; server is authoritative.
3. Cart sheet: lines, total, pickup note, Checkout. Cart lives in memory/localStorage (try/catch). Per-line warning when stock drops [P].

## 2. Checkout step 1 [A layout, P details]
Fields: name, WhatsApp (Malaysian mobile, normalised to +601x…), email, slot (shows spaces left + cutoff; full slots disabled), server quote, consent tick + privacy link + version [P].
- Inline per-field errors from `INVALID_INPUT.detail`. Focus first bad field.
- Submit → `order.create` with a fresh `request_id`. Store `request_id` in URL `#r=` via `history.replaceState` and in localStorage (try/catch).
- Success → URL becomes `/order#o=<MSH-0042>&t=<token>` (credential in fragment only), go to step 2.
- Errors: PRICE_CHANGED → show new quote, ask to confirm, resend same `request_id` [P]. UNAVAILABLE → mark failing lines [P]. SLOT_FULL/SLOT_INVALID → reload slots, keep form [P]. LIMIT_REACHED, SHOP_CLOSED/PAUSED → banner. REQUEST_CONFLICT → refresh.
- Unknown outcome (timeout, non-JSON, offline): show "Checking your order…", retry with the SAME `request_id` (idempotent). BUSY: retry once automatically.

## 3. Payment step 2 [UPDATED, P layout]
Show: exact amount + Copy; reference = order ID + Copy; QR image; note "QR does not include the amount"; recipient name; Save QR; fallback bank details; collapsible banking-app help (text key `payment_help_banking_apps`); deadline `expires_at` (KL time); upload; "save this link / we've emailed it".
Upload: pick file → compress client-side (longest side 1600 px, JPEG ≤ ~1.5 MB; PNG/PDF allowed; HEIC rejected with message) → `order.uploadReceipt` (base64 in JSON) with progress → "Receipt received" (never show the receipt back). Fail → retry button. FILE_REJECTED, UPLOAD_LIMIT messages. "Upload later" → order page.

## 4. Order page / resume [P] (order link `/order#o=&t=`)
`order.get` on load; render server-driven display state (10): awaiting_payment, awaiting_verification, paid, ready_for_pickup (large 6-digit pickup code), needs_new_slot, collected, expired, cancelled, refund_pending, refunded. Show action buttons ONLY where `can.upload|cancel|request_cancel|reschedule` is true. Flags: `late_receipt` (expired but receipt arrived), `cancel_requested`. Amount from `amount_due_sen`.
- cancel → `order.cancel`; request_cancel → `order.requestCancel`; reschedule → slot picker (new-slot picker layout **[N]**, prototype only shows the button) → `order.reschedule`.
- TOKEN_INVALID / NOT_FOUND → deliberately vague message, link to Find my order.

## 5. Find my order [P]
Replaces the dropped "My order" chip. One field (email or WhatsApp) → `order.find`. ALWAYS shows the same generic reply, whether or not a match exists. Server emails the link. Only the checkout `request_id` is recovered after a refresh; the token is never stored by the client except in the URL.

## 6. Failure matrix
| Code | UI |
|---|---|
| SHOP_CLOSED / SHOP_PAUSED | page banner, disable add/checkout |
| PRICE_CHANGED | show new quote, reconfirm, same `request_id` |
| REQUEST_CONFLICT | "already used", refresh |
| UNAVAILABLE | per-line list |
| INVALID_INPUT | per-field |
| LIMIT_REACHED | message |
| SLOT_FULL / SLOT_INVALID | reload slots |
| TOKEN_INVALID / NOT_FOUND | vague message |
| FILE_REJECTED / UPLOAD_LIMIT | upload card message |
| BUSY | auto-retry once, "Checking…" |
| INTERNAL / offline / timeout | retry button, never lose form data |
Wording for all of these in the prototype is PROPOSED (`prototype/i18n.js`); real copy may come from the Sheet Text tab.
