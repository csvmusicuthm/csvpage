# CONTRACT Amendment v4.2-W1: Bundles (DRAFT for review)

**Base:** frozen `CONTRACT.md` (Phase 1 gate), `handoff-v4.md`, `FRONTEND_ADDENDUM.md`.
**Status:** draft. The frozen `CONTRACT.md` itself was not available when this was written. Field names are taken from Addendum §1.6 and handoff-v4; **reconcile names, error-code registry and envelope details against the real file before freezing.**
**Plan reference:** v4.2 Plan v1.1 §3. Tests: T68–T71, T75, T76. Bumps `schema_version` (new value to be assigned by the tech steward).
**Pre-launch, so breaking changes are allowed; every change is listed below.**

## 1. Staff content tabs (draft content, published via snapshots)

**Bundles:** `bundle_id, name_zh, name_en, description_zh, description_en, bundle_price_sen (entered as RM in the Sheet, stored as integer sen), sort_order, active`

**BundleComponents:** `bundle_id, component_index, component_item_id, slot_label_zh, slot_label_en`
- One row per slot (one unit). A 2-shirt bundle is two rows with the same `component_item_id`.
- `(bundle_id, component_index)` unique; `component_index` starts at 1 with no gaps.

### Publish validation (v4 §5.7; a bad row keeps the previous snapshot live and is listed in Health with tab/row)
1. Each bundle has ≥ 2 slots; no orphan BundleComponents rows; no duplicate `(bundle_id, component_index)`.
2. Every `component_item_id` exists, is `is_public`, in an active collection, and has ≥ 1 sellable variant.
3. `bundle_price_sen` is a positive integer.
4. **Variant pricing rule:** `bundle_price_sen <= min_possible_retail_sen`, where `min_possible_retail_sen = Σ over slots of (lowest unit_price_sen among that slot item's sellable variants)`. This guarantees `savings_sen >= 0` for every size combination. (If all sellable variants of an item share one price, the savings are exact.)
5. Bilingual names present; 理事服 items are never bundleable.

## 2. `catalogue` response: new `bundles[]`

```json
{
  "bundles": [{
    "bundle_id": "BND-01",
    "name_zh": "…", "name_en": "…",
    "description_zh": "…", "description_en": "…",
    "sort": 1,
    "price_sen": 6000,
    "min_retail_sen": 7000,
    "savings_sen": 1000,
    "sellable": true,
    "available": true,
    "slots": [
      { "component_index": 1, "item_id": "SG-TEE", "slot_label_zh": "…", "slot_label_en": "Shirt 1",
        "options": [
          { "sku_id": "SG-TEE-M", "variant_label": "M", "unit_price_sen": 3500, "available": 1 },
          { "sku_id": "SG-TEE-L", "variant_label": "L", "unit_price_sen": 3500, "available": 4 }
        ] },
      { "component_index": 2, "item_id": "SG-TEE", "slot_label_en": "Shirt 2", "options": [ "…same options…" ] }
    ]
  }]
}
```
- `savings_sen` = `min_retail_sen - price_sen` (a guaranteed lower bound, so "Save RM X" is true for every combination). The exact savings for a chosen combination is `Σ retail of chosen − price_sen` and is returned on the order (section 4).
- `available` (per option) is the public `max(0, available)` per SKU, as in v4 §5.3.
- **Bundle `available`/`sellable`:** `sellable` = bundle active ∧ every slot has at least one sellable variant ∧ no slot references a non-public item or inactive collection. `available` = for each item with k slots, `Σ available` over its sellable variants `>= k`. Different items use different SKUs, so no cross-item check is needed.
- Live per-SKU counts are display-only; checkout re-checks under the lock (v4 §5.5 step 4, T18).

## 3. `order.create`: bundle lines

`lines[]` becomes a union. Entries without `type` are SKU lines, exactly as in v4.
```json
{ "request_id": "…",
  "lines": [
    { "sku_id": "SG-FAN-01", "qty": 2 },
    { "type": "bundle", "bundle_id": "BND-01",
      "slots": [ { "component_index": 1, "sku_id": "SG-TEE-M" },
                 { "component_index": 2, "sku_id": "SG-TEE-L" } ] }
  ],
  "quoted_version": 12, "quoted_total_sen": 12000, "…": "…" }
```
- **One bundle entry = one bundle instance (qty is always 1).** For three bundles, send three entries.
- **Server validation, under the lock:**
  1. Every slot of the bundle is present exactly once; each `sku_id` belongs to that slot's item and is sellable; bundle sellable.
  2. **Aggregate required quantity per `sku_id` across the whole order** (standalone lines + every bundle instance's slots), then check fresh availability and caps. Two slots on the same SKU need `available >= 2`; M + L needs `>= 1` each.
  3. Caps (§5.6) count every slot as one unit toward per-order unit limits and aggregated per-SKU caps.
- **Fingerprint (§5.5):** canonical hash of {aggregated standalone lines, bundle instances as `(bundle_id, [(component_index, sku_id)] ordered by component_index)` sorted canonically, normalised contact, slot_id}. Quote fields stay excluded.
- **`bundle_instance_id`:** derived deterministically as `<order_id>-B<n>`, where `n` is the position of the instance after canonical sorting, so retries with the same `request_id` return the same ids.
- **Quote:** server total = Σ standalone lines + `price_sen` per bundle instance. A changed bundle price or version returns `PRICE_CHANGED` with the new quote (bundle lines included); reconfirm sends the same `request_id` (T70).
- **New error codes:** `BUNDLE_INVALID` (unknown bundle, incomplete or mismatched slots; `detail` lists problems) and `BUNDLE_UNAVAILABLE` (`detail.sku_ids` lists the failing SKUs). Both use the HTTP-200 JSON envelope. Reuse existing codes for caps and sold out.

## 4. `order.get` / `order.create` response

- `lines[]` gains `bundle_id` (nullable), `bundle_instance_id` (nullable), `component_index` (nullable). For bundle lines: `qty = 1`, `unit_price_sen` = allocated price.
- New `bundles[]` on `order` (one entry per instance): `bundle_instance_id, bundle_id, name_zh, name_en, price_sen, retail_sen (Σ retail of chosen SKUs), savings_sen (retail_sen − price_sen)`.
- `total_sen` is unchanged in meaning. The order page groups lines under their bundle and shows the bundle name and price, not the per-line allocated prices.

## 5. Price allocation (server-side, at the snapshot version)

For each bundle instance, with `retail_i` = the chosen SKU's `unit_price_sen` for slot `i`:
`allocated_i = floor(bundle_price_sen × retail_i / Σ retail_j)`; any remainder goes to the **last slot in order `(component_index, sku_id)`**. Σ allocated = `bundle_price_sen` exactly (T68). Prices are positive by validation, so Σ retail is never 0.

## 6. Refunds and reporting

- Each bundle line is a normal order line with its allocated price, so StockLedger deductions, per-SKU revenue and partial refunds of one component work unchanged. Refunding one component refunds only its allocated sen (T71). Refund recording stays manual (v4 §5.4).

## 7. Frontend behaviour (for FRONTEND_ADDENDUM entries)

- **Same-item slot picker:** keep a live count per `sku_id` across the buyer's selected slots, so M + M is blocked when only one M remains while M + L stays allowed. The server remains authoritative (T76).
- "Add bundle" stays disabled until every slot has a size selected. Upsell and cart banners never silently change the cart.
- Bundle room matches existing collection rooms; the approved grid (2→3→4) and the 3 Dec compact art-behind-title sections are unchanged.
- Show "Save RM X" from catalogue `savings_sen`; show exact savings on the cart/order page when the combination is known.

## 8. Other documents to update

Data dictionary (§6), backup/restore scope (§5.13), retention table (§5.9), Health listing of invalid bundle rows and bundles with negative component `available`, Addendum entries for new fields and error banners (`BUNDLE_INVALID`, `BUNDLE_UNAVAILABLE`, bilingual wording), fixtures for mock-mode development (include a bundle with two same-item slots and one with different items).

## 9. Test mapping

| ID | Verifies |
|---|---|
| T68 | Allocation sums exactly; deterministic remainder line |
| T69 | Unavailable/unsellable bundles; 理事服 and inactive collections never bundleable; invalid rows keep the previous snapshot live; price rule (`bundle_price_sen <= min_possible_retail_sen`) enforced at publish |
| T70 | Same `request_id` retry returns the same order and `bundle_instance_id`s; `PRICE_CHANGED` then reconfirm |
| T71 | Partial refund of one component |
| T75 | Last-unit race with a bundle component |
| T76 | Duplicate-SKU slots: aggregated availability at display and at checkout, across standalone lines + bundle slots |

## 10. Open items to reconcile with the real `CONTRACT.md`

1. Exact names of existing fields (`lines[].qty`, `unit_price_sen`, `quoted_*`) and the error-code registry format.
2. Whether `catalogue` already exposes per-SKU `available` as a number (assumed).
3. The value of the new `schema_version` and the supported range for rollback.
