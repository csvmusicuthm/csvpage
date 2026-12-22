# CSV Store v4.2 Plan v1.1 (freeze candidate)

**Supersedes:** `CSV Store v4.2 Pre-Launch Plan.md`. **Status:** scope, phasing and buyer-checkout decision approved by the president on 7 Dec; this version applies the requested patches and answers the two open questions.
**Binding base:** `handoff-v4.md`, `FRONTEND_ADDENDUM.md`, `FRONTEND_SPEC.md`, `DESIGN_TOKENS.md`. Where this plan is silent, v4 wins. Any change to policy, money handling, the data model or a v4 section-5 rule must be escalated (v4 §0.2).
**Context:** v4 is built; the shop is closed and in testing. No live data, so breaking contract changes are allowed now, but every v4 gate is re-passed on the integrated system before launch.

## 1. Scope (frozen)

**In:** Bundles; `/admin` hub (read-only first, then writes via CommandLog); admin auth (Cloudflare Access preferred, custom passcode + KV lockout as fallback).
**Out:** campus delivery, `sale_price`, Turnstile, pagination, storefront proxy (buyer checkout keeps calling Apps Script directly; Pages Functions serve only `/api/admin/*`).
**Freeze rule:** nothing enters after approval. New ideas go to a later wave.

## 2. Phases

Order: W0 → W1 → W2A → W2B → W3. W0 runs alongside the W1 `CONTRACT.md` amendment. W2B does not start until W1 passes.

| Phase | Work | Tests | Gate evidence |
|---|---|---|---|
| **W0 Feasibility** (no production change) | See W0 checklist below | none (written results) | One-page result per item; auth approach chosen |
| **W1 Bundles** | `CONTRACT.md` amendment; Bundles and BundleComponents tabs; publish validation; allocation; availability; cart/checkout/order page; frontend bundle room and upsells | **T68–T71, T75, T76** | Amended contract frozen; tests pass on fixtures then real backend |
| **W2A Admin read-only** | Auth; Overview/Health; Orders queue; Stock view; receipt viewer with view logging; WhatsApp link; Sync Store Now = `publish` | **T67, T74**; **T73 only if W0 falls back to custom auth** | Tests pass |
| **W2B Admin writes** | `admin_command` endpoint → CommandLog; money/order actions in section 4; adjust_stock; bundle/banner editor; pause/resume | **T72** | Tests pass |
| **W3 Integration and launch** | Full re-run of v4 P1–P4 plus all new tests; v4 Phase 5 drills (successor, restore, rollback after schema change); production smoke test with a test SKU and a test bundle; launch checklist (section 6) | all | v4 §9 gate evidence |

### W0 checklist (all on a test deployment, nothing touches production)

1. **Cloudflare Access on `pages.dev`:** confirm Access can protect `/admin` and `/api/admin/*` on the production hostname (or note the workaround).
2. **JWT verification in Pages Functions:** verify the `Cf-Access-Jwt-Assertion` signature against the team's Access JWKS (cache the keys, handle key rotation); check `iss`, `aud` (the Access application tag) and `exp`; derive the admin identity from the verified email claim and map it to an `admin_id` allowlist (decide where that allowlist lives). Reject any request without a valid JWT even though Access sits in front. A `proxy_secret` is still sent in the **POST JSON body** to GAS (never headers), and GAS returns HTTP 200 with `{ok:false, error:{code:"UNAUTHORIZED_PROXY"}}` on failure. Confirm `/api/admin/*` is covered by the Access policy.
3. **Custom-auth fallback (only if Access fails):** PBKDF2 within the free CPU limit; KV lockout behaviour (eventual consistency: test "slows down", not "stops at exactly N"); where hashes live so editors cannot read them.
4. **Receipt fetch, images and PDFs:** authenticated, uncached (`Cache-Control: no-store`); GAS returns file bytes through the Function; test the largest allowed size for both JPG/PNG and **PDF bank receipts**; confirm the size cap in Config fits the GAS response limit.
5. **`/admin` CSP for receipts:** `img-src 'self' data: blob:`; for PDFs either `frame-src 'self' blob:` (iframe/object) or a blob download. Test on a real phone (iOS Safari handles PDFs in iframes poorly, so a download/open-in-new-tab fallback may be needed); no inline scripts or styles.
6. **`admin_command` feasibility:** an authenticated call writes a CommandLog row (payload, hash, `admin_id`, `source=admin`) and processes it once under the lock; replay with the same command id is a no-op.
7. **Cloudflare free-tier limits:** Functions requests/day, KV writes/day (only if custom auth), CPU time.

## 3. Bundles: contract and data model

**Tab layout (recommended and adopted): two tabs, Bundles + BundleComponents.** This matches v4's existing header-plus-children pattern (Collections/Merch, SizeGuides). It avoids comma-separated ID strings, makes duplicate slots natural, and gives publish validation precise tab/row references for Health.

- **Bundles:** `bundle_id, name_zh, name_en, description_zh, description_en, bundle_price_sen (shown as RM), sort_order, active`
- **BundleComponents:** `bundle_id, component_index, component_item_id, slot_label_zh, slot_label_en`. **One row per slot (one unit)**, so a "2-shirt bundle" is two rows of the same `item_id`, and the buyer chooses a size per slot. There is no `qty` column.
- **Publish validation (§5.7):** each bundle has ≥2 slots; `(bundle_id, component_index)` unique; no orphan component rows; every `component_item_id` exists and has sellable variants; price > 0; `savings_sen ≥ 0` computed against retail at the snapshot version; bilingual fields present. A bad row keeps the previous snapshot live and appears in Health with tab/row.
- **Sellability:** `sellable(bundle)` = bundle active ∧ every slot has at least one sellable variant ∧ no slot references a non-public item (理事服 can never be bundled) ∧ no inactive collection involved.
- **Availability (display):** aggregate the required quantity **per `sku_id` within the bundle first**, then compare with stock. Two slots resolved to the same size need `available ≥ 2`, not `≥ 1` twice. Per-slot display availability is computed per item/variant; the bundle shows sold out when no valid slot assignment exists.
- **Availability (checkout, under the lock):** aggregate across the **whole order** (standalone lines, other bundle instances, this bundle's slots) by `sku_id`, and check fresh availability and caps (§5.5 step 4, §5.6).
- **Allocation:** each slot's retail = its chosen SKU's `unit_price_sen` at the snapshot version. `allocated_i = floor(bundle_price_sen × retail_i / Σ retail)`. Any remainder goes to the **last slot in order `(component_index, sku_id)`** (deterministic tie-break). Guard Σ retail = 0.
- **Order lines:** one line per slot, with its allocated `unit_price_sen`, `bundle_id`, `bundle_instance_id`, `component_index`. StockLedger deductions, per-SKU revenue and partial refunds of a single component stay correct.
- **`order.create`:** bundle selections in `lines` (`bundle_id`, per-slot `sku_id`). The server derives a deterministic `bundle_instance_id` from the canonicalised request, so retries with the same `request_id` keep the same fingerprint (no `REQUEST_CONFLICT`). Quote fields stay excluded from the fingerprint; `PRICE_CHANGED` then reconfirm works as in v4.
- **`order.get` lines and catalogue snapshot:** add `bundle_id`, `bundle_instance_id`, `component_index` to lines; add resolved `bundles[]` (slots, `savings_sen`, display availability) to the snapshot. The order page groups lines by bundle.
- **Caps:** bundle slots count toward aggregated quantity and per-order unit caps.
- **Health:** flag bundles whose components have negative `available`; list invalid Bundles/BundleComponents rows.
- **Also update:** data dictionary (§6), backup/restore scope (§5.13), retention table (§5.9), Addendum entries for the new fields.
- **Frontend:** keep the collection-room layout, 2→3→4 grid and the 3 Dec compact art-behind-title sections. Bundles get their own room matching existing rooms; inline and cart upsells never silently change the cart.

## 4. Admin design rules

- **One write path.** Every mutating action calls a single `admin_command` endpoint → CommandLog (payload, hash, `admin_id`, `source=admin`) → processed once under the lock → result returned. The Sheet path keeps its own rows (`source=sheet`). The Health "row hash changed" check applies only to Sheet rows.
- **W2B `/admin` action set (approved):** `confirm_payment`, `mark_reviewed`, `reject_receipt`, `cancel`, `reinstate`, `mark_collected`, plus `adjust_stock`, bundle/banner editing, and pause/resume.
- **Stays in Sheets (Actions rows):** `assign_slot`, `reissue_link`, `resend_email`, `correct_email`, `reissue_instructions`, `override_flag` beyond what `confirm_payment` shows, `void_entry`.
- **Money recording stays in PaymentEntries (Sheets).** This fits cleanly because both paths call the same server functions under the same lock and write CommandLog. Three small additions keep it clean:
  1. `/admin` shows derived balances on every order (`gross_paid`, `net_retained`, `amount_due`, `refund_owed`) and a clear state when `confirm_payment` is refused: "No payment recorded yet, or a PaymentEntries row is still processing; record it in the Sheet and retry." (Sheet `onEdit` is immediate; the sweep covers pastes.)
  2. Orders needing treasurer work in Sheets (receipt uploaded but no payment recorded; `refund_owed`) are surfaced as to-do items in the Orders queue and the daily digest, with a pointer to PaymentEntries.
  3. `override` in `confirm_payment` requires a reason and still cannot bypass Σ allocations ≤ txn amount (enforced server-side, as in v4 §5.4).
- **Mark collected:** requires the pickup code; the UI says not to hand over goods until the result is `APPLIED` (§5.12).
- **Auth:** per W0 outcome. Always verify the Access JWT (or session) in the Function; always send the backend secret in the POST body.
- **Receipt viewer:** admin-only, `no-store`, every view logged (actor, order, time); see W0 item 5 for CSP.
- **If custom auth:** HttpOnly, Secure, SameSite=Strict cookie plus CSRF protection; hashes unreadable by editors; per-account exponential lockout.
- **Rendering:** buyer-controlled text only via `textContent` (§5.6).
- **Revenue metric:** Σ `net_retained` on non-`is_test` orders, in RM.
- **WhatsApp text:** order ID and pickup slot only; never the link token or pickup code; `wa.me` takes digits without `+`.
- **Secrets:** club-account vault (not one person's password manager); rotation steps for each secret in the tech steward guide.
- **Fallback if `/admin` is down:** staff use command rows (PaymentEntries/Actions).

## 5. Tests (new IDs from T67; v4 uses T01–T66)

| ID | Phase | Scenario |
|---|---|---|
| T67 | W2A | Admin API rejects missing, forged or expired credentials (including a JWT with the wrong `aud` or signature); no data in the response |
| T68 | W1 | Bundle allocation sums exactly to `bundle_price_sen`; remainder on the last slot by `(component_index, sku_id)` |
| T69 | W1 | Bundle unavailable when no valid slot assignment exists; 理事服 and inactive collections never bundleable; invalid Bundles/BundleComponents row keeps the previous snapshot live |
| T70 | W1 | Bundle retry with the same `request_id` returns the same order; `PRICE_CHANGED` then reconfirm works |
| T71 | W1 | Partial refund of one bundle component refunds only its allocated sen; stock and ledger correct |
| T72 | W2B | `/admin` commands recorded in CommandLog once; replay is a no-op; `confirm_payment` parity with the Sheet path; `mark_reviewed` clears `staff_backlog`; refused confirm when no payment is recorded shows the correct message |
| T73 | W2A (only if custom auth) | Admin lockout slows repeated failures per account; a second admin on the same IP is unaffected |
| T74 | W2A | Receipt endpoint (image and PDF): auth required, `no-store`, unreachable from buyer routes, view is logged |
| T75 | W1 | Bundle last-unit race: two checkouts for the final component unit give one success and one clean rejection |
| T76 | W1 | Bundle with duplicate-SKU slots: availability requires aggregated quantity; checkout aggregates across the whole order (standalone lines plus bundle slots) |

## 6. Launch checklist additions (v4 §11)

- [ ] Auth approach decided and documented; committee admin accounts created; removal process in the term handover checklist
- [ ] Admin secrets in the club vault; rotation tested
- [ ] README and the Sheets & Operations Handbook updated for bundles, `/admin`, and which money actions stay in PaymentEntries
- [ ] Test bundle (non-public, test-SKU components) run through order → pay → confirm → collect → refund; records kept in the ledger
- [ ] Bundle partial-refund path tested
- [ ] `schema_version` bumped; rollback after schema change retested
- [ ] All v4 gates re-run on the integrated system; evidence archived

## 7. Risks to watch

- W2B is the largest item; ship W2A first so the committee can use it while W2B is built.
- Bundles touch money, stock and the contract at once; W1 is its own gate.
- Any change to buyer transport or CSP reopens v4 Phase 0 items; the buyer path stays untouched.
- Cloudflare free-tier limits (Functions requests, KV writes, CPU time) are confirmed in W0.
