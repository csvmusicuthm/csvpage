# CSV Store v4.2 Plan v1.2 (frozen amendment)

**Status:** FROZEN — 10 Dec 2026 (signed off after pre-freeze patches D20–D29 and independent review patches D30–D42).
**Amends:** `CSV Store v4.2 Plan v1.1.md` (frozen 7 Dec). Everything in v1.1 stays in force except where this file says otherwise.
**Source:** `csv_store_v4_2_amendment_handover_review.md` (10 Dec draft), reviewed and decided with the president on 10 Dec 2026; pre-freeze patches applied 10 Dec 2026 (D20–D29); independent review patches applied and frozen 10 Dec 2026 (D30–D42).
**Binding base (unchanged):** `handoff-v4.md` (v4.1), `FRONTEND_ADDENDUM.md`, `FRONTEND_SPEC.md`, `DESIGN_TOKENS.md`. Where this file is silent, v1.1 wins; where v1.1 is silent, v4 wins.
**Rules for agents:** cite sections and test IDs by number; never paraphrase a rule (v4 §0.1). Anything here that would change policy, money handling, the data model or a v4 §5 rule beyond what is written must be escalated (v4 §0.2).

## 0. Review findings and decisions

| # | Finding | Decision |
|---|---|---|
| D1 | Draft added work to every wave of a frozen plan without labelling it as a change | Published as v1.2 amendment. Each item tested "launch-critical?"; non-critical items moved to v4.3 (§1) |
| D2 | Cloudflare Zero Trust signup may ask for a payment method even on the free plan, conflicting with the no-card rule | No-card rule holds. If Access signup on the club account asks for any payment method (card or PayPal), W0 selects custom passcode auth and T73 enters scope (§3, W0 item 1) |
| D3 | "Admin-first, Sheets as emergency fallback" is false for v4.2: money recording stays in PaymentEntries (v1.1 §4) | Operating model reworded: v4.2 is hybrid; admin-first is the v4.3 goal (§2) |
| D4 | "Drop Drive thumbnails" looked like a §5.9 change | Not an escalation: Phase 0 P0-2b already passed on Route 2 (commit-original + `scripts/build-photos.cjs`, `sharp`); Route 1 failed (`THUMBNAIL_REDIRECT_REJECTED`, P0-PUB-05, 30 Oct). v4 §5.9 wording updated (§4.1) |
| D5 | P0-2b gate row is still PENDING EVIDENCE (sign-out was owner-attested only) | Closed in W0 before more is built on the route (T77) |
| D6 | One ~2000 px upload cap would downscale the agreed 2400×800 desktop banner art | Per-slot caps, no upscaling (§4.3) |
| D7 | Banners use separate desktop and phone crops (decided 3 Dec) | Two files per banner slot (§5.1) |
| D8 | The colour the art fades into is hardcoded today | Sampled at build time from the art's bottom rows (§5.2) |
| D9 | `focal_point` / `scrim_tone` had no defined values | Fixed enums, validated at publish (§5.1) |
| D10 | No fallback defined for an empty or broken banner slot | Current hardcoded art stays in code as the fallback (§5.3) |
| D11 | Committed originals stay in git history; raw fallback commits photo metadata | Repo private; photos with people only via the `/admin` uploader; README discloses history (§4.4) |
| D12 | Rebuilding every photo on every build grows with the photo count | Skip by hash where a build cache persists; correctness never depends on it; build time measured on Cloudflare Pages in W0 (§4.2, D22) |
| D13 | Token expiry date had no defined source | Read from GitHub's response header, never typed (§6.3) |
| D14 | Committee photos are mostly iPhone HEIC | Uploader converts HEIC where the browser can decode it natively (§6.2) |
| D15 | Receipt compression does not shorten checkout (receipts upload after `create_order`) and risks unreadable evidence | Moved to v4.3. v4.2 adds progress wording only (§7.1) |
| D16 | The 3.5 s gate had no metric, profile or run count, and was measured in W3 where a fail costs a full cycle | Defined precisely and measured in W0 (§7.2) |
| D17 | A stale `catalogue.json` would cause `PRICE_CHANGED` for every buyer during a build or after a failed one | Version-mismatch refetch and commit rules (§7.3) |
| D18 | Reducing phone testing to 3 gates dropped v4's recorded signed-out buyer journey (P3 gate, T39) | RM1 smoke test doubles as that journey; Playwright adds WebKit (§8) |
| D19 | New work had no test IDs and a subjective "renders crisply" gate | T77–T85 (§9) |
| D20 | A base64 image in `CommandLog.payload_json` exceeds the Google Sheets 50,000-character cell limit | Image goes to Drive Staging; CommandLog holds metadata only (§6.1) |
| D21 | 1600 px minimum would reject common 1080 px graphics and phone photos | Minimum 1080 px for product, announcement and size-guide photos; target stays 1600 px (§4.3) |
| D22 | Cloudflare Pages build cache keeps only listed directories, and purges after 7 days unread | Hash skip is best-effort; T80 no longer requires it on Pages (§4.2) |
| D23 | Expiry header read only at publish goes stale in quiet months and after rotation | Daily probe with distinct states (§6.3) |
| D24 | Contents API makes one commit per file; a large sweep could exceed GAS limits | Git Data API and a per-sweep cap (§4.2) |
| D25 | One half-finished banner pair could block the entire shop's publish (freezing price/stock updates) | Incomplete banner pair falls back to hardcoded default art and raises a Health warning; hard publish rejection applies only to invalid field values or wrong sort (§5.1, T78) |
| D26 | LCP could fire on static hero art instead of the GAS-backed product grid; Playwright CDP throttling is Chromium-only | Time the first product card render with `performance.mark`; run throttled T84 in Chromium only (§7.2, §8.1) |
| D27 | Removed photos stay reachable on historical Cloudflare Pages deployment URLs (`<hash>.csv-store.pages.dev`) | Add Tech Steward step to delete affected deployments on permission withdrawal; frame takedown as best-effort in README and permission wording (§4.4, §10, §11) |
| D28 | No rule for W3 T84 regression failure; subjective "looks broken" trigger lacked a measurable bar | W0 T84 decides `catalogue.json` entry; W3 is a regression gate (optimize first, else escalate to president). Subjective trigger removed and handled as loading-skeleton UX (§7.2) |
| D29 | W2B uploader and media pipeline scope vs. launch timeline | Kept in v4.2 (W2B) for late Feb / early Mar target launch alongside the club page (§1, §11) |
| D30 | Cloudflare Pages SPA fallback serves `index.html` (`HTTP 200 text/html`) for missing `/photos/*` URLs during a build, and `/photos/*` is cached `immutable` for 1 year (`B1`) | `scripts/build-photos.cjs` emits `dist/photos/404.html` so missing `/photos/*` files return `HTTP 404` while root SPA routing stays intact; sweep live checks and T80 require both `HTTP 200` and `Content-Type` matching `image/jpeg` or `image/webp` (§4.2, §9 T80) |
| D31 | Async gap between GitHub commit and Cloudflare Pages deploy lacked an intermediate status (risking immediate failure or duplicate re-commits), while auto-publishing `Snapshots` from the 5-min trigger could expose half-edited drafts (`B2`) | Add `committed` state (`commit_sha`, `committed_at`) with a 15-minute build grace window before `failed`; split sweep into Step A (verify `committed` → `published \| failed`) and Step B (commit up to `per_sweep_cap` `approved` + all removals → `committed`). Keep `Snapshots` explicit via **Sync Store Now** (`publish`); `/admin` shows `"Building on Pages…"` while `committed` and `"Ready — click Sync Store Now"` once `published` (§4.1, §4.2, §6.1, §9 T80) |
| D32 | `is_public = false` SKUs/bundles cannot be browsed or ordered on a signed-out phone (`publishSnapshot_` also rejected inactive bundles referencing inactive/non-public items), and `Orders.js` hardcodes `is_test = false` (`B3`) | `publishSnapshot_` skips active-sellability checks on `Bundles.active = FALSE` rows (still forbidding `理事服`), matching `Merch` archival. Run the signed-out RM1 phone smoke test in a brief gated pre-launch window with `is_public = true` on the RM1 test SKU and test bundle, then archive (`active = FALSE`, `is_public = FALSE`) and republish before public opening, and mark the smoke orders `is_test = TRUE` via admin/Sheet action while keeping buyer transport and `CONTRACT.md` untouched (§8.2, §10) |
| D33 | `W0.1/W0.3/W0.7` (`W0_DECISION_RECORDS.md`) and W1 Bundles (`CONTRACT.md`, `SCHEMA_VERSION_ = 2` in `Sheets.js`) are already committed in `HEAD`, colliding with `AGENTS.md` §1 hard-stops and §12 (`B4`) | Update §3 to reflect completed W0 items (`W0.1` Blocked, `W0.3` custom auth + T73 selected, `W0.7` Pass; remaining W0 = `W0.2/4/5/6` + `W0.8–W0.12`) and explicitly authorize an **in-place W1.1 `CONTRACT.md` & `schema_version = 2` (`TAB_SCHEMAS_.Photos`) addendum** (safe because no live Sheet exists yet) (§1, §3, §5.1, §11, §12) |
| D34 | Placing the photo manifest under `/photos/*` would freeze it under `immutable` caching, client manifest fetches hurt cold load, and `data.size_guides[guide_key]` is already an Array in `CONTRACT.md` (`H1`) | Emit `/photos-manifest.json` outside `/photos/*` (`Cache-Control: no-cache` in `web/_headers`); GAS fetches `/photos-manifest.json` in Sweep Step A to verify exact variants and embeds `{ widths, formats, edge_color, focal_point, scrim_tone }` into `Snapshots` / `GET ?op=catalogue`; keep `data.size_guides[guide_key]` an Array and add top-level `size_guide_images` (§4.2, §5.1, §5.2) |
| D35 | Single `hero:home` target capped the home hero to 1 slide, `2400 px` minimum blocked standard `1920 px` hero/Canva art, duplicate `(target, sort)` rows were unspecified, and multi-size items risked per-size uploads (`H2`) | Support unbounded `hero:home:<slide_id>` slides (`sort 1` = desktop, `sort 2` = phone per slide, ordered deterministically, falling back to hardcoded default slides when none are published); set desktop hero width to `1920 px` (`1920×760`) and lower desktop collection banner minimum to `1920 px` (target max `2400 px`, never upscaling); hard-reject duplicate approved `(target, sort)` rows in T78(a); `/admin` attaches product photos to the item's primary `sku_id` (§4.3, §5.1, §6.1, §9 T78/T82) |
| D36 | Renaming `photos/` to `media-src/` broke alignment with `scripts/build-photos.cjs`, `Publishing.js`, and `AGENTS.md`, and Git Data API `"sha": null` returns `422` if a deleted path is absent from `base_tree` (`H3`) | Keep `photos/` as the repo source directory; read `HEAD`'s `photos/` tree first and emit `"sha": null` only for paths actually present in `base_tree` (treating already-absent files as idempotently removed) (§4.1, §4.2) |
| D37 | `syncPhotos_` mutated `Photos` outside `ScriptLock`, `stage_photo` said `request_id` instead of `command_id` and risked duplicate Drive staging files, and the daily GitHub probe ran inside `ScriptLock` while `Hardening.js` gave `Config.github_token_expires_at` priority over Script Properties (`H4`) | `syncPhotos_` does Drive/GitHub/HTTP I/O outside `ScriptLock`, then acquires `ScriptLock` to re-locate by `file_id`, re-check `approved`, and write status; `stage_photo` uses `command_id`, checks `CommandLog` before Drive write, and Phase 4 orphan cleanup sweeps unreferenced Photos Staging files; daily `rate_limit` probe runs outside `ScriptLock`, Script Properties overrides `Config.github_token_expires_at`, and header timestamps normalize to ISO-8601 (§4.2, §6.1, §6.3, §9 T79/T81) |
| D38 | `Catalogue.js`'s 60 s `CacheService` TTL would mask cold reads if T84's 20 runs execute back-to-back | Require `≥ 65 s` spacing between the 20 T84 runs plus `≥ 15 min` idle gaps (§7.2, §9 T84) |
| D39 | A single ~5 MB source cap would reject unedited phone photos and `2400×800` PNGs before browser-side downscaling | Separate the local browser picker limit (~20–25 MB before client-side downscaling) from the post-encode wire cap (`W0.8` result; ~5 MB raw Drive fallback) (§4.3, §6.2) |
| D40 | iOS `<input accept>` auto-transcodes Camera Roll HEIC differently from drag-and-drop or Android Chrome | `W0.12` tests both `<input accept="image/jpeg,image/png,image/webp">` picker auto-transcoding and drag-and-drop on iOS Safari and Android Chrome (§3 W0.12, §6.2) |
| D41 | Cloudflare Pages blocks deleting the currently active production deployment | Tech Steward deletes old deployments *only after* the removal commit finishes deploying as the new active production deployment (§4.4, §10) |
| D42 | Incomplete-banner Health warnings lacked a deterministic key and clearing rule | Use `alert_key` `banner_incomplete:<target>` and clear it automatically once the missing file publishes or both files are unapproved (§5.1, §9 T78) |

## 1. Scope (amends v1.1 §1)

v1.1 §1 "In" stays. This amendment adds only the following, each placed in an existing wave:

| Item | Wave | Note |
|---|---|---|
| Upload-size and batch-cap benchmark | W0 | Sets the uploader wire ceiling and the per-sweep cap (`W0.8`) |
| Close P0-2b evidence | W0 | T77 (`W0.9`) |
| Cold-load latency measurement | W0 | T84 (`W0.11`); decides `catalogue.json` timing (§7.2) |
| Banner-slot fields, Photos targets, and inactive-bundle archival rule | W1 (`W1.1` in-place addendum) | Folded into the single `schema_version = 2` bump (`TAB_SCHEMAS_.Photos` + `CONTRACT.md` in-place addendum authorized per D33) |
| 45-day token banner | W2A | |
| `/admin` photo and banner uploader + two-step batched media pipeline | W2B | Implements v1.1's already-approved "bundle/banner editor" (kept in v4.2 for late Feb / early Mar launch) |
| Playwright suite (Chromium + WebKit) | W3 | |
| Checkout progress wording | W3 | Copy only; buyer transport unchanged |

Moved to v4.3: client-side receipt compression; `catalogue.json` (unless the W0 gate fails, §7.2); plus the v4.3 items already listed in the draft (catalog/SKU/slot CRUD in `/admin`, routine payment and refund recording in `/admin`).

v1.1 §1 "Out" is unchanged. The freeze rule in v1.1 §1 now applies to v1.2.

## 2. Constraints and operating model

1. **Zero-code handover floor:** future committees run routine drops without opening GitHub or source code.
2. **Operating model for v4.2 (hybrid):**
   - `/admin`: review, `confirm_payment`, `reject_receipt`, `cancel`/`reinstate`, `mark_collected`, stock adjustments, bundle and banner/photo editing, pause/resume, publish (v1.1 §4 action set).
   - Sheets: all money recording (`PaymentEntries`) plus the Actions-tab items v1.1 §4 keeps there. This is a routine path in v4.2, not a fallback.
   - Sheets and Drive also remain the fallback if `/admin` is down (v1.1 §4).
   - v4.3 goal: admin-first, with routine money recording moved into `/admin`.
   - This refines the operating model in v4 §1 and §3; logged in the Decision Register (§11).
3. **Tech steward:** non-routine upkeep only (token renewal, `server_secret` rotation, rollback, historical deployment cleanup), per v4 §3 and §12.
4. **RM0, no card:** `csv-store.pages.dev`, Cloudflare Pages/KV free tier, Google Sheets/Drive/Apps Script/Gmail. No paid service and no payment method of any kind attached to club infrastructure. This rule decided W0 item 1 (§3).
5. **Token-expiry visibility:** 45-day banner in `/admin` Overview (§6.3), in addition to the 30-day Health warning (v4 §5.9, §5.13).

## 3. Phase changes (amends v1.1 §2)

Order and gates in v1.1 §2 are unchanged. Additions per wave:

| Wave | Added work | Added tests |
|---|---|---|
| W0 | Complete partial `W0.2/4/5/6` (`W0_DECISION_RECORDS.md`) plus new `W0.8–W0.12` below | T73 (already in scope via `W0.3`), T77, T84 |
| W1 (`W1.1` in-place addendum) | Authorized in-place addendum to `CONTRACT.md` and `TAB_SCHEMAS_.Photos` under `schema_version = 2` (§5 banner fields/targets, `/photos-manifest.json` shape & snapshot embedding §4.2, `size_guide_images`, inactive-bundle archival fix §8.2) | T78 |
| W2A | §6.3 token banner (probe outside `ScriptLock`, Script Properties priority) | T79 |
| W2B | §4 two-step pipeline (`committed` state, `dist/photos/404.html`, `/photos-manifest.json`) and §6 uploader + staging orphan cleanup | T80–T83 |
| W3 | §8 automated suite; progress wording (§7.1); gated RM1 smoke test (§8.2); all new tests re-run on the integrated system | all |

**W0 baseline status (`w0-harness/W0_DECISION_RECORDS.md`, 7 Dec):**
- **`W0.1` (Cloudflare Access):** **Done — Blocked** (Zero Trust onboarding requires a card/PayPal, violating §2.4).
- **`W0.3` (Custom-auth fallback):** **Done — Pass** (PBKDF2-SHA-256 at 100,000 iterations, stateless HMAC `__Host-` cookie, `X-CSRF-Token` + `Origin` check, and KV per-account exponential lockout selected; **T73 is in scope**).
- **`W0.7` (Cloudflare free-tier limits):** **Done — Pass** (>100× headroom with stateless session cookies and failure-only KV writes).
- **Remaining W0 work:** finish live test-GAS / physical-phone verification for partial items **`W0.2`, `W0.4`, `W0.5`, `W0.6`**, plus new items **`W0.8–W0.12`** below.

**W1 (`W1.1` in-place authorization, D33):** W1 Bundles was committed at `schema_version = 2` (`2d00297`, `f0d57e2`) before v1.2 froze, while the shop remains closed with no live Sheet data. Agents are explicitly authorized to apply an **in-place W1.1 addendum** to `docs/specs/CONTRACT.md`, `apps-script/Sheets.js` (`TAB_SCHEMAS_.Photos`), and `apps-script/Publishing.js` within the existing `schema_version = 2` bump (no `schema_version = 3`).

**New W0 items** (test deployment only, nothing touches production):

8. **Upload and batch ceilings (`W0.8`):** benchmark the largest post-encode base64 image the `/admin` → Pages Function → GAS path accepts reliably; record the safe wire ceiling and the delivered-size budgets used by T82. Benchmark the §4.2 Git Data API commit sequence and record a safe per-sweep cap (photo count and total bytes).
9. **P0-2b closure (`W0.9`, T77):** (a) recording in a fresh private tab on a phone with no Google account signed in, loading `/photos/<file_id>-1200.jpg`; (b) a cookieless request log showing `HTTP 200` and `Content-Type: image/jpeg` for the same URL. Update the P0-2b row in `phase-0-evidence.md`.
10. **Build time (`W0.10`):** run `scripts/build-photos.cjs` on actual Cloudflare Pages (not only locally) on a realistic set (~30–50 photos × all breakpoints), cold; and warm if the project has a persisting cache directory (§4.2). Record the times against the Pages build timeout.
11. **Cold-load gate (`W0.11`, T84):** measure per §7.2 against the current v4 read path (respecting `≥ 65 s` spacing and `≥ 15 min` idle gaps).
12. **Uploader browser support (`W0.12`):** confirm native HEIC behaviour on iOS Safari and Android Chrome for §6.2 using **both** `<input type="file" accept="image/jpeg,image/png,image/webp">` picker selection (testing OS picker auto-transcoding) **and** drag-and-drop / raw file selection. No WASM decoder is evaluated.

## 4. Media pipeline (amends v4 §5.9 step 3)

### 4.1 Route and async lifecycle

- The only route is commit-original + build-time resize (Phase 0 Route 2, `original-pages-build`): Apps Script commits the source image to `photos/` (keeping the existing repo source directory in `scripts/build-photos.cjs`, `apps-script/Publishing.js`, and `AGENTS.md`); the Pages build (`npm run build` → `scripts/build-photos.cjs`, `sharp`) produces the served files under `dist/photos/` plus `dist/photos/404.html` and `dist/photos-manifest.json`. Raw source files in `photos/` are excluded from the deployed `dist/` bundle.
- Record in v4 §5.9 and §13: Route 1 (Drive thumbnail with OAuth token) was tested and failed (P0-PUB-05, 30 Oct, `THUMBNAIL_REDIRECT_REJECTED`); do not retry it, in the same way Drive hotlinking is recorded.
- **`Photos` lifecycle (`committed` state added, D31):** `staged → approved → committed → published | failed` (and `removed` on un-approval/deletion). `TAB_SCHEMAS_.Photos` adds `committed_at` (alongside existing `commit_sha` and §5.1's `focal_point`, `scrim_tone`). A photo enters a `Snapshots` payload only after Sweep Step A confirms it is live (`status = published`) **and** an explicit **Sync Store Now** (`publish`) runs.
- Everything else in v4 §5.9 step 3 stands: repo-scoped fine-grained token in Script Properties, manifest keyed by `file_id`, never by filename or row position.

### 4.2 Build, two-step sweep, SPA guard and manifest

- **Two-step sweep (`syncPhotos_`) and lock discipline (D31, D37):**
  - Drive I/O, GitHub API calls, and Pages HTTP checks run **outside `ScriptLock`** (v4 §5.11). After external I/O finishes, `syncPhotos_` acquires `ScriptLock`, re-locates rows by `file_id` (never stale `_rowIndex`), re-verifies `approved` has not flipped mid-flight, and writes status updates.
  - **Step A (Verify previously `committed` rows):** fetch `/photos-manifest.json` (`Cache-Control: no-cache`) from the Pages origin, locate each `committed` row's `file_id`, and check **every** generated variant listed in the manifest. Every variant must return **both** `HTTP 200` **and** `Content-Type` matching `image/jpeg` or `image/webp` (never `text/html`). If all variants pass → set `status = published`. If the manifest or any variant is not live yet and `now - committed_at < 15 minutes` (build grace window) → keep `status = committed` (do not mark `failed` or re-commit). Mark `status = failed` only if still not live past the 15-minute grace window.
  - **Step B (Commit next batch):** select up to **`per_sweep_cap`** (value from `W0.8`) uncommitted `approved` rows (`approved = TRUE` and `status = approved`) plus **all** pending removals (removals are uncapped), and push **one commit** (plus `catalogue.json` when it ships, §7.3). Set committed approvals to `status = committed`, recording `commit_sha` and `committed_at`. Approvals above the cap remain `status = approved` for the next sweep. The two files of a banner slot go in the same commit.
- **Explicit snapshot publish (never auto-published by the 5-min trigger, D31):** `Snapshots` publishing stays triggered explicitly by **Sync Store Now** (`publish`), so the 5-minute background sweep never publishes half-edited `Merch` or `Slots` drafts. In `/admin`, rows in `committed` show `"Building on Pages…"` and rows that reach `published` ahead of the active snapshot prompt `"Ready — click Sync Store Now"`.
- **GitHub Git Data API & safe deletions (D24, D36):** commits use the Git Data API (blobs → tree → commit → non-forced ref update; if the branch head moved, rebuild the tree on the new head and retry). Before building the tree payload, read `HEAD`'s `photos/` tree and emit `"sha": null` **only** for deletion paths actually present in `base_tree`; already-absent paths are treated as idempotently removed (avoiding GitHub's `422 Unprocessable Entity` on missing paths).
- **SPA `200 text/html` & cache-poisoning guard (D30):** `scripts/build-photos.cjs` emits `dist/photos/404.html` so Cloudflare Pages returns `HTTP 404` for any missing `/photos/*` path instead of falling back to root `index.html` (`200 text/html` under `/photos/*`'s 1-year `immutable` cache header), while preserving root SPA fallback for storefront and `/admin` routes.
- **Manifest & snapshot embedding (D34):**
  - `scripts/build-photos.cjs` writes the manifest outside `/photos/*` at `dist/photos-manifest.json` (served at `/photos-manifest.json` with `Cache-Control: no-cache` in `web/_headers`, never frozen by `/photos/*` `immutable` caching).
  - Outputs: WebP and JPG at fixed breakpoints per slot type (frozen in W1.1 `CONTRACT.md`), extending `/photos/<file_id>-<width>.jpg` with `/photos/<file_id>-<width>.webp`. `/photos-manifest.json` records, per `file_id`: available widths and formats, source width, and `edge_color` for banners (§5.2).
  - GAS reads `/photos-manifest.json` during Sweep Step A and embeds `{ widths, formats, edge_color, focal_point, scrim_tone }` directly into `Snapshots` / `GET ?op=catalogue` on `publish`, saving the storefront an extra cold-load request.
  - `data.size_guides[guide_key]` in `GET ?op=catalogue` remains an **Array** of measurement rows; `sizeguide:<guide_key>` photos are exposed under an additive top-level `size_guide_images` map (`{ "<guide_key>": [...] }`).
- **Best-effort hash skip & clean outputs:** hash skip is allowed only when generated variant files (not just hashes) are restored from cache; a cold build must always succeed, and `dist/photos/` outputs variants only for sources currently present in `photos/`. Build output carries no image metadata (`sharp` default; confirmed in Phase 0). Un-approval or removal deletes the source in `photos/` in Step B; the following build ships none of its variants.

### 4.3 Per-slot size rules (industry-standard banner widths, D6, D21, D35, D39)

| Slot | Target (max) width | Minimum width |
|---|---|---|
| Desktop hero banner (`hero:home:<slide_id>`, `sort 1`) | 1920 px (art exported 1920×760) | 1920 px |
| Desktop collection banner (`collection:<id>`, `sort 1`) | 2400 px (accepts existing 2400×800 art and standard 1920 px exports) | 1920 px |
| Phone banner (`hero:home:<slide_id>`, `collection:<id>`, `sort 2`) | 1080 px (art exported 1080×1080) | 1080 px |
| Product / announcement / size-guide photo (`sku:<id>`, `announcement:<id>`, `sizeguide:<guide_key>`) | 1600 px | 1080 px |

- Images are never upscaled. The uploader refuses a file below the slot's minimum width with a clear message.
- **Two-tier size caps (D39):**
  - **Local browser picker input cap (`/admin` uploader):** ~20–25 MB (JPG/PNG/WebP, plus HEIC where natively decodable per §6.2), allowing unedited phone photos and high-res PNG exports to be downscaled and re-encoded client-side.
  - **Post-encode wire cap (`/admin` → Function → GAS):** the safe ceiling recorded in `W0.8`. Raw Drive-staging fallback files (v4 §5.9 step 1, non-people photos only) keep the ~5 MB source cap (`JPG/PNG/WebP`).

### 4.4 Privacy of committed images

- The club-owned GitHub repo must be private. Add to the launch checklist (§10).
- A file removed from the repo remains in git history, and historical Cloudflare Pages deployments keep their own `<hash>.csv-store.pages.dev` URLs until deleted.
- **Historical deployment deletion order (D27, D41):** When model permission is withdrawn, the committee/Tech Steward first un-approves/removes the photo and **waits for the removal commit's Pages build to finish and become the active production deployment** (Cloudflare Pages blocks deleting the currently active production deployment), then deletes the prior historical Pages deployments between the photo's approval `commit_sha` and removal `commit_sha`. Because git history and brief edge caching on deleted `.pages.dev` URLs remain, the README and model-permission wording state plainly that takedown is **best-effort** (Decision Register, §11).
- Photos showing people go only through the `/admin` uploader, whose browser re-encode removes location and device metadata before anything reaches Drive or git.
- The raw Drive-staging route (v4 §5.9 step 1) stays as a fallback only for photos with no identifiable people. HEIC is still rejected there.

## 5. Banner slots (`W1.1` in-place addendum, `schema_version = 2`)

### 5.1 Fields, expandable hero slides, and targets

- `Photos` target patterns add `hero:home:<slide_id>` (`<slide_id>` matching `[A-Za-z0-9_-]+`, unbounded slide count) and `sizeguide:<guide_key>` to v4's `sku:<id>`, `collection:<id>`, `announcement:<id>`.
  - **Expandable hero carousel (D35):** committees can add, reorder (deterministically by `<slide_id>`, e.g. `01`, `02`, `03`, …), or remove hero slides freely without any fixed 1- or 3-slide cap.
  - **Primary SKU attachment for multi-size items (D35):** `/admin` attaches product photos (`sku:<sku_id>`) to the item's primary `sku_id` (grouped by `item_id` on the storefront), so committees do not re-upload the same garment photo for every size.
- Banner slots (`collection:<id>`, `hero:home:<slide_id>`) take two files per slot/slide, desktop and phone, following the 3 Dec convention: `sort 1` = desktop, `sort 2` = phone. Each file is approved separately.
- Additive `Photos` fields folded in-place into `schema_version = 2` (`TAB_SCHEMAS_.Photos`, alongside `committed_at` from §4.1):
  - `focal_point`: one of `top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right` (default `center`).
  - `scrim_tone`: one of `light | dark | none`. The frontend design session confirms these values against the compact art-behind-title layout (3 Dec) before the W1.1 contract freezes; any change goes through the Decision Register (v4 §0).
- Publish validation (v4 §5.7):
  - **Hard rejection (`T78(a)`):** invalid `focal_point`, `scrim_tone`, `target`, a banner file on the wrong `sort` (not `1` or `2`), or **duplicate approved rows for the same `(target, sort)`** on a banner slot fails validation, keeps the previous snapshot live, and appears in Health with tab/row.
  - **Graceful fallback (never blocks publish, `T78(b)`, D25, D42):** an incomplete banner pair (only desktop `sort 1` or only phone `sort 2` published & approved) does **not** block shop publish (so price and stock updates are never stuck behind a half-uploaded banner). The incomplete collection banner or hero slide is omitted from the published banner data (falling back per §5.3) and upserts a deterministic Health warning `alert_key = banner_incomplete:<target>`, which clears automatically once the missing file publishes or when both files are unapproved.
- These fields are folded via the authorized W1.1 in-place addendum into the single `schema_version = 2` bump with Bundles, so there remains one schema version and one rollback drill (v4 §5.13).

### 5.2 Fade colour

- `scripts/build-photos.cjs` samples each banner's bottom rows and writes `edge_color` (hex) to `/photos-manifest.json`, which GAS embeds into `Snapshots` on publish (§4.2). The page uses it for the solid area the art fades into.
- The uploader preview shows the sampled colour next to the art so a mismatch is caught before approval (T83).

### 5.3 Fallback

The current hardcoded banner art (`HERO_SLIDES` and `COLLECTION_BANNERS`) stays in the codebase as the default. For `collection:<id>`, an empty, incomplete, unpublished, or failed-to-load slot shows its hardcoded default art. For the home hero, an incomplete `hero:home:<slide_id>` slide is omitted; if **no** complete `hero:home:<slide_id>` slide is published (or slides fail to load), the hardcoded default `HERO_SLIDES` carousel renders, never a blank or placeholder (T83).

### 5.4 Locked in code

Bilingual overlays, typography, title box, layout and `DESIGN_TOKENS.md` stay in code. Committees can change only the art, slide count/order (`hero:home:<slide_id>`), focal point and scrim tone.

## 6. `/admin` uploader (W2B; amends v1.1 §4)

### 6.1 Write path

- Every uploader action is an `admin_command` → `CommandLog` (`source=admin`), processed once under `ScriptLock` (v1.1 §4 "one write path"): `stage_photo`, `approve_photo`, `remove_photo`.
- `stage_photo` (D20, D37):
  - Before any Drive write, check `CommandLog` for `command_id` so a completed/captured retry returns idempotently without creating a duplicate Drive file.
  - Write the image to Drive Photos Staging **outside `ScriptLock`**, named by `command_id`.
  - Under `ScriptLock`: record `CommandLog.payload_json` with metadata only (`sha256`, byte size, MIME type, target slot — using the item's primary `sku_id` for product photos — and the staged Drive `file_id`, never base64 bytes). `payload_hash` is computed over the client-sent metadata (`sha256`, byte size, MIME type, target slot), so a retry matches. Create the `Photos` row (`status = staged`, `file_id` filled; staff never type it).
  - Extend the Phase 4 orphan asset cleaner to reconcile Drive Photos Staging against `Photos` + `CommandLog` (cleaning unreferenced staged files older than a safe grace window).
- `approve_photo`: under `ScriptLock`, requires `alt_zh`, `alt_en` and the people/permission box (§6.4); for banners, the §5.1 fields. Sets `approved = TRUE`, `status = approved`. A replacement never inherits permission (v4 §5.9 step 4).
- `/admin` status visibility (D31): shows `"Queued for sweep"` (`approved`), `"Building on Pages…"` (`committed`), and `"Ready — click Sync Store Now"` (`published` but newer than current `Snapshots` version).
- There is no separate upload endpoint. The wire request ceiling is the `W0.8` result.

### 6.2 Browser-side processing

- Accept local files up to ~20–25 MB in the picker (§4.3). Convert HEIC to JPEG only with the browser's native decoding / OS picker auto-transcoding (verified in `W0.12` across `<input accept="image/jpeg,image/png,image/webp">` and drag-and-drop); otherwise refuse with a clear message telling staff to export as JPEG. Do not bundle a WASM HEIC decoder or loosen CSP (`wasm-unsafe-eval`) for it.
- Check the §4.3 minimum width; resize down to the slot target width (never upscaling); re-encode (stripping EXIF/location/device metadata); keep the encoded output within the `W0.8` wire budget.
- Live desktop and phone preview of the banner with scrim, focal point and sampled edge colour.

### 6.3 Token banner

- **Lock boundary & precedence (D23, D37):** In the daily scheduled job (`triggerDailyDigest`, **outside `ScriptLock`** before `evaluateOperationalHealth_` runs), send one authenticated `GET https://api.github.com/rate_limit` (does not count against the rate limit) and read the `github-authentication-token-expiration` header (matched case-insensitively). Every GitHub API call the publisher makes also reads it. Normalize the parsed timestamp (`YYYY-MM-DD HH:MM:SS UTC` / `+0800`) to ISO-8601 UTC and store it in Script Properties (`GITHUB_TOKEN_EXPIRES_AT`), along with probe status. No one types it. In `Hardening.js`, Script Properties takes precedence over `Config.github_token_expires_at` so token rotation is never shadowed by a stale Sheet cell.
- States:

| Response | `/admin` Overview |
|---|---|
| 200 with a valid date | Banner from 45 days before expiry; Health keeps its 30-day warning |
| 401 | Urgent banner: token expired or revoked |
| 200 without the header (or unparseable) | Warning: non-expiring token or missing/unparseable header |
| Any other failure (network, 403, 5xx) | Keep the last stored state; record the failed probe in Health |

### 6.4 Permission wording

Checkbox text (zh/en from the Text tab): "No identifiable people, or I have their permission." Approval is refused unless it is ticked.

## 7. Checkout and storefront latency

### 7.1 Checkout stays synchronous (confirms the draft)

- No async write buffer in front of checkout. Lock-based allocation, bundle aggregation, `PRICE_CHANGED`/`BUSY` semantics and T01–T76 are untouched; Phase 0 is not reopened.
- v4.2 adds only bilingual progress wording during `create_order` ("locking your stock, do not close this page"), via the Text tab and the frontend session. Existing `request_id` recovery covers interruptions.
- Receipt compression: v4.3. When it comes, it applies to images only (never PDFs) and keeps a long edge of at least 1600 px so bank references stay readable.

### 7.2 Cold-load gate (measured in W0, T84)

- **Metric:** time until the first product card renders, measured via `performance.mark` (not LCP, so static hero art does not mask a slow GAS catalogue read), on a cold load (no browser cache/storage, fresh context).
- **Profile:** Lighthouse "Slow 4G" throttling in **Chromium only** (Playwright CDP network throttling), mobile viewport ~380 px.
- **Runs & cache-TTL spacing (D38):** 20 cold loads spread across morning, evening and night, spaced by **`≥ 65 s` between consecutive runs** (so `Catalogue.js`'s 60 s `CacheService` TTL expires before every run) and including **`≥ 15 min` idle gaps** (capturing real Apps Script V8 cold starts); judge on p75.
- **Pass (W0):** `p75 ≤ 3.5 s` → `catalogue.json` stays in v4.3.
- **Fail (W0):** `p75 > 3.5 s` → `catalogue.json` enters v4.2: its contract joins the W1.1 `CONTRACT.md` freeze and W3 tests it (T85). Perceived-loading issues are handled as loading-skeleton UX fixes, not a scope trigger.
- **W3 re-run (regression gate):** W0 T84 decides whether `catalogue.json` enters v4.2; the W3 re-run is a regression gate. If W3 fails `p75 > 3.5 s`, optimize frontend bundle/render work first; if it still fails, escalate to the president to decide between delaying launch for `catalogue.json` or shipping and prioritizing it in v4.3.

### 7.3 `catalogue.json` rules (whenever it ships)

- `publish` commits `catalogue.json` alongside photos so the CDN paints the catalogue instantly; live stock and shop open/pause state still come from GAS.
- The live call also returns the current `catalogue_version`. If it differs from the file's, the page refetches the catalogue from GAS. Buyers never sit on a stale quote during a build or after a failed one (T85).
- It is committed only when the snapshot version changes, in the same batched commit as photos. The scheduled publish job never commits on its own.
- Shipping it changes the buyer read path, so v4 Phase 0 item (a) is re-proven on a real phone (v1.1 §7).
- `PRICE_CHANGED` at checkout (v4 §5.5 step 5) remains the final guard.

## 8. Testing approach

### 8.1 Automated (`agy` + Playwright, headless, against preview/staging)

- Engines: Chromium and WebKit, each at ~380 px and 1440 px (throttled T84 cold-load measurement runs in Chromium only per §7.2).
- Buyer and `/admin` end-to-end journeys, response assertions, bilingual parity, screenshots for visual review.
- T82 image checks and the T84 cold-load measurement.

### 8.2 Physical phone gates (recorded)

1. Real DuitNow QR scanned in at least two Malaysian banking apps (amount and reference entry).
2. iOS Safari PDF receipt view/download fallback in `/admin` (v1.1 W0 item 5).
3. **Gated RM1 production smoke test (D18, D32):**
   - **Inactive-bundle archival rule (`W1.1`):** `publishSnapshot_` skips active-sellability checks on `Bundles` rows with `active = FALSE` (while still hard-rejecting `理事服`), matching `Merch` archival (v4 §5.14) so archived drops and archived smoke-test bundles never block future shop publishes.
   - **Execution sequence:** In a brief gated pre-launch window (before public announcement), temporarily publish the RM1 test SKU and RM1 test bundle with `is_public = TRUE, active = TRUE` → run and record the full signed-out buyer journey on a real phone (browse → cart → checkout → real RM1 DuitNow QR pay → receipt upload / order page → confirm → collect on order 1; cancel + refund on order 2) → immediately archive the test SKU and test bundle (`active = FALSE`, `is_public = FALSE`) and republish before public opening → mark the smoke orders `is_test = TRUE` (via admin/Sheet action) so `/admin` revenue (`Σ net_retained` on non-`is_test` orders) excludes them while all accounting ledger rows remain intact. Buyer transport and `CONTRACT.md` stay untouched. This session also satisfies the v4 Phase 3 real-phone gate and T39.

Plus the one-time W0 recording for P0-2b closure (T77).

## 9. New tests (continue from T76)

| ID | Wave | Scenario | Required result |
|---|---|---|---|
| T77 | W0 | P0-2b closure | Photo loads in a fresh private tab on a phone with no Google account (recorded); cookieless request returns `HTTP 200` and `Content-Type: image/jpeg`; evidence row updated |
| T78 | W1 (`W1.1`) | Banner validation, duplicate `(target, sort)` & incomplete pair | (a) Invalid `focal_point`, `scrim_tone`, `target`, wrong `sort` (not `1`/`2`), or duplicate approved rows for the same `(target, sort)`: previous snapshot stays live and Health lists tab/row. (b) Incomplete banner pair (only desktop or only phone): publish succeeds, slot/slide is omitted so page falls back to hardcoded default art, Health upserts `banner_incomplete:<target>`, and the alert clears automatically once the second file publishes or both are unapproved. (c) `Bundles.active = FALSE` referencing an archived/non-public (non-`理事服`) item does not block `publishSnapshot_` |
| T79 | W2A | Token expiry states | Daily probe runs outside `ScriptLock`; banner appears from 45 days out; date comes from GitHub's header (normalized to ISO-8601 in Script Properties, overriding any stale `Config.github_token_expires_at`) and matches GitHub's token settings page; Health 30-day warning still fires; 401 shows the urgent banner; 200 without header shows the warning; a rotated token is picked up by the next daily probe |
| T80 | W2B | Two-step sweep with approvals > cap, removals, missing-tree deletion, and SPA 404 guard | Step B makes one Git Data API commit (`photos/`), sets `status = committed` (`commit_sha`, `committed_at`), leaves overflow `approved` for the next sweep, and emits `sha: null` only for paths present in `base_tree` (no `422` on already-absent paths). Missing `/photos/*` URLs return `HTTP 404` via `dist/photos/404.html` (never SPA `200 text/html`), and `/photos-manifest.json` serves with `Cache-Control: no-cache`. Step A checks every manifest variant for `HTTP 200` + `image/(jpeg\|webp)`, holds `committed` within the 15-min grace window, transitions live rows to `published`, and does not auto-publish `Snapshots`. Skipping unchanged sources is checked in local/CI builds only |
| T81 | W2B | Approval, `command_id` staging guards & orphan cleanup | Refused without `alt_zh`, `alt_en` or the permission box; a replacement does not inherit permission (extends T66); a retried `stage_photo` with the same `command_id` short-circuits via `CommandLog` leaving one staged file and one `Photos` row; `CommandLog` holds no image bytes; `syncPhotos_` updates `Photos` under `ScriptLock` by `file_id`; orphan cleaner sweeps unreferenced Photos Staging files |
| T82 | W2B | Delivered image quality | At 380 px and 1440 px viewports, served width ≥ `min(rendered CSS width × 2, source width)`; no metadata in output; sizes within the `W0.8` budget |
| T83 | W2B | Banner fallback, expandable hero slides, and edge colour | Empty/incomplete/unpublished/broken collection slot or zero-published hero slides show the hardcoded default art/carousel; multiple complete `hero:home:<slide_id>` slides render in deterministic `<slide_id>` order; sampled `edge_color` matches the art's bottom edge in the preview and live page (via `Snapshots`) |
| T84 | W0 (re-run W3) | Cold-load gate | Measured per §7.2 (`performance.mark` on first product card, Chromium Slow 4G, 20 runs spaced `≥ 65 s` apart with `≥ 15 min` idle gaps); W0 result recorded with the decision it triggers; W3 re-run acts as regression gate |
| T85 | when shipped | `catalogue.json` version mismatch | Page refetches from GAS; no stuck `PRICE_CHANGED`; failed build does not block checkout |

Note on T82: a 1920 px desktop hero banner or 1920–2400 px desktop collection banner shown full-width at 1440 px cannot reach 2× (2880 px). The rule `min(rendered CSS width × 2, source width)` serves the largest available source width and never upscales, which is the intended outcome.

## 10. Launch checklist additions (amends v1.1 §6)

- [ ] All W0 records complete (`W0.1/3/7` recorded + `W0.2/4/5/6` and `W0.8–W0.12` closed)
- [ ] P0-2b gate row closed (T77)
- [ ] Cold-load gate result recorded (T84) and `catalogue.json` timing decided
- [ ] W1.1 in-place addendum (`CONTRACT.md`, `TAB_SCHEMAS_.Photos`, `/photos-manifest.json` embedding, `size_guide_images`, inactive-bundle archival rule) frozen and T78 green
- [ ] Club GitHub repo confirmed private; README and Tech Steward guide document historical Pages deployment deletion **after** the removal build becomes active production, and state that photo takedown is best-effort (git history + edge caching on deleted `.pages.dev` URLs)
- [ ] Hardcoded default art present for collection banners and default `HERO_SLIDES` carousel; `dist/photos/404.html` and `/photos-manifest.json` (`no-cache`) verified on Pages
- [ ] Token expiry visible in `/admin` (read from GitHub outside `ScriptLock`, Script Properties authoritative) and in Health
- [ ] Recorded signed-out RM1 smoke-test journey archived (gated pre-launch window: test SKU + test bundle published → journey recorded → archived `active = FALSE, is_public = FALSE` & republished → smoke orders marked `is_test = TRUE`; covers P3 phone gate and T39)
- [ ] README and Sheets & Operations Handbook explain the hybrid model: what is done in `/admin` (including `"Building on Pages…"` → **Sync Store Now**), and what stays in `PaymentEntries`

## 11. Decision Register entries (v4 §13)

- **Operating model (president):** v4.2 hybrid as in §2.2; admin-first deferred to v4.3. Refines v4 §1/§3.
- **Admin auth (`W0.1/W0.3` → president, resolved 7 Dec):** Zero Trust requires a payment method (`W0.1` Blocked); custom passcode auth with PBKDF2 + stateless `__Host-` cookie + CSRF + KV per-account lockout (`W0.3`) adopted, with T73 in scope.
- **W1.1 in-place contract & schema v2 addendum (president, 10 Dec):** authorized in-place update to `CONTRACT.md` and `TAB_SCHEMAS_.Photos` (`focal_point`, `scrim_tone`, `committed_at`) within `schema_version = 2` while no live Sheet exists.
- **Photo route & directory (resolved):** commit-original to `photos/` + Pages build resize to `dist/photos/` (+ `dist/photos/404.html` and `/photos-manifest.json`) is the only route; Route 1 failed and must not be retried; two-step `committed` sweep verifies live `200 image/*` before explicit `publish`.
- **Hero & banner slots (president, 10 Dec):** expandable `hero:home:<slide_id>` carousel (`1920×760` desktop, `1080×1080` mobile) and `collection:<id>` banners (`1920–2400 px` desktop, `1080×1080` mobile), with hardcoded default fallback and `banner_incomplete:<target>` Health warning on half-pairs.
- **Cold-load gate result (W0 → president):** pass (`p75 ≤ 3.5 s` at `≥ 65 s` spacing) → `catalogue.json` in v4.3; fail → in v4.2. W3 is a regression gate.
- **W2B media scope (president):** `/admin` uploader and batched media pipeline kept in v4.2 (W2B) for late Feb / early Mar launch alongside the club page.
- **Scrim values (frontend session → planning session):** confirm `light | dark | none` before the W1.1 freeze.
- **Model-photo permissions (club):** permission wording updated (§6.4); subjects told that takedown is best-effort (removal does not erase repo history and deleted `.pages.dev` URLs may stay edge-cached briefly); Tech Steward deletes affected historical Pages deployments after the removal build becomes active production.
- **PaymentDestinations (resolved):** treasurer QR swaps stay in Sheets/Drive for v4.2 (v4 §5.7 immutability); a create-only `/admin` form may be considered in v4.3.

## 12. Escalation boundaries for Codex

Stop and escalate (v4 §0.2) if implementation would:

- change checkout transport, the lock, or any v4 §5.5 step;
- add a write path that bypasses `admin_command` → `CommandLog`;
- alter `CONTRACT.md` or `TAB_SCHEMAS_` beyond the authorized W1.1 in-place addendum (§4.1–§4.2, §5.1, §8.2) and W2 `admin.*` proxy namespace, or introduce a `schema_version = 3` bump;
- auto-publish `Snapshots` from a background trigger without an explicit `publish` command;
- commit any receipt, unapproved image, or a photo with people that did not come through the `/admin` uploader;
- attach any payment method or paid service to club infrastructure.
