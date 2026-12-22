# FRONTEND_SPEC.md — CSV Music Club Store (Phase 3)

Read with `DESIGN_TOKENS.md`, `USER_FLOWS.md`, and `handoff-v4.md` (binding; wins on any conflict).
Deliverables here: `prototype/` (plain HTML/CSS/JS, fixtures, zh/en keys, states gallery), `screenshots/`, `canvas-source/` (design-editor mockups; need the editor runtime, NOT deployable).

## Status legend
- **A** approved mockup exists (canvas-source, boards listed).
- **U** approved mockup exists but must change per the approved decisions (listed under "Required changes").
- **P** layout exists only in `prototype/`, designed by me to cover a contract requirement. Needs a quick sign-off; not final art.
- **N** not designed. Codex must NOT invent it; ask first.

## Global rules
Static site on Cloudflare Pages. No accounts. Mobile first (390), desktop 1200 container. 44px targets, visible focus, keyboard operable, `lang="zh"|"en"` switched by 中/EN, readable bilingual errors. No third-party scripts/fonts/widgets on order and payment pages. No dark mode. Money `RM 25.00`. Times Asia/Kuala_Lumpur. Reduce-Transparency fallback for glass.

## Screens
| # | Screen | Status | Source |
|---|---|---|---|
| 1 | Shop home: header, pickup bar, sale banner, carousel, two collection rooms, sticky cart bar, footer | A (mobile, desktop) → U | Shop board 2, ShopDesktop 13, prototype 01 |
| 2 | Product sheet (glass, shareable link) | U (add description, materials, size-guide table) | board 3, prototype 02 |
| 3 | Cart sheet | A | board 4, prototype 03 |
| 4 | Checkout step 1 | U (consent, validation, slot capacity, quote) | board 5, prototype 04 |
| 5 | Payment step 2 | U (full rewrite) | board 6, prototype 05 |
| 6 | Order page, 10 display states | P | prototype 06-* |
| 7 | Find my order | P | prototype 07 |
| 8 | Policies (Refund, Privacy, FAQ) + Malay | U | board 16, prototype 08 |
| 9 | Loading skeleton, 404 | A | board 17 |
| 10 | Error/global states | P (wording proposed) | prototype 09 |
| 11 | Club pages: Home, Events, Gallery, About, Contact, Menu | A but **Phase 2**; not part of Phase 3 build | boards 1,7–11 |

### 1 Shop home
Order top→bottom: glass header (logo, Find my order link, 中/EN, cart with count badge, menu) · ink pickup bar · accent sale banner (only when an active announcement) · carousel (slides link to products; dots; arrows on desktop; pause control) · 时光 room · 共鸣 room · sticky glass cart bar `N items · RM x` (hidden when empty) · footer.
Tiles: art 4:5, name, price. Tag priority: sold out > sale > low stock (≤5, shows the lowest size with stock). Sold-out tiles stay visible and open the sheet with Add disabled.
Footer: logo, contact rows, pickup+payment box, policy links, small print. Placeholders in [brackets] come from Sheet Text/Config.
### 2 Product sheet
Bottom sheet mobile (grabber, radius 28, scrim; Esc/scrim/swipe-down close); centered 560 dialog desktop. Content: swipeable gallery (front/back), name, price (+compare price if provided), description, materials, size buttons (only for sized SKUs; sold out = disabled + strike; low stock shows "Only n left"), size-guide link, quantity stepper (1..stock), Add (`Add to cart · RM x`, disabled until size chosen). Trap focus; return focus to the tile. URL: `/shop/<item_id>`.
### 4 Checkout
Single column max 560. Errors: top notice + per-field message, focus first invalid. WhatsApp validation: `^(\+?60|0)1\d{8,9}$` after stripping spaces/dashes. Slot buttons show label, spaces left, cutoff; full slot disabled. Server-computed quote (client never authoritative). Consent tick required, privacy link, version string from server.
### 5 Payment
Exact order: amount+Copy → reference (order ID)+Copy → QR → "QR does not include the amount" → recipient → Save QR → manual bank details (collapsed) → banking-app help (collapsed, `payment_help_banking_apps`) → deadline → upload card (idle / progress / fail+retry / received) → save-link note. Copy shows a "Copied" toast (role=status). Never display the uploaded receipt.
### 6 Order page
Header: order ID + status chip. Large 6-digit pickup code only in `ready_for_pickup`. Buttons strictly from `can.*`. `expired` + `late_receipt` shows the manual-review notice. `cancel_requested` shows waiting notice. Refund wording always visible at the bottom.
**N inside 6:** the new-slot picker for `needs_new_slot`/reschedule (reuse checkout slot buttons; confirm with planning), the cancel confirmation dialog, refund amount/timeline copy.

## Required changes to canvas mockups (approved decisions)
1. Prices two decimals everywhere. 2. Order IDs `MSH-0042` format (Pay board shows `A7K9Q2`). 3. Remove the "My order" chip; add "Find my order". 4. Rewrite Pay screen per §5. 5. Refund page wording per policy (zh/en/ms). 6. Product sheet extras. 7. Fonts self-hosted (no Google link in `<helmet>`). **Status:** the canvas source in `canvas-source/` still has the OLD versions of 1,2,3,4,5 unless noted in the hand-off message; **the prototype is the up-to-date reference where they differ.**

## Not designed / open (do not build until answered)
- Club-site pages as a Phase 2 contract (Events, Gallery, About, Committee, Contact, Pages tab).
- Tablet breakpoint (only 390 and 1440 reviewed). Between them: fluid grid, 2→4 columns at 900.
- Desktop versions of checkout, payment, order page (prototype uses a centered 560 column; not reviewed).
- Collection landing pages, FAQ page layout, announcement-with-photo layout.
- Carousel pause control, swipe gallery in product sheet (behaviour specified, not in prototype).
- Real product photos, logo file, 时光/共鸣 art, About text, pickup slots, QR, recipient name.
- Prices other than 时光 are placeholders.

## Contract questions for the planning session (not in v4 / frontend contract)
1. `sale_price`/compare-at: Merch has no column. Needed for the strikethrough sale tag, or drop strikethrough and show an announcement only.
2. `featured` ordering for the carousel: no field.
3. Low-stock threshold: designed as ≤5; confirm or make a Config key.
4. `max_per_order`: covered by LIMIT_REACHED; confirm the message only.
5. Club-site tabs (Events, Gallery, Committee, Club, Pages) absent from v4: Phase 2 contract.
6. Does `order.get` return line items, slot label and `expires_at`? Prototype assumes yes.
7. Does `order.find` accept email or WhatsApp, and which channel gets the link?
8. Order link scheme: prototype uses `#/order/<state>` only for fixtures; production is `/order#o=&t=`.

## Known limitations of this pack
- Fonts not bundled (download blocked here); screenshots use fallback fonts.
- Placeholder art: letters in tiles stand in for product photos.
- Prototype logic is simplified (no request_id, retries, compression); it shows layout and behaviour, not API code.
