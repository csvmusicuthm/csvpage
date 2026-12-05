# Live Storefront Read-Only Audit & Mobile Fix Verification — `https://csv-store.pages.dev/`

- **Date:** 2026-12-05
- **Live Target URL (BEFORE):** `https://csv-store.pages.dev/`
- **Local Verification URL (AFTER, branch `fix/mobile-header-fonts-hero-sheet`):** `http://127.0.0.1:4173/` (`dist/` built via `node scripts/build-photos.cjs`)
- **Mode:** Strictly read-only (zero forms submitted; **0 `POST` requests** sent on either live or local runs).
- **Emulated Viewports (exact CSS & PNG dimensions, `deviceScaleFactor: 1`):**
  - `320×640` (`isMobile: true, hasTouch: true`)
  - `390×844` (`isMobile: true, hasTouch: true`)
  - `1366×768` (`isMobile: false, hasTouch: false`)
- **Tooling Note:** Chrome DevTools `evaluate_script` was denied by user configuration (`Permission denied for mcp(chrome_devtools/evaluate_script)`). An initial audit pass used `resize_page`, which hit Chrome's minimum window width (~538–673 px) and masked mobile overflow. This report reflects the **true device-emulated** (`emulate`) results verified by exact screenshot pixel dimensions.

---

## Executive Summary — Live Site (`BEFORE`) vs Branch Fixes (`AFTER`)

| Area | Live Site (`BEFORE`, emulated) | Branch `fix/mobile-header-fonts-hero-sheet` (`AFTER`, emulated) |
| :--- | :--- | :--- |
| **Header (`320×640`, `390×844`)** | **Fail (Severe Overflow):** At `320×640`, brand + `查找订单` pushed `中/EN`, `购物袋`, and `菜单` off-screen and widened the page. At `390×844`, `菜单` was pushed off-screen. | **Pass:** `.hdr-link` (`查找订单`) hidden below `480px` (remains in menu drawer); below `360px`, brand shrinks (`14px`, `28px` logo) with `min-width: 0; text-overflow: ellipsis`. All controls fit cleanly at `320` and `390`. |
| **Product Popup (`320×640`, `390×844`, `1366×768`)** | **Fail (Cut-off & Scrolling):** Close `×`, `尺码表`, and description clipped on the right; price and `加入购物袋` scrolled below the fold. | **Pass:** `.sheet-product` flex layout pins `.sheet-foot` (price + `加入购物袋`) at bottom while `.sheet-body` scrolls; `touch-action: manipulation` + `overflow-x: clip` + `width: 100%; max-width: 100vw` prevent zoom/overflow. Size and quantity controls stay clear above footer at `320×640`, `390×844`, and `1366×768`. |
| **Web Fonts (`Fredoka`, `DM Sans`)** | **Fail:** `/fonts/*.woff2` returned `200` `text/html` (SPA fallback), causing `OTS parsing error: invalid sfntVersion: 1008821359`. | **Pass:** Added official SIL OFL `@fontsource/fredoka` (`500`, `600`) and `@fontsource/dm-sans` (`400`, `500`, `700`) WOFF2 files in `web/fonts/` (`14–16 KB` each) + immutable cache header in `web/_headers`. Zero console/OTS errors. |
| **Hero Banners** | **Heavy:** 7 PNGs (`675 KB` – `1.44 MB` each). | **Pass:** Converted all 7 hero banners to `.webp` (`36.6 KB` – `65.7 KB` each, all `< 300 KB`) and updated `web/js/config.js`. |
| **CSP / Analytics (Live Only)** | Cloudflare injects `static.cloudflareinsights.com/beacon.min.js`, blocked by `script-src 'self'` in `web/_headers`. | *(Unchanged — Cloudflare Pages host behavior; not present on local `dist/`.)* |
| **Privacy Notice Typo (Live Sheet)** | `/policy` English text starts with `"e collect your name..."` (missing `"W"`). | *(Sheet-managed content; outside code scope.)* |

---

## Before & After Emulated Comparison (Exact Dimensions Verified)

| State | Viewport | PNG Dimensions | Visual Findings | Screenshot |
| :--- | :---: | :---: | :--- | :--- |
| **BEFORE** | `320×640` | `320×640` | Header overflows; `中/EN`, bag, menu off-screen; carousel `||` clipped. | [before-320-home.png](live-audit/before-320-home.png) |
| **AFTER** | `320×640` | `320×640` | `查找订单` hidden; `敦大心语轩音乐坊`, `中/EN`, bag, menu, hero all fit cleanly. | [after-320-home.png](live-audit/after-320-home.png) |
| **BEFORE** | `320×640` | `320×640` | Popup wider than `320px`; `×` close button off-screen; image shifted. | [before-320-product-popup.png](live-audit/before-320-product-popup.png) |
| **AFTER (Top)** | `320×640` | `320×640` | Title, `×` close, gallery, description, and pinned `RM 20.00` + `加入购物袋` fit cleanly. | [after-320-product-popup-top.png](live-audit/after-320-product-popup-top.png) |
| **AFTER (Bottom)** | `320×640` | `320×640` | Scrolled `.sheet-body` shows `尺码`, `尺码表`, `S`–`2XL`, `数量 - 1 +` clear above pinned footer. | [after-320-product-popup-bottom.png](live-audit/after-320-product-popup-bottom.png) |
| **AFTER (Size Guide)** | `320×640` | `320×640` | Expanded `.size-table` (`尺码`, `胸围 (cm)`, `衣长 (cm)`, `备注`) fits cleanly with zero clipped columns; disabled button shows `请选择尺码`. | [after-320-size-guide.png](live-audit/after-320-size-guide.png) |
| **BEFORE** | `390×844` | `390×844` | Header pushes `菜单` hamburger button off-screen to the right. | [before-390-home.png](live-audit/before-390-home.png) |
| **AFTER** | `390×844` | `390×844` | `敦大心语轩音乐坊`, `中/EN`, bag, `菜单` all fit cleanly. | [after-390-home.png](live-audit/after-390-home.png) |
| **BEFORE** | `390×844` | `390×844` | Popup overflows; `×` close, description edge, and `尺码表` clipped on right. | [before-390-product-popup.png](live-audit/before-390-product-popup.png) |
| **AFTER (Top)** | `390×844` | `390×844` | Popup fits `390px`; `×` close, description, and pinned bottom bar clean. | [after-390-product-popup-top.png](live-audit/after-390-product-popup-top.png) |
| **AFTER (Bottom)** | `390×844` | `390×844` | `S`–`2XL` and `数量 - 1 +` sit completely clear above pinned footer. | [after-390-product-popup-bottom.png](live-audit/after-390-product-popup-bottom.png) |
| **AFTER (Top)** | `1366×768` | `1366×768` | Centered modal with pinned `RM 20.00` + `加入购物袋`. | [after-1366-product-popup-top.png](live-audit/after-1366-product-popup-top.png) |
| **AFTER (Bottom)** | `1366×768` | `1366×768` | `S`–`2XL` and `数量 - 1 +` sit completely clear above pinned footer. | [after-1366-product-popup-bottom.png](live-audit/after-1366-product-popup-bottom.png) |

---

## Cold Load Performance & Network (Live `https://csv-store.pages.dev/`, `390×844`)

- **LCP:** `277 ms` (`TTFB 32 ms`, `Load delay 99 ms`, `Load duration 98 ms`, `Render delay 47 ms`), **`CLS 0.00`**.
- **Images:** All `/img/*` and `/photos/*` returned `200` (0 broken images).
- **Local Build Verification (`http://127.0.0.1:4173/`):**
  - `/fonts/fredoka-600.woff2`, `/fonts/dm-sans-400.woff2`, `/fonts/dm-sans-700.woff2` → `200` (`font/woff2`).
  - `/img/herobanner/*.webp` → `200`.
  - **0 console errors, 0 console warnings, 0 `POST` requests.**
