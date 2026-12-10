# 01 — Compressed Repo Map


## `web\css\styles.css`

### Part 1
- Purpose: Defines global CSS styles for the CSV Music Club Store, including font faces, color variables, layout, and responsive design.  
- Key DOM IDs/Classes: `.hdr`, `.wrap`, `.flow-wrap`, `.brand`, `.logo`, `.hdr-link`, `.ib`, `.badge`, `.pickupbar`, `.sale-banner`, `.ann-photo-card`  
- LocalStorage/Config Constants: None  
- Dependencies: References fonts and images via URLs; relies on design tokens (DESIGN_TOKENS.md) and frontend addendum (FRONTEND_ADDENDUM.md) for color and typography values  
- Note: Incomplete file — cuts off mid-`.ann-photo-media` declaration

### Part 2
- Purpose: Defines CSS styles for a UI component suite, including hero carousel, buttons, chips, cards, and responsive layout systems.  
- Key DOM IDs / Classes: `.btn`, `.chip`, `.card`, `.stack`, `.row`, `.slide`, `.carousel-wrap`, `.carousel-controls`, `.dots`, `.dot-btn`, `.carousel-nav`, `.room`  
- LocalStorage / Config Constants: None  
- Dependencies: Assumes use of CSS variables (`--accent`, `--ink`, `--err`, `--font-head`, `--card`, `--border`, `--ink-muted`, `--bg`) defined in other CSS files or global styles.  
- Dependencies on other files: Likely depends on `variables.css` or `theme.css` for CSS variable definitions.

### Part 3
- Purpose: Defines CSS styles for a product interface with responsive grid layouts, themed UI components (Shiguang/Gongming), and interactive elements like sheets, galleries, and size selectors.  
- Key DOM IDs/Classes: `.room`, `.banner`, `.grid`, `.tile`, `.art`, `.tag`, `.sheet`, `.menu-drawer`, `.gallery-track`, `.gallery-slide`, `.sizes`, `.size`  
- LocalStorage/Config Constants: None  
- Dependencies: Uses CSS variables (`--shiguang-*`, `--gongming-*`, `--card`, `--border`, `--font-head`, etc.) defined in other CSS files or theme config; relies on responsive media queries for breakpoints (640px, 900px).  
- External Dependencies: Assumes theme variables and font definitions are defined in other CSS files (e.g., `variables.css`).

### Part 4
- Purpose: Defines CSS styles for UI components across forms, tables, payment sections, order details, and footer elements.  
- Key DOM IDs / Classes: `.size-table`, `.step`, `.cartbar`, `.slot`, `.notice`, `.amount`, `.qr-box`, `.recent-order-row`, `.status-chip`, `.file-input-hidden`, `details`, `summary`, `.skel`, `footer.ft`  
- LocalStorage / Config Constants: None  
- Dependencies: Uses CSS variables (`--border`, `--ink`, `--accent`, `--err`, `--font-head`, `--glass`, `--card`, `--muted`, `--bg`, `--err-bg`, `--warn-bg`, `--ok-bg`, `--accent-tint`, `--accent-text`) defined in other CSS or theme files.  
- External Dependencies: None (pure CSS, no JS or API calls)

### Part 5
- Purpose: Defines CSS styles for UI components, focusing on responsive design, visual hierarchy, and interactive elements (e.g., banners, rooms, footers, FAQs).  
- Key styles:  
  - `.room.has-banner` and its child elements (banner, tiles, art, pricing)  
  - Responsive layout adjustments for large screens (≥900px)  
  - Interactive states (hover, focus) with underline and outline effects  
  - FAQ and contact page layouts with structured spacing and styling  
  - Footer social links with hover effects  
- DOM IDs / CSS classes: `.room.has-banner`, `.room-body`, `.room-logo-col`, `.room-logo-img`, `.banner`, `.tile`, `.faq-page-wrap`, `.contact-page-wrap`, `.ft-socials`, `.ft-social-link`, `.toast`  
- LocalStorage / config constants: None  
- Dependencies: Uses CSS variables (`--border`, `--ink`, `--muted`, `--card`, `--bg`, `--accent-text`) defined in other CSS files or theme configurations.

---

## `web\index.html`

- Purpose: Entry point HTML file for the CSV Music Club shop, loading CSS, JavaScript, and initializing the app with i18n, state, and API support.  
- Main functions/routes: None directly defined; app logic is handled by JavaScript modules (e.g., `app.js` renders UI, `api.js` handles CSV API calls).  
- Key DOM IDs:  
  - `#app`: Main app container  
  - `#overlay`: Overlay for modals or loading states  
  - `#toast-region`: Region for toast notifications  
- localStorage keys: None explicitly defined in this file.  
- Config constants: Loaded via `/js/config.js`, includes API URL and app settings.  
- Dependencies:  
  - `config.js`: Loads API endpoint and app config  
  - `i18n.js`: Handles language localization  
  - `state.js`: Manages app state  
  - `api.js`: Handles CSV API communication  
  - `render.js`: Renders UI components  
  - `app.js`: Orchestrates app flow and UI updates

---

## `web\js\api.js`

### Part 1
- **Purpose**: Provides utility functions for API interactions, recovery state management, and catalogue caching with error handling and timeouts.  

- **Main functions / endpoints**:  
  - `base64ByteLength()` – Calculates byte length from base64 string.  
  - `generateRequestId()` – Generates a unique request ID using crypto or fallback.  
  - `saveCheckoutRecovery()`, `loadCheckoutRecovery()`, `clearCheckoutRecovery()` – Manage recovery state via URL hash and localStorage.  
  - `loadCachedCatalogue()`, `saveCachedCatalogue()`, `clearCachedCatalogue()` – Cache and retrieve catalogue data with expiry.  
  - `sleep(ms)` – Simple delay via Promise.  
  - `singleFetchJson(opts)` – Fetches JSON from API with validation, timeout, and error handling.  

- **Key DOM/Storage keys**:  
  - `RECOVERY_STORAGE_KEY`: 'csv_checkout_recovery_v1'  
  - `CATALOGUE_CACHE_KEY`: 'csv_catalogue_cache_v1'  
  - `MAX_RECEIPT_BYTES`: 2,500,000 (bytes)  

- **Dependencies**:  
  - `config.js` (via `CSVStore.Config` or `require('./config.js')`)  
  - `fetch` (fallback via `fetchImpl`)  
  - `AbortController` (for timeout handling)  
  - `window` (for DOM/Storage access)

### Part 2
- **Purpose**: Provides utility functions for making HTTP requests, file handling, and image compression with error handling and retry logic.  

- **Main functions / endpoints**:  
  - `requestJson(opts)` – Wrapper for JSON requests with retry on 'BUSY' and timeout handling.  
  - `fetchCatalogue()` – GET catalogue via API.  
  - `createOrder()` – POST order creation.  
  - `getOrder()` – GET order by ID.  
  - `uploadReceipt()` – Upload receipt (no retry on unknown errors).  
  - `cancelOrder()` – Cancel order.  
  - `requestCancelOrder()` – Request cancellation of order.  
  - `rescheduleOrder()` – Reschedule order to new slot.  
  - `findOrder()` – Find order by contact.  
  - `readFileAsDataUrl()` – Read file as data URL.  
  - `compressImageDataUrl()` – Compress image data URL to fit size/dimensions.  
  - `prepareReceiptFile()` – Validate and prepare receipt file for upload.  

- **Key constants / config**:  
  - `Config.TIMEOUTS.READ_MS`, `Config.TIMEOUTS.MUTATION_MS`, `Config.BUSY_RETRY_DELAY_MS`  
  - `MAX_RECEIPT_BYTES`  

- **Dependencies**:  
  - `Config` (for timeouts and limits)  
  - `sleep()` (from shared utility)  
  - `base64ByteLength()` (assumed in `compressImageDataUrl`)  
  - `FileReader`, `Image`, `canvas` (DOM APIs)  

- **Note**: File truncation at end; incomplete logic in `prepareReceiptFile`.

### Part 3
- Purpose: Provides a modular API layer for file handling, storage operations, and order management with PDF/image compression and caching.  
- Main functions/routes:  
  - `base64ByteLength`, `generateRequestId`, `save/load/clearCheckoutRecovery`, `load/save/clearCachedCatalogue`, `requestJson`, `fetchCatalogue`, `createOrder`, `getOrder`, `uploadReceipt`, `cancelOrder`, `requestCancelOrder`, `rescheduleOrder`, `findOrder`, `prepareReceiptFile`  
- Key constants:  
  - `RECOVERY_STORAGE_KEY`, `CATALOGUE_CACHE_KEY`, `MAX_RECEIPT_BYTES`  
- Dependencies:  
  - Assumes `RECOVERY_STORAGE_KEY`, `CATALOGUE_CACHE_KEY`, `MAX_RECEIPT_BYTES` are defined elsewhere  
  - Depends on `compressImageDataUrl`, `base64ByteLength` (likely defined in other files)  
- Exports:  
  - Exposes `api` object to `window.CSVStore.Api` and `module.exports` for Node.js environments

---

## `web\js\app.js`

### Part 1
- **Purpose**: Manages UI state, carousel navigation, and interactions for a product catalog and shopping interface.  

- **Main functions**:  
  - `bindHeroCarousel()` – Initializes and manages hero carousel auto-play, scroll sync, and hover/touch interaction.  
  - `goToCarouselSlide()` – Navigates to a specific carousel slide with smooth scrolling if supported.  
  - `shouldAutoplayCarousel()` – Determines if carousel auto-play should be active.  
  - `syncCarouselAutoplay()` – Starts/stops carousel auto-play based on conditions.  
  - `updateCarouselDots()` – Updates accessibility dots for active carousel slide.  
  - `prefersReducedMotion()` – Checks user preference for reduced motion.  
  - `stopCarouselAutoplay()` – Stops active carousel auto-play interval.  

- **Key DOM IDs**:  
  - `hero-carousel` – Main carousel container.  
  - `.carousel-wrap` – Wrapper for carousel with hover/touch event handling.  

- **LocalStorage keys**:  
  - `csv_cart_v1` (CART_KEY) – Stores cart items.  
  - `csv_lang_v1` (LANG_KEY) – Stores user language preference.  

- **Dependencies**:  
  - `config.js`, `i18n.js`, `state.js`, `api.js`, `render.js` – All imported from CSVStore module.  
  - `State.parseRoute()` – Parses URL path to determine current route.  
  - `State.buildHeroSlides()` – Builds hero slide list from catalogue data.  

- **Config constants**:  
  - `CAROUSEL_AUTOPLAY_MS` – Default autoplay interval (5000ms).  

- **State management**:  
  - Tracks route, cart, menu, form, upload, and order states.  
  - Handles carousel index, pause state, and accessibility updates.

### Part 2
- **Purpose**: Manages UI state persistence, input focus tracking, and toast notifications for a web app.  

- **Main functions / endpoints**:  
  - `persistRecentOrder()` – Saves order to localStorage.  
  - `loadInitialPrefs()` – Loads language, cart, and catalog from localStorage or API.  
  - `saveCart()` – Saves cart state to localStorage.  
  - `clearNode()` – Clears child nodes from a DOM element.  
  - `showToast()` – Displays a toast message for 3 seconds.  
  - `isTextEntryElement()` – Checks if an element is a text input.  
  - `isEditableInputFocused()` – Determines if an editable input is currently focused.  
  - `captureActiveInputState()` – Captures current input state (id, field, selection).  
  - `restoreActiveInputState()` – Restores input focus and selection.  
  - `captureOverlayState()` – Captures overlay dialog state and active control.  
  - `findMatchingOverlayControl()` – Finds a control in an overlay by action and metadata.  

- **Key DOM IDs / localStorage keys**:  
  - `LANG_KEY` – Language preference (e.g., 'zh', 'en').  
  - `CART_KEY` – Key for cart data in localStorage.  
  - `#toast-region` – DOM element for toast messages.  
  - `#id`, `data-field`, `data-action`, `data-sku-id`, `data-delta`, `data-index` – DOM attributes used for state tracking.  

- **Dependencies**:  
  - `State` module (for building/saving recent orders and loading catalog).  
  - `Config` module (for retrieving API URL).  
  - `Api` module (for loading cached catalogue).  
  - `root` object (contains `localStorage`, `document`, and DOM access).

### Part 3
- **Purpose**: Manages app routing, UI rendering, and catalogue loading with state synchronization and focus preservation.  

- **Main functions & endpoints**:  
  - `render()`: Renders page content based on route, preserves focus and overlay state.  
  - `navigate(path, fragment, opts)`: Updates URL, route, and re-renders UI.  
  - `scrollToHashAnchor(fragment)`: Scrolls to a hash-linked element.  
  - `closeOverlays()`: Closes overlays and resets route state.  
  - `loadCatalogue()`: Fetches and caches catalogue data, validates slots, and triggers re-render if changes occur.  

- **Key DOM IDs / Configs**:  
  - DOM: `#app`, `#overlay`  
  - Config: `Config.getApiUrl()`  
  - State keys: `state.route.page`, `state.catalogue`, `state.form.slot_id`, `state.rescheduleSlotId`, `state.lang`, `state.order`, `state.orderToken`  

- **Dependencies**:  
  - `Api.fetchCatalogue`, `Api.loadCachedCatalogue`, `Api.saveCachedCatalogue`  
  - `Render.render*` functions (e.g., `renderCheckout`, `renderOverlay`)  
  - `State.parseRoute`, `prefersReducedMotion`, `isEditableInputFocused`, `captureActiveInputState`, `captureOverlayState`

### Part 4
- **Purpose**: Handles order loading, form validation, and checkout submission with error management and state synchronization.  

- **Main functions & endpoints**:  
  - `loadOrderFromFragment()` – Validates and loads order from URL hash; calls API to fetch order.  
  - `validateCheckoutForm()` – Validates form inputs with error messaging.  
  - `submitCheckout(isReconfirm)` – Submits checkout data, handles pricing changes, and redirects after success/failure.  
  - `handleReceiptFileChange(file)` – Processes receipt file upload (PDF/compression), with progress and error feedback.  

- **Key DOM/Storage keys**:  
  - `root.location.hash` – Used for order token extraction.  
  - `state.order`, `state.orderToken`, `state.cart`, `state.form`, `state.requestId`, `state.uploadState` – Core state variables.  
  - `localStorage` keys: `recentOrders`, `checkoutRecovery` (via `Api.saveCheckoutRecovery`).  

- **Dependencies**:  
  - `State.parseOrderFragment`, `State.removeRecentOrder`, `State.loadRecentOrders`, `State.persistRecentOrder`  
  - `Config.getApiUrl`, `Api.getOrder`, `Api.createOrder`, `Api.prepareReceiptFile`, `Api.saveCheckoutRecovery`, `Api.clearCheckoutRecovery`, `Api.clearCachedCatalogue`  
  - `I18n.t()` – For localized error messages.

### Part 5
- Purpose: Handles user interactions and state updates for navigation, cart, product sheets, and receipt upload, with error handling and UI rendering.  
- Main functions:  
  - `render()` – updates UI based on current state.  
  - `navigate()` – changes route with path and fragment.  
  - `submitCheckout()` – processes checkout actions (price change, retry).  
  - `saveCart()` – persists cart state to localStorage.  
- Key DOM IDs:  
  - `receipt-file-input` – triggers receipt upload.  
  - `product-gallery` – manages product image gallery.  
- LocalStorage keys:  
  - `LANG_KEY` – stores user language preference.  
- Dependencies:  
  - `State` – for cart grouping, item lookup, and state management.  
  - `I18n` – for localized text.  
  - `Api` – for uploading receipt and fetching order data.  
  - `Config` – for API URL retrieval.  
  - `root.localStorage`, `root.navigator.clipboard` – for browser-level operations.

### Part 6
- Purpose: Handles UI state transitions, form interactions, and route navigation for order actions, carousel controls, and input events.  

- Main functions / events:  
  - `act` handlers for order modal actions (reschedule, cancel, request-cancel)  
  - `submit-find` for order lookup via contact input  
  - `carousel-pause`, `carousel-prev/next/dot` for hero carousel navigation  
  - `input`, `change`, `keydown` event listeners for form and UI updates  
  - `popstate` and `hashchange` for route state sync and navigation  

- Key DOM IDs / config:  
  - `#receipt-file-input`, `#product-gallery`, `hero-carousel`  
  - `data-field` attributes (e.g., `findContact`, `consent`)  
  - `state.orderModal`, `state.carouselIndex`, `state.findContact`, `state.form`  

- Dependencies:  
  - `Api` (for order actions: reschedule, cancel, request-cancel, find)  
  - `Config.getApiUrl()`  
  - `State.parseRoute()`  
  - `I18n.t()`  
  - `persistRecentOrder()`, `loadCatalogue()`, `Api.clearCachedCatalogue()`  
  - `Render.createDomHelper()`  

- State updates:  
  - `state.orderModal`, `state.findContact`, `state.form`, `state.carouselPaused`, `state.productSheet.galleryIndex`  
  - `state.orderActionError`, `state.findError`, `state.findSent`

### Part 7
- Purpose: Manages app initialization, rendering, and responsiveness with focus/composition events and prefers-reduced-motion detection.  
- Main functions/routes:  
  - `loadInitialPrefs`, `render`, `loadCatalogue`, `navigate`, `submitCheckout`, `goToCarouselSlide`, `stopCarouselAutoplay`, `shouldAutoplayCarousel`, `bindHeroCarousel`  
- Key DOM IDs: `app` (used to attach app logic)  
- LocalStorage keys: None explicitly defined  
- Config constants: `CAROUSEL_AUTOPLAY_MS`  
- Dependencies:  
  - `state`, `loadOrderFromFragment`, `persistRecentOrder`, `pruneStaleSelectedSlots`, `handleReceiptFileChange`, `cancelUploadRedirect` (assumed in other files)  
  - `syncRouteState`, `scrollToHashAnchor`, `syncCarouselAutoplay` (likely in other modules)

---

## `web\js\config.js`

- Purpose: Central configuration file for CSV Music app, defining URLs, timeouts, social links, banners, and API detection logic.  
- Exported functions: `isValidExecUrl`, `getApiUrl`  
- Exported constants: `TIMEOUTS`, `BUSY_RETRY_DELAY_MS`, `EXEC_URL_RE`, `SUPPORT_EMAIL`, `SOCIAL_LINKS`, `COLLECTION_BANNERS`, `HERO_SLIDES`  
- Key DOM IDs / keys: `meta[name="csv-api-url"]` (used to fetch API URL)  
- Dependencies: None (self-contained configuration)

---

## `web\js\i18n.js`

### Part 1
- **Purpose**: Defines internationalization (i18n) strings for a music shop app, covering user interface, error messages, and order flow in Chinese (zh).  

- **Main functions/endpoints**:  
  - No exposed functions or routes; purely a static string dictionary for UI localization.  

- **Key DOM IDs / localStorage keys / config constants**:  
  - No DOM IDs or localStorage keys defined.  
  - `ERROR_CODES` array used for error message mapping.  

- **Dependencies**:  
  - Depends on other i18n files (e.g., `web/js/i18n.js` part 2/4) for full localization.  
  - References `consent`, `privacy`, `refund_policy`, `faq`, and order status strings in other modules.

### Part 2
- Purpose: Defines internationalization (i18n) strings for the CSV Music Club web app in multiple languages (e.g., Chinese, English).  

- Exported functions/endpoints:  
  - No functions or routes exported; purely a translation object for UI text.  

- Key DOM IDs / localStorage keys / config constants:  
  - No DOM IDs or localStorage keys referenced.  
  - Config constants: `consent_v`, `total`, `subtotal`, `pay_deadline`, `upload_formats`, `recent_orders_title`, `find_order`, `o_awaiting_payment`, etc.  

- Dependencies:  
  - Depends on other i18n files (e.g., `en`, `zh`) but not explicitly referenced here.  
  - Uses shared strings in UI components (e.g., `pickup_code`, `upload_receipt`).

### Part 3
- Purpose: Provides internationalization (i18n) functions for translating and formatting text in multiple languages, with support for date/time formatting and dynamic string interpolation.  
- Main functions:  
  - `t(lang, key, vars, sheetText)`: Retrieves and interpolates localized strings.  
  - `interpolate(template, vars)`: Replaces placeholders in a template with variable values.  
  - `formatRM(sen)`: Formats a number into RM currency (e.g., "RM 10.00").  
  - `formatKLTime(iso, lang)`: Formats a UTC ISO date into a localized time string with MYT timezone.  
  - `formatSlotDatePart(raw)`: Parses and formats date strings (e.g., YYYY-MM-DD) with proper timezone handling.  
  - `formatSlotTimePart(raw)`: Parses and formats time strings (e.g., HH:MM) with timezone handling.  
- Key constants:  
  - `I18N`: Object containing language-specific translation keys (e.g., `en`, `zh`).  
  - `e_*`: Error messages (e.g., `e_INVALID_INPUT`, `e_SLOT_FULL`) used for form validation and UI feedback.  
- Dependencies:  
  - Relies on `I18N` object (likely defined in another file) for language-specific strings.  
  - Uses `Intl.DateTimeFormat` for timezone-aware formatting; falls back to JavaScript Date parsing if unavailable.  
- Notes:  
  - All error and UI messages are pre-defined in a dictionary.  
  - Time formatting assumes Asia/Kuala_Lumpur timezone (MYT, UTC+8).  
  - Input validation and formatting are handled in dedicated functions.

### Part 4
- Purpose: Provides internationalization utilities and date/time formatting functions for Malaysia-specific use cases.  
- Main functions:  
  - `formatRM`: Formats currency (RM)  
  - `formatKLTime`: Formats time in KL timezone  
  - `formatSlotLabel`: Creates readable slot labels with date, time, and location  
  - `isValidMalaysiaWhatsApp`: Validates Malaysia WhatsApp numbers  
- Key constants:  
  - `ERROR_CODES`, `I18N` (from external sources)  
- DOM/Storage keys: None  
- Dependencies:  
  - `ERROR_CODES`, `I18N`, `t` (from external files)  
- Exports:  
  - `api` object exported to `window.CSVStore.I18n` and `module.exports`  
- Environment: Runs in browser or Node.js (via `window` or `globalThis`)

---

## `web\js\render.js`

### Part 1
- Purpose: Provides DOM utility functions and SVG icon generation for rendering UI components.  
- Main functions:  
  - `el(tag, attrs, ...children)` – creates and configures DOM elements.  
  - `appendChildSafe(parent, child)` – safely appends child nodes to a parent.  
  - `svgIcon(name)` – generates SVG icons (e.g., play, pause, Instagram, YouTube, Facebook).  
- Key DOM IDs / Configs: None explicitly defined; relies on external state and config.  
- Dependencies:  
  - `Config` from `config.js`  
  - `I18n` from `i18n.js`  
  - `State` from `state.js`  
  - `SVG_NS` constant for SVG namespace.

### Part 2
- Purpose: Renders UI elements like SVG icons, images, FAQ blocks, and formatted text with localization support.  

- Main functions:  
  - `svgIcon(name)` – Renders SVG icons for social platforms.  
  - `pictureEl(url, altText, className, eager)` – Creates responsive image with WebP fallback.  
  - `localizedName(obj, lang)` – Returns localized name (en/zh) from object.  
  - `getCollectionBanner(col)` – Retrieves banner config by collection ID.  
  - `resolveShopStatusMessage()` – Resolves shop status message with language fallback.  
  - `formatVariantSuffix(label)` – Adds suffix to variant labels (e.g., "std" ignored).  
  - `parseFaqItems(rawText)` – Parses FAQ text into Q&A items.  
  - `getDefaultFaqItems(lang, sheetText)` – Returns default FAQ items in given language.  
  - `normalizeSocialHref(platform, raw)` – Validates and normalizes social links (email/URL).  
  - `renderFaqBlock(doc, state, opts)` – Renders FAQ section with parsed content.  

- Key DOM IDs / Configs:  
  - `Config.COLLECTION_BANNERS` – Map of collection IDs to banner configs.  
  - `I18n.t(lang, key, ...)` – Internationalization function for translations.  
  - `State` – Object with `lang`, `catalogue.text`, and shop state.  

- Dependencies:  
  - `el()` – DOM element creation (from `createDomHelper`).  
  - `State`, `Config`, `I18n` – Global state and config objects.  
  - `parseFaqItems`, `getDefaultFaqItems` – Use `I18n.t()` for localized text.

### Part 3
- Purpose: Renders UI components for FAQ, contact, error banners, and header sections based on language, state, and configuration.  

- Main functions & endpoints:  
  - `renderFaqBlock()` – Renders FAQ content with support for trilingual fallbacks.  
  - `renderContactCard()` – Renders contact info with email and "find" link.  
  - `renderFaqPage()` – Assembles full FAQ page with header, content, and footer.  
  - `renderContactPage()` – Assembles full contact page with header, content, and footer.  
  - `renderErrorBanner()` – Renders error alert with localized message.  
  - `cartCount()` – Returns total item quantity in cart.  
  - `cartTotalSen()` – Calculates total cart value in Sen (currency).  
  - `renderHeader()` – Renders site header with brand, navigation, and language toggle.  

- Key DOM IDs / classes:  
  - `id="faq"`, `id="contact"`  
  - Classes: `faq-list`, `faq-item`, `faq-q`, `faq-a`, `card`, `stack-sm`, `contact-card`, `hdr`, `hdr-actions`, `back-link`, `err`, `muted`, `small`  

- LocalStorage / config keys:  
  - `Config.SUPPORT_EMAIL` (default: 'support.csvmusic@gmail.com')  
  - `state.lang`, `state.cart`, `state.catalogue.text`  

- Dependencies:  
  - `createDomHelper()` – for DOM element creation  
  - `I18n.t()` – for localized text rendering  
  - `getDefaultFaqItems()` – for fallback FAQ items  
  - `renderHeader()`, `renderFooter()` – called by page renderers  
  - `Config` – for support email and settings

### Part 4
- Purpose: Renders UI components (header, footer, menu drawer, product tiles, skeleton) for the web app using dynamic text and state.  
- Main functions:  
  - `renderHeader()` – Renders header with cart and menu.  
  - `renderFooter()` – Renders footer with links and social media.  
  - `renderMenuDrawer()` – Renders mobile menu overlay.  
  - `renderShopSkeleton()` – Renders loading skeleton for shop page.  
  - `renderProductTile()` – Renders individual product tile (incomplete).  
- Key DOM IDs / classes:  
  - `ft` (footer), `ft-group`, `ft-link-row`, `ft-sep`, `menu-drawer`, `scrim`, `skel-tile`, `skel-bar`, `copy-btn`, `data-action`, `data-nav`.  
- LocalStorage / config keys:  
  - `state.lang`, `state.catalogue.text`, `state.socialLinks`, `Config.SOCIAL_LINKS`.  
- Dependencies:  
  - `I18n.t()` for localization.  
  - `createDomHelper()` for DOM element creation.  
  - `normalizeSocialHref()` (assumed from context).  
  - `state` object (contains lang, catalogue, socialLinks, menuOpen).

### Part 5
- Purpose: Renders product tiles and shop home UI components using dynamic content from state and localization.  
- Main functions:  
  - `renderProductTile()` – Renders a product tile with title, price, stock tag, and image.  
  - `renderShopHome()` – Renders the shop home page with hero slides, announcements, and shop status banner.  
- Key DOM IDs / Elements:  
  - `data-action="open-product"` – Used for product click events.  
  - `data-item-id` – Identifies product in the item list.  
  - `slide-*, slide-local, slide-product, slide-announcement` – CSS classes for hero slide types.  
- LocalStorage / Config keys: None explicitly used.  
- Dependencies:  
  - `I18n.t()`, `I18n.formatRM()` – For localization and price formatting.  
  - `localizedName()` – For localized product names.  
  - `d.el()`, `d.pictureEl()` – DOM creation helpers.  
  - `State.buildHeroSlides()` – Builds hero slide content from catalogue data.  
  - `resolveShopStatusMessage()` – Determines shop status message.

### Part 6
- **Purpose**: Renders the product catalog UI with collections, slides, and cart indicators.  

- **Main functions**:  
  - `render()` – builds full catalog DOM structure with sections, slides, rooms, and cart bar.  
  - `renderProductSheet()` – renders a product sheet with variant selection and gallery.  

- **Key DOM IDs / Classes**:  
  - `hero-carousel` – carousel container ID.  
  - `col-<id>` – collection section IDs.  
  - `room`, `room-has-banner`, `sg`, `gm` – room class names.  
  - `cartbar`, `sale-banner`, `pickupbar`, `carousel-wrap`, `room-bg-pic`, `room-main`, `grid` – key DOM classes.  

- **Config / State keys**:  
  - `state.lang`, `state.catalogue`, `state.cart`, `state.carouselPaused`, `state.productSheet`, `textAnns`, `cat.collections`  

- **Dependencies**:  
  - `I18n.t()`, `I18n.formatRM()` – for localization and formatting.  
  - `getCollectionBanner()`, `localizedName()` – for banner and collection naming.  
  - `renderProductTile()`, `renderErrorBanner()`, `renderHeader()`, `renderFooter()` – helper render functions.  
  - `createDomHelper()` – DOM element creation utility.

### Part 7
- Purpose: Renders a product detail overlay with gallery, size variants, pricing, and quantity controls.  
- Main functions: Renders product sheet UI components (gallery, description, size guide, quantity controls) based on item data and user state.  
- Key DOM IDs: `product-dialog`, `product-gallery`  
- LocalStorage keys: None  
- Config constants: `lang`, `text` (from I18n), `cat.shop.state`, `item.variants`, `item.images`, `item.description_*`, `item.materials`  
- Dependencies: `d.el`, `I18n.t`, `I18n.formatRM`, `localizedName`, `cat.size_guides`, `sheet` (state)

### Part 8
- Purpose: Renders UI components for product sheets, cart, and checkout using DOM helpers and internationalization.  
- Main functions:  
  - `renderSheet` – renders a product sheet with price and add-to-cart button.  
  - `renderCartSheet` – renders the cart dialog with items, stock warnings, and total.  
  - `renderSlotButtons` – renders slot selection buttons with availability and metadata.  
  - `renderCheckout` – renders the checkout page with form, lines, and status indicators.  
- Key DOM IDs:  
  - `id: 'cart-dialog'` – cart dialog container.  
- LocalStorage/Config keys: None explicitly used.  
- Dependencies:  
  - `createDomHelper` – for DOM element creation.  
  - `I18n.t`, `I18n.formatRM`, `I18n.formatSlotLabel` – for localization and formatting.  
  - `localizedName`, `formatVariantSuffix`, `cartTotalSen` – helper functions for price and name formatting.  
  - `state.cart`, `state.catalogue`, `state.lang`, `state.form`, `state.formErrors`, `state.checkoutStatus` – required state fields.

### Part 9
- Purpose: Renders checkout and payment UI components based on state, including form fields, error messages, and action buttons.  

- Main functions:  
  - `renderCheckout(doc, state)` – renders checkout form with fields (name, WhatsApp, email, slot), price changes, and submit button.  
  - `renderPayment(doc, state)` – renders payment section with receipt upload status, progress, or error handling.  

- Key DOM IDs:  
  - `#chk-name`, `#chk-wa`, `#chk-email` – input fields for user data.  
  - `data-action` attributes: `retry-checkout`, `confirm-price-change`, `submit-checkout`, `trigger-upload`, `upload_retry`.  

- Key localStorage/Config keys:  
  - None explicitly used. Relies on `state` object and `I18n.t()` for translations.  

- Dependencies:  
  - `createDomHelper(doc)` – for DOM element creation.  
  - `I18n.t(lang, ...)` – for localized text.  
  - `renderSlotButtons()`, `renderErrorBanner()`, `renderFooter()` – helper functions.  
  - `State.isSafeQrDataUrl()`, `State.buildOrderFragment()` – utility functions.

### Part 10
- Purpose: Renders order and payment UI components based on state, including headers, main content, error handling, and dynamic elements like QR codes, pickup codes, and refund status.  

- Main functions:  
  - `render()` – Renders full payment page layout with sections for amount, reference, QR, bank details, deadline, receipt upload, and save link.  
  - `renderOrder()` – Renders order-specific UI with pickup code, refund status, and flags.  

- Key DOM IDs:  
  - `receipt-file-input` – File input for uploading receipts.  

- Key localStorage / config constants:  
  - None explicitly defined.  

- Dependencies:  
  - `createDomHelper`, `I18n.t`, `I18n.formatRM`, `I18n.formatKLTime`, `State.getPickupCodeDisplay`, `State.getOrderActionVisibility`, `renderHeader`, `renderFooter`, `renderErrorBanner`.

### Part 11
- Purpose: Renders order details and find order UI components with dynamic content based on order state and user actions.  
- Main functions:  
  - `renderOrder()` – Renders order UI with header, lines, status, actions, and modals.  
  - `renderFindOrder()` – Renders a list of recent orders with navigation links.  
- Key DOM IDs:  
  - `data-order-id` – Used in recent order rows.  
- LocalStorage/Config keys:  
  - `state.recentOrders` – Stores recent orders list.  
- Dependencies:  
  - `I18n.t()` – For localized text.  
  - `State.buildOrderFragment()` – For generating order URL fragments.  
  - `renderHeader()`, `renderFooter()`, `renderErrorBanner()`, `renderSlotButtons()` – External rendering functions.  
  - `localizedName()`, `I18n.formatRM()` – Utility functions for formatting.

### Part 12
- Purpose: Renders UI components for various pages and overlays using DOM helpers and state data.  
- Main functions:  
  - `renderFindOrder`, `renderPolicy`, `renderNotFound`, `renderOverlay`  
  - All render functions (e.g., `renderHeader`, `renderFooter`, `renderCartSheet`, etc.)  
- Key DOM IDs:  
  - `find-contact-input` (input field for contact search)  
- LocalStorage/Config keys: None explicitly used  
- Dependencies:  
  - `createDomHelper`, `I18n.t`, `State.groupCatalogueItems`, `renderHeader`, `renderFooter`  
  - Other render functions (e.g., `renderMenuDrawer`, `renderProductSheet`)  
- Exports:  
  - `api` object with all render functions and utilities  
  - Exposed globally (`root.CSVStore.Render`) and via `module.exports`

---

## `web\js\state.js`

### Part 1
- Purpose: Manages catalog data processing, state grouping, and hero slide construction for frontend display.  
- Main functions:  
  - `groupCatalogueItems()` – groups SKUs by item ID, applies sorting, and computes stock/pricing state.  
  - `buildCarouselItems()` – selects top 4 sellable items for carousel display.  
  - `buildHeroSlides()` – constructs hero slide content from local images or announcements.  
- Key constants:  
  - `RECENT_ORDERS_KEY`, `MAX_RECENT_ORDERS`, `RECENT_ORDERS_TTL_MS`  
  - `ALL_DISPLAY_STATES`, `ACTIVE_PICKUP_STATES`  
- DOM/Storage keys: None directly; relies on `localStorage` via `RECENT_ORDERS_KEY`.  
- Dependencies:  
  - `config.js` (Config object)  
  - `i18n.js` (I18n object)  
  - `isSafePhotoPath`, `isSafeLocalImgPath`, `isSafeQrDataUrl` (utility functions)  
  - `buildPhotoSources()` (for image srcset generation)

### Part 2
- **Purpose**: Manages route parsing, order fragment handling, and recent orders storage with localStorage.  

- **Main functions**:  
  - `parseRoute(pathname)` – Parses URL path to determine current page and item ID.  
  - `parseOrderFragment(hash)` – Extracts order ID and token from URL hash.  
  - `parseRecoveryFragment(hash)` – Extracts recovery token from URL hash.  
  - `buildOrderFragment(orderId, token)` – Constructs URL hash for order tracking.  
  - `getPickupCodeDisplay(order)` – Returns pickup code visibility and mode.  
  - `getOrderActionVisibility(order)` – Returns visibility of order actions (pay, upload, etc.).  
  - `normalizeRecentOrderEntry(raw)` – Normalizes and validates order entry data.  
  - `loadRecentOrders(win, nowMs)` – Loads and prunes recent orders from localStorage.  
  - `buildRecentOrderEntry(order, token, nowIso)` – Builds a normalized recent order entry.  
  - `saveRecentOrder(entry, win)` – Saves a recent order to localStorage, deduping and pruning.  
  - `removeRecentOrder(orderId, win)` – Removes a recent order by ID from localStorage.  

- **Key constants**:  
  - `RECENT_ORDERS_KEY` – localStorage key for recent orders.  
  - `MAX_RECENT_ORDERS` – Max number of recent orders to store.  
  - `RECENT_ORDERS_TTL_MS` – Time-to-live (in ms) for recent orders.  

- **Dependencies**:  
  - `I18n.formatSlotLabel` – For formatting slot labels (if available).  
  - `ACTIVE_PICKUP_STATES` – Array of pickup states (assumed defined elsewhere).  
  - `root` – Global object (likely window).

### Part 3
- Purpose: Manages state-related functions for order display, recent orders, and UI configuration.  
- Exported functions:  
  - `ALL_DISPLAY_STATES`, `ACTIVE_PICKUP_STATES` (constants)  
  - `RECENT_ORDERS_KEY`, `MAX_RECENT_ORDERS`, `RECENT_ORDERS_TTL_MS` (config)  
  - Core functions: `loadRecentOrders`, `saveRecentOrder`, `removeRecentOrder`, `buildOrderFragment`, `parseRoute`, `parseOrderFragment`, `parseRecoveryFragment`, `getPickupCodeDisplay`, `getOrderActionVisibility`, `buildPhotoSources`, `groupCatalogueItems`, `buildCarouselItems`, `buildHeroSlides`, `isSafePhotoPath`, `isSafeLocalImgPath`, `isSafeQrDataUrl`  
- Key DOM/Storage keys: `RECENT_ORDERS_KEY` (localStorage)  
- Dependencies: None explicitly stated; assumes utility functions from other modules (e.g., CSVStore).  
- Exports:  
  - `root.CSVStore.State` (global)  
  - `module.exports` (Node.js)  
- Scope: Runs in browser or Node.js via `window` or `globalThis`.

---

## `apps-script\AdminSidebar.html`

### Part 1
- **Purpose**: Renders a UI sidebar for managing CSV shop data, including staff input, workspace status, and order queue operations.  

- **Main functions / endpoints**:  
  - `refreshBtn`, `publishBtn`, `pauseBtn` – UI buttons triggering actions (not exposed as API endpoints).  
  - `el()`, `clearNode()` – DOM utility functions for building and cleaning elements.  
  - `formatRm()` – Formats monetary values (e.g., RM 10.50).  
  - `setButtonLoading()` – Handles button loading state (visual feedback).  

- **Key DOM IDs**:  
  - `staffName` – Input for staff name (persisted via sessionStorage).  
  - `shopBanner`, `resultBanner` – Status banners (loading, success, error).  
  - `queueTabs`, `searchBox`, `orderList`, `orderDetail` – UI sections for queue and order views.  

- **LocalStorage / Config keys**:  
  - `csv_admin_staff` – Stores staff name in sessionStorage.  

- **Dependencies**:  
  - Relies on `sessionStorage` for staff name persistence.  
  - Assumes external scripts handle workspace loading and API calls (not defined here).  
  - Uses `document.getElementById` and DOM manipulation (no external libraries).

### Part 2
- Purpose: Manages UI state and actions for order queue operations, including button loading, order filtering, and polling results via Google Apps Script.  
- Key functions:  
  - `orderBelongsToQueue()` – checks if an order belongs to a given queue.  
  - `orderMatchesSearch()` – filters orders by search string.  
  - `applyActionUpdate()` – updates workspace state and re-renders UI after action.  
  - `showResult()` – displays result banners (applied/queued/rejected).  
  - `getActor()` – retrieves current staff input.  
  - `openDetailView()` / `closeDetail()` – toggles order detail view.  
  - `pollQueuedResult()` – polls server for queued result after action.  
  - `runAction()` – triggers an action via Google Apps Script.  
- Key DOM IDs:  
  - `queueView`, `orderDetail` – toggle views for queue and detail.  
- LocalStorage/Config: None explicitly defined.  
- Dependencies:  
  - `state` object (shared state across functions).  
  - `google.script.run` – for backend API calls.  
  - `render*()` functions (not listed here, assumed in other files).

### Part 3
- **Purpose**: Renders shop status, queue tabs, order lists, and detail views in the admin sidebar UI.  

- **Main functions**:  
  - `renderBanner()` – Updates shop status banner.  
  - `renderTabs()` – Renders queue tab buttons with counts.  
  - `renderOrderListOnly()` – Renders order cards in a list.  
  - `renderOrders()` – Switches between queue list and order detail views.  
  - `buildActionSections()` – Builds payment/action form for an order.  

- **Key DOM IDs**:  
  - `shopBanner` – Shop status banner.  
  - `pauseBtn` – Pause/resume shop button.  
  - `queueTabs` – Container for tab buttons.  
  - `orderList` – Container for order cards.  
  - `orderDetail` – Container for order detail view.  
  - `queueView` – Container for queue list view.  

- **LocalStorage/Config keys**: None explicitly used.  

- **Dependencies**:  
  - `state.workspace`, `state.queue`, `state.selectedOrderId` (shared state).  
  - `el()` – Utility to create DOM elements.  
  - `formatRm()` – Formats RM currency.  
  - `loadWorkspace()`, `openDetailView()`, `closeDetail()`, `runAction()` – External functions for navigation and actions.

### Part 4
- Purpose: Builds HTML UI components for treasurer and pickup actions in an admin sidebar.  
- Main functions:  
  - `buildTreasurerBlock()` – builds payment/refund actions with validation and state logic.  
  - `buildPickupBlock()` – builds pickup code and collection UI.  
- Key DOM elements:  
  - `destSelect`, `refInput`, `amtInput`, `treasReason`, `codeInput`  
- LocalStorage/Config: None explicitly referenced.  
- Dependencies:  
  - `el()` – utility to create DOM elements.  
  - `runAction()` – executes backend actions (e.g., record payment, confirm).  
  - `showResult()` – displays validation feedback.  
  - `ord` – order object passed in context (state, amount, etc.).

### Part 5
- Purpose: Renders admin actions and order detail UI components for a shop order in a Google Apps Script admin sidebar.  
- Main functions:  
  - `buildAdminBlock()` – Constructs admin action section (reassign slot, reissue link, cancel order)  
  - `renderDetail()` – Renders full order detail card with buyer info, state, totals, flags, items, and receipts  
- Key DOM IDs:  
  - `#orderDetail` – Container for order detail card  
  - `#backToQueueBtn`, `#closeDetailBtn` – Buttons for navigation/closing detail view  
- Key localStorage/keys: None  
- Config constants: None  
- Dependencies:  
  - `el()` – Utility to create DOM elements  
  - `formatRm()` – Formats amounts in sen (local currency)  
  - `runAction()` – Executes backend actions (e.g., assign_slot, reissue_link, cancel_order)  
  - `state.workspace.slots` – Source of available pickup slots  
  - `ord` – Order object with properties like `order_id`, `display_state`, `items`, `flags`, etc.

### Part 6
- Purpose: Renders and manages the admin sidebar UI for a workspace, including order display, actions, and search/refresh functionality.  
- Main functions:  
  - `loadWorkspace()` – Loads and renders workspace data via Google Apps Script.  
  - `buildActionSections()` – Constructs collapsible action sections for orders.  
- Key DOM IDs:  
  - `refreshBtn` – Triggers workspace reload.  
  - `publishBtn` – Triggers publish action.  
  - `pauseBtn` – Toggles manual shop pause.  
  - `searchBox` – Input field for workspace search.  
- LocalStorage/Config:  
  - `state.queue`, `state.search`, `state.loadingWorkspace`, `state.busy`, `state.pendingReload`, `state.requestSeq` – Track state and request flow.  
- Dependencies:  
  - `google.script.run.adminGetWorkspaceState()` – Fetches workspace state.  
  - `runAction()` – Executes backend actions (e.g., publish, pause).  
  - `el()` – Utility to create DOM elements (not defined here, assumed imported).

---

## `apps-script\AdminUi.js`

### Part 1
- **Purpose**: Internal Google Sheets UI management for admin dashboard, tab coloring, hiding raw ledgers, and menu handlers—no public API exposure.  

- **Main functions & endpoints**:  
  - `onOpen()`: Adds CSV Store Admin menu to spreadsheet.  
  - `openAdminSidebar()`: Opens Admin sidebar via HtmlService.  
  - `menuRefreshDashboard()`: Refreshes Dashboard (owner-only).  
  - `menuOrganizeTabs()`: Reorganizes tabs, hides raw ledgers (owner-only).  
  - `applySheetValidationsMenu()`: Applies dropdowns, text formats, and notes (owner-only).  
  - `protectDashboardSheet_()`: Applies read-only protection to Dashboard.  
  - `setupAdminWorkbookLayout_()`: Sets up tab order, colors, and hides raw tabs.  

- **Key constants**:  
  - `ADMIN_TAB_COLORS_`: Color codes for staff tabs.  
  - `ADMIN_HIDDEN_TABS_`: Tabs to hide (raw ledgers).  
  - `OWNER_ONLY_MENU_MSG_`: Message for owner-only actions.  
  - `TEXT_COMMAND_COLS_`: Columns with text-based commands.  

- **Dependencies**:  
  - `createExecContext_()`: Used to create execution context (not defined here).  
  - `parseSlotEndMs_()`: Helper for slot end time parsing (not defined here).  
  - `SpreadsheetApp`, `Session`, `HtmlService`, `ProtectionType` (Google Apps Script core).  

- **Access control**: Owner-only actions via `isSpreadsheetOwner_()`.  
- **No public endpoints**: All functions are internal, zero `doPost` exposure.

### Part 2
- **Purpose**: Compute and format admin dashboard metrics, order urgency classifications, and health alerts from order and inventory data.  

- **Main functions / endpoints**:  
  - `computeAdminSummary_()` – main function that aggregates dashboard data.  
  - `buildItemsSummaryByOrder_()` – builds order item summaries (e.g., "2x Time Tee (M)").  
  - `classifyOrderUrgency_()` – determines urgency rank and next steps for orders.  
  - `formatSenToRm_()` – converts sen to RM string (e.g., 4500 → "45.00").  

- **Key constants / config**:  
  - `ADMIN_HIDDEN_TABS_`, `ADMIN_TAB_COLORS_` – sheet visibility and coloring config.  
  - `twoDaysMs` – 2 days in milliseconds (used for review age checks).  
  - `cfg` – config from `readConfig_()` (e.g., shop open status).  

- **Dependencies**:  
  - `readTable_()` – reads data from sheets (e.g., Orders, Allocations).  
  - `readConfig_()` – retrieves app configuration.  
  - `computeAvailability_()`, `evaluateLivePauseReasons_()`, `isLishifuSku_()`, `effectiveStatus_()`, `computeOrderBalances_()`, `computeDisplayState_()`, `parseFlags_()` – helper functions for order/state logic.  

- **DOM/Storage**: No DOM IDs or localStorage keys used.

### Part 3
- Purpose: Generates and formats dashboard data for a store admin interface, including KPIs, order statuses, and alerts.  
- Main functions:  
  - `computeAdminSummary_`: Computes shop status, counts, alerts, and actionable orders.  
  - `getDashboardStatusStyle_`: Returns CSS-style objects for status pill colors.  
  - `refreshDashboard_`: Builds and updates the Dashboard sheet with formatted rows and KPIs.  
- Key DOM/Config elements:  
  - `COLS = 8`: Number of columns in dashboard rows.  
  - `badgeText`, `badgeBg`: Status badge content and background.  
  - `summary.counts`, `summary.pause_reasons`, `summary.updated_at_myt`: Key data fields.  
- Dependencies:  
  - `createExecContext_`, `formatSenToRm_`, `formatSheetDate_`, `formatSheetTime_` (from other files).  
  - `ctx.book` (Google Sheets app script book object).  
  - `c.book.getSheetByName('Dashboard')` or `insertSheet('Dashboard')`.

### Part 4
- **Purpose**: Renders a structured dashboard UI with KPIs, actionable orders, alerts, and tab legends using formatted table rows.  

- **Main functions / endpoints**:  
  - `pushRow()` – Adds a formatted row to the UI table.  
  - `escapeFormula_()` – Sanitizes text for safe formula rendering.  
  - `getDashboardStatusStyle_()` – Returns styled pill for order status (dependency).  

- **Key DOM IDs / config**:  
  - No explicit DOM IDs; renders directly into a Google Sheets range.  
  - `dash.getDataRange`, `dash.clearContents` – Used for UI updates (assumed to be from `dash.js`).  

- **Dependencies**:  
  - `dash.js` (for `getDataRange`, `clearContents`, `breakApart`).  
  - `summary` object (from prior data processing, e.g., `summary.actionable_orders`, `summary.open_alerts`).  
  - `getDashboardStatusStyle_()` – External function for status pill styling.

### Part 5
- Purpose: Updates a dashboard sheet with order data, styling, and merges, and builds lightweight update payloads for sidebar UI changes.  
- Main functions:  
  - `buildAdminOrderCard_`: Creates a formatted order card with status, balances, and item details.  
  - `buildAdminActionUpdate_`: Computes queue counts and updated order card for in-place UI updates.  
- Key DOM/Config IDs: None explicitly defined.  
- LocalStorage/Config keys: `ctx.config`, `ctx.nowMs`, `ctx.table` (via `readTable_`).  
- Dependencies:  
  - `readTable_` (for fetching Orders, Allocations, etc.)  
  - `effectiveStatus_`, `computeOrderBalances_`, `computeDisplayState_`, `parseFlags_`  
  - `getIntegrityFrozenSkus_`, `evaluateLivePauseReasons_`  
  - `dash` (spreadsheet helper with range/set methods)  
- Note: File cuts off mid-`uploadsByOrder` in `buildAdminActionUpdate_`.

### Part 6
- **Purpose**: Provides admin workspace state and sidebar command specs for shop operations, including order data, queue counts, and payment actions.  

- **Main functions & endpoints**:  
  - `adminGetWorkspaceState(filter)` – returns filtered shop state, order cards, counts, and slots.  
  - `buildSidebarCommandSpec_(ctx, req)` – constructs payment/refund command objects from request input.  

- **Key identifiers**:  
  - DOM/ID: None (no DOM references).  
  - LocalStorage keys: None.  
  - Config constants: `cfg.shop_open`, `cfg.manual_pause`, `pauseReasons`, `healthOpen`.  

- **Dependencies**:  
  - `createExecContext_`, `readConfig_`, `readTable_` (for data tables).  
  - `evaluateLivePauseReasons_`, `getIntegrityFrozenSkus_`, `isAssignableOpenSlot_`, `buildAdminOrderCard_`, `findDestination_`.

### Part 7
- **Purpose**: Handles admin actions (e.g., refunds, stock adjustments, status updates) and generates command rows for workspace updates, with validation and error handling.  

- **Main functions / endpoints**:  
  - `handleAdminAction_`: Maps action types to structured output (tab, row) with input validation.  
  - `appendUnprotectedCommandRow_`: Writes protected/unprotected command data to sheets (excludes `row_id`, `result`, etc.).  
  - `combineRecordAndConfirmPoll_`: Merges payment and confirmation poll results to determine final status.  
  - `pollCommandRow_`: Reads a single command row from a sheet (internal).  

- **Key DOM IDs / config keys**:  
  - `STAFF_COMMAND_TABS_`: List of valid tab names (e.g., "PaymentEntries", "Actions").  
  - `TEXT_COMMAND_COLS_`: Map of column names to text-based input fields.  
  - `TEXT_COMMAND_COLS_[colName]`: Used to identify unprotected input columns (cols 4 to headers.length - 2).  

- **Dependencies**:  
  - `getTabHandle_`: Retrieves sheet and header metadata for a tab.  
  - `resolveAdminDestId_`, `generateId_`, `escapeFormula_`, `invalidateRowCache_`, `canonicalCommandPayload_`: Helper functions from other files.  
  - `readTab` (incomplete): Likely a helper for reading tab data.

### Part 8
- **Purpose**: Handles execution and polling of staff actions via Command Protocol in a spreadsheet admin UI, with role-based access control and input validation.  

- **Main functions**:  
  - `adminPollCommandResult()` – Polls status of a command row (with optional companion row for compound actions).  
  - `adminExecuteAction()` – Executes a staff action (e.g., record/confirm payment) with validation and queueing.  

- **Key identifiers**:  
  - `tabName`, `rowId`, `payloadHash`, `rowIndex` – used to locate and track command rows.  
  - `order_id` – critical for order validation and lookup.  
  - `dest_id`, `bank_reference`, `amount_rm` – required inputs for payment actions.  

- **Dependencies**:  
  - `createExecContext_()` – creates execution context.  
  - `isSpreadsheetOwner_()` – checks if user is spreadsheet owner.  
  - `checkSchemaCompatibility_()` – validates input schema.  
  - `readTable_()`, `effectiveStatus_()`, `getBlockingFlags_()` – validate order state and flags.  
  - `buildSidebarCommandSpec_()` – constructs command specs for payment actions.  
  - `appendUnprotectedCommandRow_()` – queues command rows (with lock).  
  - `pollCommandRow_()`, `combineRecordAndConfirmPoll_()` – poll and merge results.  

- **Security & Flow**:  
  - Non-owner editors only write to unprotected columns and poll; owners sweep and get final result.  
  - Validates order state, blocking flags, and required inputs before queueing.  
  - Rejects invalid or unconfirmable orders early.

### Part 9
- **Purpose**: Handles admin-side command execution (e.g., confirmation, payment) with ownership checks, queuing, and dashboard updates.  

- **Main functions / endpoints**:  
  - `buildSidebarCommandSpec_` – validates and parses input request.  
  - `withScriptLock_` – ensures thread-safe operations on the spreadsheet.  
  - `appendUnprotectedCommandRow_` – queues a command in the sheet.  
  - `sweepCommands_` – performs immediate sweeping (e.g., photo sync) for owner actions.  
  - `pollCommandRow_` – polls a command row for completion.  
  - `readTable_` – reads data from a sheet table.  
  - `buildAdminActionUpdate_` – builds response data (order, counts, etc.).  
  - `refreshDashboard_` – updates the dashboard UI.  

- **Key DOM/Config IDs/Keys**:  
  - `spec.tab`, `spec.row`, `req.order_id`, `req.action` – input parameters.  
  - `row_id`, `row_index`, `payload_hash` – identifiers for command rows.  
  - `targetOrderId` – derived from `req.order_id`.  

- **Dependencies**:  
  - `createExecContext_` – provides execution context (nowMs, spreadsheet).  
  - `combineRecordAndConfirmPoll_` – merges payment & confirmation poll results.  
  - `readTable_`, `pollCommandRow_`, `buildAdminActionUpdate_` – all used in the flow.  
  - Assumes `ctx` (context) includes `book` (spreadsheet) and `nowMs`.

---

## `apps-script\appsscript.json`

- Purpose: Configures authentication scopes, runtime, and web app access for a Google Apps Script project.  
- Exported functions/routes: None (configuration-only file).  
- Key DOM IDs / localStorage keys / config constants: None.  
- Dependencies: None.

---

## `apps-script\Catalogue.js`

### Part 1
- **Purpose**: Computes SKU availability, sellability, and live pause reasons using order and stock data, with caching and exclusion rules.  

- **Main functions**:  
  - `computeAvailability_`: Calculates physical, reserved, allocated, and available stock per SKU.  
  - `isSkuSellable_`: Determines if a SKU is publicly sellable (excludes 理事服, checks active status, price, and stock).  
  - `evaluateLivePauseReasons_`: Evaluates pause triggers (manual, abuse, staff backlog).  

- **Key constants**:  
  - `CATALOGUE_CACHE_KEY_`: Cache key for static catalogue.  
  - `CATALOGUE_FULL_CACHE_KEY_`: Cache key for full catalogue data.  
  - `CATALOGUE_FULL_CACHE_TTL_SEC_`: Cache TTL (60 seconds).  

- **Dependencies**:  
  - `effectiveStatus_`, `readTable_`, `parsePriceSen_`, `isLishifuSku_`, `upsertHealth_`, `clearHealth_` (assumed in other files).  
  - External data: Orders, OrderLines, collections, frozenSkus.  

- **Note**: File is incomplete (truncated at `var re`).

### Part 2
- **Purpose**: Computes and returns a public catalogue snapshot with filtered, validated SKUs and collections, including availability and slot occupancy data.  

- **Main functions / endpoints**:  
  - `getPublicCatalogue_` (public GET handler for `/catalogue`)  
  - `getCurrentCatalogueSnapshot_` (builds/retrieves cached catalogue data)  
  - `computeSlotOccupancy_` (calculates slot usage from open orders)  

- **Key constants / IDs**:  
  - `CATALOGUE_CACHE_KEY_` (cache key for catalogue snapshot)  
  - `requiredJobs` (e.g., `last_recovery_run_at`, `last_email_reconciler_run_at`)  
  - `frozenSkus` (integrity check for frozen SKUs)  
  - `collectionsById`, `publicCollections`, `publicSkus` (output structures)  

- **Dependencies**:  
  - `readTable_`, `readConfig_`, `getIntegrityFrozenSkus_`, `parsePriceSen_`, `isSkuSellable_`, `pickAllowlistedSku_`  
  - `effectiveStatus_`, `computeAvailability_` (from other files)  
  - `ctx` (context object with `nowMs`, `cfg`, etc.)

### Part 3
- Purpose: Constructs a filtered, public-facing catalogue object with active announcements, open slots, shop state, and product data based on current time and configuration.  
- Main exports:  
  - `publicAnns`: Filtered announcements (active, within time range).  
  - `publicSlots`: Open slots with capacity and booking cutoff.  
  - `shopState`: "open", "paused", or "closed" based on config and pause reasons.  
  - `shopMsg`: Message for closed/paused state.  
- Key constants:  
  - `ctx.nowMs`: Current time in milliseconds.  
  - `cfg.shop_open`: Flag for shop open status.  
  - `cfg.closed_message`, `cfg.paused_message`: Messages for shop states.  
- Dependencies:  
  - `snap.announcements`, `snap.size_guides`, `snap.text`  
  - `slotsRows`, `slotOcc` (from prior context)  
  - `evaluateLivePauseReasons_`, `photoPublicUrl_`, `isTruthyBool_` (helper functions)  
- DOM/Storage: None.  
- External config: `cfg`, `ctx`, `orders`, `frozenSkus` (passed in).

---

## `apps-script\Commands.js`

### Part 1
- **Purpose**: Implements staff command handling with input validation, SHA-256 hashing, row ID assignment, and dispatch logic for specific tab actions (PaymentEntries, AdjustmentRequests, Handover, Actions).  

- **Main functions & endpoints**:  
  - `canonicalCommandPayload_`: Extracts and hashes command payload.  
  - `assignMissingRowIds_`: Assigns stable `row_id` to non-empty rows.  
  - `dispatchCapturedCommand_`: Routes command to appropriate handler based on tab.  
  - Tab-specific handlers: `recordPayment_`, `recordRefund_`, `adjustStock_`, `markCollected_`, `confirmPayment_`, `rejectReceipt_`, `reinstateOrder_`, `cancelOrder_`, `reissueLink_`, `reissueInstructions_`, `withdrawDestination_`.  

- **Key constants**:  
  - `STAFF_COMMAND_TABS_`: Tabs that support staff commands.  
  - `WORKER_EDITABLE_TABS_`: Tabs editable by workers.  
  - `BOOL_ENUM_`, `PHOTOS_STATUS_ENUM_`, `ACTIONS_ENUM_`: Valid enum values for inputs.  
  - `COMMAND_META_COLS_`: Columns excluded from payload hashing.  

- **Dependencies**:  
  - Relies on `readTable_`, `getTabHandle_`, `updateRowCell_`, `generateId_`, and `Utilities.computeDigest`.  
  - Depends on other functions (e.g., `recordPayment_`, `adjustStock_`, `reissueLink_`) defined elsewhere.  
  - Assumes `enqueueEmail_` and `readTable_` are available in context.  

- **Note**: File is cut off mid-function (`withdrawDestination_`); incomplete.

### Part 2
- **Purpose**: Processes staff command actions (e.g., submit, assign, void) from spreadsheet rows, captures them in CommandLog, executes actions, and tracks execution status with integrity checks.  

- **Main functions / endpoints**:  
  - `sweepCommands_`: Executes all staff command tab actions, captures into CommandLog, applies commands, and tracks outcomes.  
  - `handleStaffEdit_`: Trigger handler for cell edits in staff command tabs (only when a `submit` cell is set to "SUBMIT").  
  - `canonicalCommandPayload_`: Normalizes command payload for consistency.  
  - `findRowIndexByRowId_`: Finds row index by row_id (survives sorting).  
  - `dispatchCapturedCommand_`: Executes a command payload after capture.  

- **Key DOM/Storage keys**:  
  - `STAFF_COMMAND_TABS_`: Array of tab names (e.g., "Assignments", "Flags") where commands are processed.  
  - `CommandLog`: Table storing command history with fields: `command_id`, `tab_name`, `row_id`, `status`, `result_message`.  
  - `row_id`, `submit`, `self_reported_by`, `payload_json`, `payload_hash`.  

- **Dependencies**:  
  - `createExecContext_`: Provides execution context (nowMs, spreadsheet).  
  - `readTable_`, `appendRows_`, `updateRowFields_`: For reading, appending, and modifying spreadsheet rows.  
  - `withScriptLock_`: Ensures thread-safe execution of command sweeps.  
  - `upsertHealth_`: Logs health warnings for tampered or incomplete commands.  
  - `syncPhotos_`, `trySendSingleEmailNow_`, `isEmailQueueOnly_`: For photo sync and email delivery.  

- **Note**: All actions are processed in a locked context to prevent race conditions; draft or already-captured rows are skipped.

### Part 3
- **Purpose**: Enforces system tab integrity and applies sheet protections/validations for staff tabs, ensuring data consistency and access control.  

- **Main functions / endpoints**:  
  - `checkSystemTabIntegrity_` – Validates primary IDs across system tabs for duplicates/missing values.  
  - `applySheetProtections_` – Applies sheet-level protections and column-level range protections with email-based access control.  
  - `applySheetValidations_` – Applies data validations, text formatting, and header notes to staff tabs.  

- **Key DOM IDs / config keys**:  
  - `idCols`: Maps tab names to primary ID column names (e.g., Orders → order_id).  
  - `protectedTabs`: List of system tabs to protect.  
  - `WORKER_EDITABLE_TABS_`, `STAFF_COMMAND_TABS_`: Configs defining editable tabs and command tabs.  
  - `BOOL_ENUM_`: Enum values for boolean data validation (e.g., true/false).  

- **Dependencies**:  
  - `getTabHandle_` – Retrieves tab metadata (sheet, colMap, etc.).  
  - `readTable_` – Reads tab data for integrity checks.  
  - `upsertHealth_`, `clearHealth_` – Updates system health status.  
  - `protectDashboardSheet_` – Protects the Dashboard sheet.  
  - `createExecContext_` – Creates execution context if ctx is missing.

### Part 4
- Purpose: Defines schema, validation rules, and metadata for spreadsheet data entries across multiple tabs (e.g., Merch, Slots, Photos), including field types, constraints, and formatting notes.  

- Main functions/endpoints: None exported; configuration data used internally by spreadsheet validation logic.  

- Key DOM IDs / localStorage keys / config constants:  
  - `targetTabs`: Array of tab names used for validation.  
  - `textFormatCols`, `headerNotes`, `fkSpecs`: Configuration objects defining column formats and field notes.  
  - `BOOL_ENUM_`, `PHOTOS_STATUS_ENUM_`, `ACTIONS_ENUM_`: Enum constants for field values.  

- Dependencies:  
  - `getTabHandle_`: Function (not shown) to retrieve tab-specific sheet handle.  
  - Assumes `SpreadsheetApp` is available for data validation.  
  - Relies on `c` (context) to access current spreadsheet.

### Part 5
- Purpose: Applies data validations, text formatting, and notes to spreadsheet columns based on configuration specs per tab.  
- Main functions:  
  - `applyDataValidationRules`: Applies dropdown lists and foreign key validations to columns.  
  - `applyTextFormats`: Applies text formatting (e.g., "@") to text columns.  
  - `applyHeaderNotes`: Applies notes to header cells.  
- Key DOM/Config IDs:  
  - `handle.colMap`: Maps column names to indices.  
  - `listSpecs`, `fkSpecs`, `textFormatCols`, `headerNotes`: Configuration objects per tab.  
  - `targetTabs`: List of tabs to process.  
- Dependencies:  
  - `getTabHandle_`: Retrieves tab-specific handle (sheet, colMap, etc.).  
  - `handle.sheet`: Spreadsheet sheet object with range methods.  
- Output: Returns success status and metrics on applied validations, formats, and notes.

---

## `apps-script\Emails.js`

### Part 1
- **Purpose**: Manages email queuing, prioritization, deduplication, and delivery with authority checks and quota-aware sending.  

- **Main functions**:  
  - `isEmailQueueOnly_`: Determines if emails should be queued or sent immediately.  
  - `canCurrentUserSendEmails_`: Validates user permission to send emails.  
  - `sendEmailMessage_`: Sends email using GmailApp or MailApp with SPF/DKIM safety.  
  - `escapeHtml_`: Sanitizes strings for safe HTML rendering.  
  - `enqueueEmail_`: Adds event-keyed email to EmailLog with deduplication.  
  - `reconcileEmails_`: Derives and enqueues emails based on order state (e.g., payment, fulfillment).  

- **Key constants/IDs**:  
  - `EMAIL_PRIORITIES_`: Priority mapping for email types.  
  - `EmailLog`: Table name for email queue storage.  
  - `Orders`: Table name for order data used in reconciliation.  
  - `EMAIL_WORKER_EMAIL`, `EMAIL_QUEUE_ONLY`: Script properties for access and send behavior.  

- **Dependencies**:  
  - `readTable_`, `readConfig_`, `effectiveStatus_`, `withScriptLock_` (from other files).  
  - `Session.getEffectiveUser()` for user identity checks.

### Part 2
- **Purpose**: Generates bilingual email content (subject, body, HTML) for order updates based on order state and user context.  

- **Main functions**:  
  - `getEmailSubject_`: Builds subject line with order ID and type.  
  - `formatEmailSlotLabel_`: Formats pickup slot date/time and location.  
  - `buildOrderEmailSummary_`: Constructs order items, total, and slot label.  
  - `buildEmailContent_`: Assembles full email content (subject, intro, greeting, body) per email type.  

- **Key DOM/Config IDs/Keys**:  
  - `ctx.props.SITE_ORIGIN` (site base URL)  
  - `ctx.props.server_secret` (used for token/pickup code derivation)  
  - `ord.order_id`, `ord.token_version`, `ord.slot_id`, `ord.dest_id` (order fields)  
  - `row.type` (email type: order_ack, payment_confirmed, etc.)  

- **Dependencies**:  
  - `readConfig_`, `readTable_`, `findSlot_`, `findDestination_`, `deriveOrderToken_`, `derivePickupCode_`, `effectiveStatus_`, `formatSheetDate_`, `formatSheetTime_`  
  - `buildDailyDigestEmail_` (for digest emails)

### Part 3
- **Purpose**: Generates email content (text and HTML) for order notifications and handles stale email row suppression and reconciliation.  

- **Main functions / endpoints**:  
  - `generateEmailContent()` – Creates email body and subject from order data.  
  - `shouldSuppressEmailRow_()` – Determines if an email should be suppressed based on order status.  
  - `findEmailLogRowByKey_()` – Locates an email log row by message key.  
  - `reconcileStaleSendingEmails_()` – Marks stale "sending" email rows as "uncertain" to prevent double sends.  

- **Key DOM IDs / localStorage / config constants**:  
  - `greetingZh`, `introZh`, `greetingEn`, `introEn` – Strings used in email body.  
  - `cfg.recovery_age_minutes` – Config value (default 2) for stale email timeout.  
  - `message_key`, `order_id`, `link` – Used in email metadata and routing.  

- **Dependencies on other files**:  
  - `readTable_()`, `readConfig_()`, `updateRowFields_()`, `upsertHealth_()` – Assume defined in shared utility files.  
  - `effectiveStatus_()`, `isLinkAccessible_()` – Assumed helper functions for order status and link validity.

### Part 4
- **Purpose**: Processes email queue entries by priority, respecting daily quota and suppressing stale messages, with atomic state updates under script lock.  

- **Main functions**:  
  - `trySendSingleEmailNow_` – Sends a single email if eligible, handles quota, priority, and suppression.  
  - `processEmailQueue_` – Iterates over queued emails, prioritizes them, and processes in order with quota checks.  

- **Key DOM IDs / Storage / Constants**:  
  - No DOM IDs.  
  - `localStorage` keys: `email_send_error:<key>` (used for error tracking).  
  - Config constants: `daily_email_quota` (default 90), `priority` (default 6).  

- **Dependencies**:  
  - `canCurrentUserSendEmails_`, `readConfig_`, `readTable_`, `findEmailLogRowByKey_`, `shouldSuppressEmailRow_`, `updateRowFields_`, `updateRowCell_`, `sendEmailMessage_`, `clearHealth_`, `withScriptLock_`, `reconcileStaleSendingEmails_`.

### Part 5
- Purpose: Processes email queue entries, sends emails with error/deferred handling and updates email log status.  
- Main functions: `sendEmailMessage_`, `updateRowFields_`, `findEmailLogRowByKey_`, `upsertHealth_`, `clearHealth_`  
- Key DOM IDs / localStorage keys: None (uses internal context, no DOM or localStorage)  
- Config constants: `email_quota_exhausted`, `email_send_error:KEY`, `last_digest_at`  
- Dependencies: `buildEmailContent_`, `readTable_`, `withScriptLock_`, `setConfigValue_`

---

## `apps-script\Hardening.js`

### Part 1
- **Purpose**: Enforces order closure, 90-day data anonymisation, and retention cleanup with secure transitions and PII scrubbing.  
- **Main functions**:  
  - `isOrderAnonymised_` – checks if an order is already anonymised.  
  - `scrubTransitionReason_` – sanitises free-text reasons while preserving machine codes.  
  - `evaluateOrderClosures_` – determines when orders should close based on fulfilment and financial status.  
  - `runRetentionCleanup_` – triggers retention actions: deletes receipts, anonymises data, and updates logs.  
- **Key constants**:  
  - `REDACTED_SENTINEL_` = '[REDACTED]' (used for PII redaction).  
  - `PRESERVED_TRANSITION_CODES_` – list of transition codes that are exempt from scrubbing.  
  - `SAFE_TRANSITION_PREFIXES_` – prefixes for safe, non-sensitive transitions.  
  - `FREE_TEXT_TRANSITION_PREFIXES_` – prefixes for free-text reasons that are scrubbed.  
- **Dependencies**:  
  - `readConfig_`, `readTable_`, `updateRowFields_`, `writeTransition_`, `effectiveStatus_`, `isWithinLateEvidenceWindow_`, `parseFlags_`, `computeOrderBalances_` (all assumed in other files).  
  - `withScriptLock_` – for thread-safe operations.

### Part 2
- **Purpose**: Runs retention cleanup and daily backup operations for a Google Sheets-based system, anonymizing sensitive data and managing backups with error logging.  

- **Main functions / endpoints**:  
  - `runRetentionCleanup_()` – Anonymizes order-related fields and logs; tracks scrubbed entries and errors.  
  - `runDailyBackup_()` – Creates a dated backup of the spreadsheet, prunes old copies, and handles error logging.  

- **Key DOM/Storage keys**:  
  - `REDACTED_SENTINEL_` – Sentinel value for redacted fields.  
  - `last_retention_run_at`, `last_backup_at` – Config keys for tracking last run times.  
  - `retention_cleanup_errors`, `backup_error` – Health metrics for error tracking.  

- **Dependencies**:  
  - `readTable_`, `updateRowFields_`, `updateRowCell_`, `scrubTransitionReason_`, `setConfigValue_`, `upsertHealth_`, `clearHealth_`, `withScriptLock_`, `readConfig_` – All from other files in the system.  

- **Note**: File is incomplete (truncated at end), and `lockRes` is cut off mid-assignment.

### Part 3
- Purpose: Evaluate operational health alerts including payment backlogs, stale workers, uncollected orders, GitHub token expiry, and stuck published photos.  

- Main functions / endpoints:  
  - `evaluateOperationalHealth_()` – core function that evaluates health alerts and updates Health table.  

- Key DOM IDs / config keys:  
  - `cfg.staff_backlog_days`, `cfg.reminder_d5_days`, `cfg.uncollected_warn_days`, `cfg.worker_stale_hours`, `cfg.github_token_warn_days`  
  - `ctx.nowMs`, `ctx.lockHeld`, `ctx.nowIso`  
  - Health alert keys: `review_backlog:`, `paid_uncollected:`, `order_flag:`, `worker_stale`, `github_token_expiry`, `photos_stuck_unpublished`  

- Dependencies:  
  - `checkSchemaCompatibility_()`  
  - `readConfig_()`, `readTable_()` (for Orders, Slots, Photos, Health)  
  - `effectiveStatus_()`, `parseFlags_()`, `parseSlotEndMs_()`  
  - `upsertHealth_()`, `clearHealth_()`, `evaluateLivePauseReasons_()`  
  - `getIntegrityFrozenSkus_()`  

- Notes:  
  - Runs under lock to prevent race conditions.  
  - Updates Health table with severity levels and messages.  
  - Triggers alerts for unreviewed payments, stale workers, expired tokens, and stuck photos.  
  - Closes stale alerts when conditions no longer apply.

### Part 4
- **Purpose**: Builds a daily digest email for the CSV Music Club store, including status, alerts, and job run timestamps, formatted for readability and actionability.  

- **Main functions / endpoints**:  
  - `formatDigestMytTime_()` – Formats ISO timestamp to MYT time string.  
  - `buildDailyDigestEmail_()` – Assembles email subject, plain text, and HTML body.  

- **Key DOM/Config IDs/Keys**:  
  - `ctx.props.SPREADSHEET_ID` / `ctx.book.getId()` – Source spreadsheet ID.  
  - `cfg.last_*_run_at` – Job run timestamps (e.g., recovery, backup).  
  - `openAlerts`, `pauseReasons`, `pendingReviews`, `overdueReviews` – Status metrics.  

- **Dependencies**:  
  - `readConfig_()`, `readTable_()`, `effectiveStatus_()`, `getIntegrityFrozenSkus_()`, `evaluateLivePauseReasons_()` – All from other files in the app.  
  - `escapeHtml_()` – For safe HTML output.  
  - `formatSheetDate_()` / `formatSheetTime_()` – For date/time formatting.

### Part 5
- **Purpose**: Generates and sends a daily system health digest email to committee members with shop status, alerts, and job logs.  

- **Main functions**:  
  - `formatDailyDigest_`: Builds HTML email body with formatted health data.  
  - `sendDailyDigest_`: Queues and processes the daily digest email.  
  - `rotateServerSecret_`: Rotates server secret and queues email resends for active orders.  

- **Key DOM/Config elements**:  
  - `dayLabel`, `shopStateText`, `pauseText`, `pendingReviews`, `overdueReviews`, `paidCount`, `quotaRemaining`  
  - `cfg.committee_email`, `ctx.book.getOwner()`, `eventRef`, `server_secret` (in ScriptProperties)  
  - `shopBadgeColor`, `overdueColor` (CSS colors)  

- **Dependencies**:  
  - `evaluateOperationalHealth_`, `readConfig_`, `formatSheetDate_`, `canCurrentUserSendEmails_`, `enqueueEmail_`, `processEmailQueue_`, `withScriptLock_`

### Part 6
- Purpose: Rotates the server secret and queues link resends for eligible orders, updating configuration and tracking transition.  
- Main function: `rotateServerSecret` – handles secret rotation, config update, transition logging, and email resends.  
- Key DOM IDs / localStorage keys: None (uses app script context, no DOM or localStorage).  
- Config constants: `secret_epoch` (updated from previous to next epoch).  
- Dependencies: `readConfig_`, `setConfigValue_`, `readTable_`, `isLinkAccessible_`, `isOrderAnonymised_`, `enqueueEmail_`, `writeTransition_`.

---

## `apps-script\Money.js`

### Part 1
- **Purpose**: Internal money operations core for managing bank transactions, allocations, balances, and blocking flags with crash recovery and duplicate protection.  

- **Main functions**:  
  - `getOpsStatusMap_` – Maps op_id to status from Operations.  
  - `getEffectiveTransactions_` – Filters active, non-voided transactions with committed operations.  
  - `getEffectiveAllocations_` – Filters active, non-voided allocations with valid parent transactions.  
  - `computeOrderBalances_` – Derives order-level balances and labels (paid, overpaid, refund owed, etc.).  
  - `computeEffectiveOrderBalances_` – Wrapper for balance computation using effective records.  
  - `getTxnAllocatedTotal_` – Sums allocated amounts for a given transaction ID.  
  - `getBlockingFlags_` – Extracts blocking flags from order flags.  
  - `updateOrderFlag_` – Adds/removes flags on an order (in-memory and sheet).  
  - `recordPayment_` – Records payment to orders with validation, recovery, and locking.  

- **Key constants**:  
  - `BLOCKING_FLAGS_` – List of flags that trigger blocking (e.g., duplicate reference, over-allocated).  

- **Dependencies**:  
  - `readTable_` – Reads data from sheets (Orders, Allocations, BankTransactions, Operations).  
  - `parseFlags_`, `serializeFlags_` – Flag parsing/serialization.  
  - `updateRowCell_` – Updates sheet cells.  
  - `runRecovery_` – Handles crash recovery for money operations.  
  - `withScriptLock_` – Ensures thread-safe execution.  

- **No public API endpoints** – All functions are internal-only and not exposed via doPost.

### Part 2
- Purpose: Validates and records a payment allocation to orders, ensuring input integrity, transaction consistency, and state transitions.  

- Main functions / endpoints:  
  - `recordPayment()` (core logic) – processes payment allocation with validation, transaction creation, and order status updates.  

- Key DOM IDs / localStorage keys / config constants:  
  - None (pure backend logic; no DOM or localStorage references).  

- Dependencies on other files:  
  - `readTable_`, `getOpsStatusMap_`, `getEffectiveTransactions_`, `getTxnAllocatedTotal_`, `updateOrderFlag_`, `writeTransition_`, `appendRows_`, `updateRowCell_`, `updateRowFields_`, `computeOrderBalances_`, `effectiveStatus_`, `generateId_`, `maybeCrash_`.  

- Critical validation checks:  
  - Non-zero, positive amount_sen.  
  - Closed orders cannot accept new payments.  
  - No duplicate (dest_id, bank_reference) in active transactions.  
  - Total allocations ≤ transaction amount.  
  - Order status transitions (pending → payment_submitted, expired → expired).

### Part 3
- Purpose: Handles refund recording and voiding operations with input validation, state updates, and audit trail logging.  

- Main functions:  
  - `recordRefund_`: Records a refund with validation, operations-backed commit, and balance updates.  
  - `voidEntry_`: Void an allocation or transaction (cascading), with reason validation.  

- Key DOM IDs / localStorage / config: None.  
- Dependencies:  
  - `readTable_`, `appendRows_`, `updateRowFields_`, `updateOrderFlag_`, `writeTransition_`, `computeOrderBalances_`, `getEffectiveTransactions_`, `getOpsStatusMap_`, `generateId_`, `maybeCrash_`, `enqueueEmail_`.  

- Critical validations:  
  - Order ID and positive integer amount required.  
  - Refund must not exceed net retained balance (with override check).  
  - No duplicate bank reference across effective transactions.  
  - Reason required for void operations.  

- Error cases:  
  - Invalid input, exceeding balance, duplicate bank reference.  
- Flow: Validates → writes to Operations/BankTransactions/Allocations → updates order flags → logs transition → optionally sends email.

### Part 4
- **Purpose**: Handles voiding of allocations or bank transactions with validation and state transitions, and overrides order flags with reason checks.  

- **Main functions**:  
  - `voidAllocation_` – voids an allocation by ID with status update and transition logging.  
  - `voidTransaction_` – voids a bank transaction, voids linked allocations, and logs transition.  
  - `overrideFlag_` – overrides a blocking flag on an order with validation and transition logging.  

- **Key identifiers**:  
  - `params.alloc_id`, `params.txn_id`, `params.order_id`, `params.flag`, `params.reason`, `params.recorded_by`  
  - DOM/ctx keys: `_rowIndex`, `status`, `last_reviewed_at`, `order_id`, `txn_id`  

- **Dependencies**:  
  - `readTable_`, `updateRowCell_`, `writeTransition_`, `maybeCrash_`, `updateOrderFlag_`  

- **Validation rules**:  
  - Requires `alloc_id` or `txn_id`.  
  - Prevents overriding `over_allocated` flag.  
  - Validates order existence and required inputs.

---

## `apps-script\Operations.js`

### Part 1
- Purpose: Executes stock operations with atomic commit points and integrity recovery, ensuring no duplicate deductions and consistent state via single-cell commit and cache repair.  
- Main functions:  
  - `executeStockOperation_`: Handles stock operations (e.g., collect), validates entries, manages prepared/committed states, and ensures atomicity.  
  - `repairOrderCollectedCache_`: Fixes missing 'collected' status in Orders table for recovery.  
- Key DOM IDs / IDs: None (uses internal table row indices via `_rowIndex`).  
- LocalStorage keys / config: None (uses in-memory tables via `readTable_`, `appendRows_`).  
- Dependencies:  
  - `readTable_`, `appendRows_`, `updateRowCell_`, `writeTransition_`, `upsertHealth_`, `maybeCrash_`, `generateId_` (from shared utility functions).  
  - `withScriptLock_` (for script-level locking).  
  - `__P1_CRASH_HOOK__` (for crash recovery hooks).

### Part 2
- **Purpose**: Implements deterministic crash recovery for stock and money operations, rolling forward valid ops and voiding invalid ones with integrity checks.  

- **Main functions / endpoints**:  
  - `computePhysicalStock_` – computes physical stock from ledger entries for committed operations.  
  - `runRecovery_` – orchestrates recovery logic for operations, allocations, orders, and transactions.  

- **Key DOM IDs / localStorage keys / config constants**:  
  - `ctx.lockHeld`, `ctx.nowMs`, `ctx.nowIso` – context variables for time and lock state.  
  - `cfg.recovery_age_minutes` – config value for age threshold for recovery.  
  - `op.status`, `op.ref`, `op.op_id`, `op.expected_lines` – operation metadata.  
  - `ledgerByOp`, `allocsByOp`, `txnsById`, `ordersById`, `ordersByOpId` – indexed data structures for lookup.  

- **Dependencies on other files**:  
  - `readTable_`, `readConfig_`, `updateRowCell_`, `writeTransition_`, `upsertHealth_` – utility functions for data access and state updates.

### Part 3
- Purpose: Process and validate operations (e.g., collect, payment) in a recovery flow, updating statuses, voiding duplicates, and repairing order data.  

- Main functions / logic:  
  - Validates line count against expected; commits or voids operations based on completeness.  
  - Detects and voids duplicate collect operations.  
  - Cascades voiding of allocations linked to voided transactions.  
  - Manages integrity alerts for unresolved SKUs and clears resolved ones.  
  - Repairs order status and flags based on committed payment/refund operations and balance calculations.  

- Key DOM/Storage keys:  
  - `unresolvedSkus` (object) – tracks unresolved operations by SKU.  
  - `committedCollectRefs` (object) – tracks committed collect operations by order ID.  
  - `moneyOrderIds` (object) – maps order IDs to op IDs for payment operations.  

- Dependencies:  
  - `updateRowCell_`, `updateRowFields_`, `writeTransition_`, `readTable_`, `clearHealth_`, `repairOrderCollectedCache_`, `computeOrderBalances_`, `effectiveStatus_`, `parseFlags_`, `serializeFlags_` (all helper functions).  

- No exposed routes or API endpoints.

### Part 4
- Purpose: Cleans orphaned order lines older than a threshold and updates status summary, triggering cache invalidation if any operations were performed.  
- Main functions: `deleteRowsByIndices_`, `writeTransition_`, `invalidateCatalogueResponseCache_`  
- Key DOM/IDs: None  
- LocalStorage keys: None  
- Config constants: `thresholdMs`, `ctx.nowMs`  
- Dependencies: `ordersByOpId`, `orderLines`, `summary`, `ctx` (from context)

---

## `apps-script\Orders.js`

### Part 1
- **Purpose**: Compute order state, can-actions, and public payload from internal order data with idempotent, secure, and time-bound logic.  

- **Main functions**:  
  - `effectiveStatus_` – determines order status with expiry validation.  
  - `getDestinationQrDataUrl_` – fetches and caches QR code as data URL.  
  - `orderNeedsNewSlot_` – checks if slot version or flag requires new slot.  
  - `parseSlotEndMs_` – parses slot end time in KL timezone.  
  - `computeDisplayState_` – derives public display state from order and slot.  
  - `isWithinLateEvidenceWindow_` – checks if expired/cancelled order is within late-evidence period.  
  - `countCompletedUploads_` – counts completed uploads for an order.  
  - `computeCanActions_` – computes allowed actions (upload, cancel, reschedule).  
  - `formatOrderPayload_` – formats consistent public order object for API.  

- **Key constants**:  
  - `QR_CACHE_PREFIX_` – cache key prefix for QR code data URLs.  
  - `cfg.late_evidence_days` – config for late evidence window (default 14 days).  
  - `cfg.max_uploads_per_order` – max uploads per order (default 3).  

- **Dependencies**:  
  - `parseFlags_` – parses order flags (assumed in other files).  
  - `formatSheetDate_`, `formatSheetTime_` – date/time formatting (assumed in other files).  
  - `derivePickupCode_` – derives pickup code from order ID and secret (assumed in other files).  
  - `readTable_` – reads table data (e.g., UploadLog) from Sheets.  
  - `ctx.nowMs`, `ctx.props.server_secret`, `ctx` – context object with current time and server config.  

- **Assumes**:  
  - `order`, `slot`, `balances`, `dest`, `lines` are provided inputs.  
  - All functions operate within a script context (`ctx`) with access to Sheets, Drive, and config.

### Part 2
- Purpose: Validates and processes order creation requests with input sanitization, replay protection, and integrity checks.  

- Main functions:  
  - `authenticateOrder_`: Verifies order token and link accessibility.  
  - `findDestination_`: Retrieves payment destination by ID or current active status.  
  - `findSlot_`: Retrieves slot by ID.  
  - `handleOrderCreate_`: Validates input, checks request replay, and processes order creation.  

- Key DOM IDs / localStorage keys / config constants:  
  - No DOM IDs or localStorage keys.  
  - Config constants: `cfg.secret_epoch`, `cfg.shop_open`, `cfg.closed_message`.  

- Dependencies:  
  - `readTable_`, `readConfig_`, `normalizeEmail_`, `normalizeMalaysiaPhone_`, `aggregateLines_`, `computeCheckoutFingerprint_`, `verifyOrderToken_`, `isLinkAccessible_`, `effectiveStatus_`, `computeEffectiveOrderBalances_`, `countCompletedUploads_`, `getIntegrityFrozenSkus_`, `evaluateLivePauseReasons_`, `withScriptLock_`, `runRecovery_`.

### Part 3
- Purpose: Validate and build a new order with checks for policy, volume, contact limits, availability, and slot constraints.  
- Main functions:  
  - `effectiveStatus_` (helper)  
  - `isSkuSellable_` (helper)  
  - `findSlot_`, `computeSlotOccupancy_`  
  - `getCurrentCatalogueSnapshot_`, `computeAvailability_`  
  - `parsePriceSen_`, `generateId_`, `appendRows_`, `maybeCrash_`  
- Key DOM/Config IDs/Keys:  
  - `cfg.max_units_per_order`, `cfg.max_orders_per_hour`, `cfg.max_pending_per_contact`, `cfg.max_submitted_per_contact`, `cfg.hold_hours`  
  - `lctx.nowMs`, `lctx.nowIso`, `lctx.nowMs`  
- Dependencies:  
  - `Orders.js` (imports `cfg`, `lctx`, `orders`, `aggLines`, `slotId`, `emailNorm`, `whatsappNorm`)  
  - `getCurrentCatalogueSnapshot_`, `computeAvailability_`, `isLishifuSku_`, `isSkuSellable_`, `parsePriceSen_` (all helpers)  
  - `findDestination_`, `findSlot_`, `computeSlotOccupancy_` (external logic)

### Part 4
- **Purpose**: Handles order creation, retrieval, and cancellation with state validation and data persistence.  

- **Main functions / endpoints**:  
  - `handleOrderCreate_` – Creates a new order, writes to spreadsheet, logs transition.  
  - `handleOrderGet_` – Retrieves an order with current status and metadata.  
  - `handleOrderCancel_` – Cancels an order in pending_payment state, updates flags, logs transition.  

- **Key DOM IDs / localStorage / config**:  
  - No DOM IDs or localStorage keys.  
  - Config: `cfg` (read via `readConfig_`), `server_secret`, `secret_epoch`.  
  - Constants: `lctx.nowIso`, `lctx.nowMs`, `op_id`, `order_id`, `slot_id`, `dest_id`.  

- **Dependencies**:  
  - `authenticateOrder_`, `readConfig_`, `readTable_`, `findSlot_`, `findDestination_`, `computeEffectiveOrderBalances_`, `effectiveStatus_`, `updateRowFields_`, `writeTransition_`, `invalidateCatalogueResponseCache_`, `deriveOrderToken_`, `formatOrderPayload_`, `getDestinationQrDataUrl_`, `trySendSingleEmailNow_`, `enqueueEmail_`, `isEmailQueueOnly_`.

### Part 5
- Purpose: Handles order-related API endpoints (cancel, reschedule, find) with state validation, authentication, and data updates.  
- Main functions:  
  - `handleOrderRequestCancel_` – processes buyer-initiated cancel request.  
  - `handleOrderReschedule_` – handles slot rescheduling with availability and capacity checks.  
  - `handleOrderFind_` – finds orders by contact (email or Malaysian phone).  
- Key DOM/IDs: None.  
- LocalStorage/Config keys: `cfg` (config), `auth`, `flags`, `slot_id`, `dest_id`.  
- Dependencies:  
  - `authenticateOrder_`, `effectiveStatus_`, `parseFlags_`, `computeEffectiveOrderBalances_`, `findSlot_`, `serializeFlags_`, `updateRowCell_`, `writeTransition_`, `invalidateCatalogueResponseCache_`, `normalizeEmail_`, `normalizeMalaysiaPhone_`.  
  - Shared data: `readTable_`, `countCompletedUploads_`, `getDestinationQrDataUrl_`, `formatOrderPayload_`.

### Part 6
- **Purpose**: Handles confirmation of order payments and email queuing for link resends, with state validation and availability checks.  

- **Main functions / endpoints**:  
  - `confirmPayment_` – Validates order state, balances, and flags; updates order status and queues email if needed.  
  - Logic for link resend queueing (based on email/phone match, cooldown, daily cap).  

- **Key DOM IDs / localStorage keys / config constants**:  
  - `cfg.link_resend_daily_cap` (default 3)  
  - `cfg.link_resend_cooldown_minutes` (default 3)  
  - `ctx.nowMs`, `ctx.nowIso` – timestamps used for state checks  
  - `order_id`, `email_norm`, `whatsapp_norm`, `order_id`, `status`, `flags` – order fields used in logic  

- **Dependencies on other files**:  
  - `readConfig_`, `readTable_`, `updateRowFields_`, `computeEffectiveOrderBalances_`, `getBlockingFlags_`, `serializeFlags_`, `isEmailQueueOnly_`, `trySendSingleEmailNow_`, `withScriptLock_`, `updateOrderFlag_`, `updateRowCell_`, `computeAvailability_`, `getIntegrityFrozenSkus_`  

- **Note**: Internal functions; not exposed via API routes.

### Part 7
- Purpose: Handles order status transitions for payment confirmation, rejection, review, and reinstatement with state validation and caching updates.  

- Main functions:  
  - `confirmPayment_` – confirms payment, updates status, and sends email.  
  - `rejectReceipt_` – rejects payment submission, moves to pending_payment with expiry.  
  - `markReviewed_` – marks order as reviewed, updates timestamp and notes.  
  - `reinstateOrder_` – reinstates expired/cancelled orders to pending_payment or paid, validates availability.  

- Key constants:  
  - `cfg.reject_hold_hours` (default 24h)  
  - `cfg.hold_hours` (default 48h)  
  - `cfg.anonymise_after_days` (default 90d)  

- DOM/Storage keys:  
  - `review_backlog:<order_id>` (cleared on status change)  
  - `email_message_key` (stored if email sent)  

- Dependencies:  
  - `readTable_`, `readConfig_`, `effectiveStatus_`, `updateRowFields_`, `writeTransition_`, `clearHealth_`, `invalidateCatalogueResponseCache_`, `computeAvailability_`, `getIntegrityFrozenSkus_`, `enqueueEmail_`, `runRecovery_`

### Part 8
- Purpose: Implements committee-driven order operations (cancel, collect, stock adjust, link reissue) with state validation, locking, and audit logging.  

- Main functions:  
  - `committeeCancel_`: Cancels an order if valid, updates status, flags, and logs transition.  
  - `markCollected_`: Marks order as collected after payment and pickup code verification, updates stock.  
  - `adjustStock_`: Adjusts physical stock via stock operations.  
  - `reissueLink_`: Reissues access link with version bump and optional extension (up to 7 days).  

- Key DOM IDs / Configs:  
  - No DOM IDs.  
  - Config keys: `cfg.anonymise_after_days` (default 90d), `cfg.link_max_extension_days` (default 7d), `ctx.props.server_secret`, `ctx.props.secret_epoch`.  

- Dependencies:  
  - `readTable_`, `effectiveStatus_`, `computeEffectiveOrderBalances_`, `parseFlags_`, `serializeFlags_`, `derivePickupCode_`, `constantTimeEqual_`, `executeStockOperation_`, `updateRowFields_`, `writeTransition_`, `invalidateCatalogueResponseCache_`, `runRecovery_`, `deriveOrderToken_`.

### Part 9
- Purpose: Manages order status transitions and receipt upload logic for Phase 1 orders, with upload limits and pause controls.  
- Main functions:  
  - `setPause_`: Toggles manual or abuse pause in config with transition logging.  
  - `recordReceiptSubmittedForP1_`: Records receipt upload, enforces upload cap, updates order status.  
- Key DOM/Storage IDs: None. Uses `ctx` (context) with internal state (e.g., `ctx.nowMs`, `ctx.nowIso`).  
- Config keys: `max_uploads_per_order` (default 3).  
- Dependencies:  
  - `readConfig_`, `readTable_`, `countCompletedUploads_`, `effectiveStatus_`, `appendRows_`, `updateRowFields_`, `updateOrderFlag_`, `writeTransition_`, `invalidateCatalogueResponseCache_`.  
  - `withScriptLock_` for concurrency control.

---

## `apps-script\Publishing.js`

### Part 1
- **Purpose**: Validates and manages PaymentDestinations integrity, handles withdrawals, reissues instructions, and updates Slots with versioned material changes.  

- **Main functions**:  
  - `verifyDestinationsIntegrity_`: Checks content_hash consistency in PaymentDestinations; logs violations.  
  - `withdrawDestination_`: Withdraws a destination, blocks new orders, logs transition.  
  - `reissueInstructions_`: Updates order instructions to current active destination.  
  - `updateSlot_`: Updates slot details, increments version, triggers versioned changes and emails.  

- **Key constants**:  
  - `PHOTO_FILE_ID_RE_`: Regex for valid photo file IDs (3–200 chars, alphanumeric/underscore).  
  - `PHOTO_MAX_INPUT_BYTES_`: Max allowed photo input size (5MB).  
  - `photoRepoPath_`, `photoPublicUrl_`: Generate GitHub and public URLs for photos.  
  - `computeDestinationHash_`: SHA-256 hash of PaymentDestination fields.  

- **Dependencies**:  
  - `readTable_`, `updateRowCell_`, `writeTransition_`, `upsertHealth_`, `clearHealth_`, `findDestination_`, `findSlot_`, `updateRowFields_` (all from shared context or utility files).  
  - `withScriptLock_` (for concurrency control).  

- **Note**: File truncated mid-function (`para` at end).

### Part 2
- **Purpose**: Validates and publishes snapshot data (collections, merch, etc.) with error checking and ensures data integrity.  

- **Main functions**:  
  - `publishSnapshot_` – validates and publishes snapshot data; returns errors or success.  
  - `assignSlot_` – assigns a slot to an order with state validation and email notification.  
  - `updateRowFields_` – updates row fields in tables (e.g., Orders, Slots).  
  - `readTable_` – reads table data (e.g., Orders, Slots, Merch).  
  - `effectiveStatus_` – determines current order status.  
  - `computeSlotOccupancy_` – checks slot occupancy.  
  - `parseFlags_`, `serializeFlags_` – handles order flags.  

- **Key DOM/Storage keys**:  
  - No DOM IDs; uses `ctx` for state.  
  - `localStorage` keys: none explicitly used.  
  - Config constants: `ctx.nowMs`, `ctx.lockHeld`, `ctx.email_norm`, `ctx.order_id`, `ctx.slot_id`.  

- **Dependencies**:  
  - `withScriptLock_` – for locking execution.  
  - `readTable_` – for reading tables (Merch, Collections, etc.).  
  - `updateRowFields_`, `writeTransition_`, `invalidateCatalogueResponseCache_` – for data updates.  
  - `enqueueEmail_`, `trySendSingleEmailNow_` – for email handling.  
  - `parseSlotEndMs_`, `isTruthyBool_`, `parsePriceSen_` – utility functions.

### Part 3
- Purpose: Validates and publishes merch, slots, text, and announcements data to a snapshot, with error checking and GitHub sync for photos.  
- Main functions:  
  - `publishDraft_` – validates input, constructs payload, saves snapshot, invalidates cache.  
  - `syncPhotos_` – syncs staged photos to GitHub repo (with auth, folder ID, and permission checks).  
- Key DOM/Config IDs/Keys:  
  - `CATALOGUE_CACHE_KEY_` – localStorage key for cache invalidation.  
  - `ctx.props.GITHUB_REPO`, `ctx.props.GITHUB_TOKEN`, `ctx.props.PHOTO_STAGING_FOLDER_ID`, `ctx.props.SITE_ORIGIN` – config props.  
- Dependencies:  
  - `readTable_`, `appendRows_`, `upsertHealth_`, `clearHealth_`, `photoPublicUrl_`, `parseSlotEndMs_`, `isTruthyBool_`, `formatSheetDate_`, `formatSheetTime_` – helper functions.  
  - `CacheService.getScriptCache()` – for cache management.  
  - `Snapshots` table – for versioned data storage.

### Part 4
- **Purpose**: Publish or remove photos from GitHub based on approval status and file validity, with error logging and status updates in Google Sheets.  

- **Main functions**:  
  - `publishPhotos_` – Handles publishing/removal of photos via GitHub API.  
  - `persistExpiredOrders_` – Updates expired orders in the database.  

- **Key DOM IDs / Configs**:  
  - `repo`, `token`, `stagingFolderId` – GitHub repo & auth config.  
  - `PHOTO_FILE_ID_RE_`, `PHOTO_MAX_INPUT_BYTES_` – Validation and size limits.  
  - `siteOrigin` – Base URL for live photo URL checks.  

- **Dependencies**:  
  - `readTable_`, `updateRowFields_`, `isTruthyBool_`, `writeTransition_`, `upsertHealth_`, `clearHealth_` – From shared utility functions.  
  - `photoRepoPath_`, `photoPublicUrl_` – Helper functions for GitHub paths and URLs.

### Part 5
- Purpose: Validates and optionally invalidates cache based on persisted data.  
- Main function: `invalidateCatalogueResponseCache_()` (called if persisted > 0)  
- Key constants: `persisted` (used to trigger cache invalidation)  
- Dependencies: None explicitly stated; assumes access to cached response state  
- DOM/Storage: No DOM IDs or localStorage keys referenced

---

## `apps-script\Receipts.js`

### Part 1
- **Purpose**: Validates receipt uploads by MIME type, file content, size, and order state, ensuring compliance with business rules and logging failures.  

- **Main functions**:  
  - `validateReceiptMagicBytes_`: Checks file magic bytes to reject HEIC/HEIF and validate MIME.  
  - `isOrderUploadableState_`: Determines if an order is in a valid state for receipt upload.  
  - `logReceiptFailure_`: Records receipt upload failures in UploadLog and Health.  
  - `handleOrderUploadReceipt_`: Entry point for receipt upload; validates input, performs checks, and manages state.  

- **Key constants**:  
  - `ALLOWED_RECEIPT_MIMES_`: ['image/jpeg', 'image/png', 'application/pdf']  

- **Dependencies**:  
  - `readConfig_`, `authenticateOrder_`, `effectiveStatus_`, `readTable_`, `findSlot_`, `computeEffectiveOrderBalances_`, `computeDisplayState_`, `bytesToHex_`, `Utilities.base64Decode`, `Utilities.computeDigest`  
  - `withScriptLock_` (for transactional safety)  
  - `updateRowFields_`, `appendRows_`, `upsertHealth_` (for logging and state updates)  

- **Critical flow**:  
  - MIME validation → Base64 decode → Size check → Magic byte validation → Order state check → Deduplication (by SHA-256) → UploadLog entry.

### Part 2
- **Purpose**: Validates and processes receipt uploads, checks for duplicates and upload limits, writes to Drive, and commits with state validation.  

- **Main functions / endpoints**:  
  - `processReceiptUpload()` – core function handling upload validation, Drive write, and commit.  
  - `effectiveStatus_()` – computes order effective status using fresh timestamp.  
  - `isOrderUploadableState_()` – checks if order is in a valid state for upload.  
  - `logReceiptFailure_()` – logs failure with context.  

- **Key DOM IDs / localStorage / config**:  
  - `RECEIPT_FOLDER_ID` / `TEST_RECEIPT_FOLDER_ID` (config constants)  
  - `upload_id`, `order_id`, `sha256`, `mime_type`, `bytes` (input data)  
  - `max_uploads_per_order` (config default: 3)  

- **Dependencies**:  
  - `readTable_`, `createExecContext_`, `withScriptLock_`, `generateId_`, `findSlot_`, `findDestination_`, `computeEffectiveOrderBalances_`, `computeDisplayState_`, `updateRowFields_`  
  - `ctx.book`, `ctx.props` (spreadsheet context)  
  - `DriveApp`, `Utilities.newBlob` (Google Apps Script Drive)

### Part 3
- **Purpose**: Handles receipt upload completion, status updates, and orphan file reconciliation in the receipt workflow.  

- **Main functions / endpoints**:  
  - `processReceiptUpload_` – Processes receipt upload completion, updates order status, and manages upload logs.  
  - `reconcileOrphanReceipts_` – Identifies and trashes orphaned Drive files or marks stale prepared uploads as failed.  

- **Key DOM/Storage/Config constants**:  
  - `ctx.props.RECEIPT_FOLDER_ID` / `TEST_RECEIPT_FOLDER_ID` – Folder ID for receipt storage.  
  - `cfg.recovery_age_minutes` – Threshold for stale prepared uploads (in minutes).  
  - `lctx.nowIso`, `lctx.nowMs` – Timestamps used for age calculations.  

- **Dependencies**:  
  - `readTable_`, `updateRowFields_`, `writeTransition_`, `computeEffectiveOrderBalances_`, `formatOrderPayload_`, `getDestinationQrDataUrl_`, `logReceiptFailure_`, `readConfig_` – All from shared utility functions.  
  - `DriveApp` – For Drive file operations (trashing, folder access).

---

## `apps-script\Router.js`

- **Purpose**: Handles public HTTP GET/POST requests with strict operation whitelisting and JSON-enveloped responses.  

- **Main functions**:  
  - `doGet(e)`: Handles GET requests; only supports `?op=catalogue`.  
  - `doPost(e)`: Handles POST requests; validates and routes operations from a strict whitelist (`order.create`, `order.get`, etc.).  
  - `jsonOutput_()`, `okEnvelope_()`, `errEnvelope_()`, `resultToEnvelope_()`: Format JSON responses with error/ok envelopes.  

- **Key identifiers**:  
  - Route: `GET /?op=catalogue`  
  - POST operations: `order.create`, `order.get`, `order.cancel`, `order.requestCancel`, `order.reschedule`, `order.find`, `order.uploadReceipt`  
  - DOM/Storage: None (uses `ContentService` for output, no DOM IDs or localStorage keys)  

- **Dependencies**:  
  - `createExecContext_()`, `getPublicCatalogue_()`, `handleOrder*()` functions (not defined here, assumed in other files).  
  - `putCachedCatalogueEnvelopeJson_()`, `getCachedCatalogueEnvelopeJson_()` (caching logic).

---

## `apps-script\Security.js`

### Part 1
- **Purpose**: Security primitives for HMAC-SHA-256 order tokens, pickup codes, constant-time comparisons, and data normalization in order validation and checkout fingerprinting.  

- **Main functions**:  
  - `deriveOrderToken_`: Generates order access token via HMAC-SHA-256.  
  - `verifyOrderToken_`: Validates order token with constant-time comparison.  
  - `derivePickupCode_`: Generates 6-digit pickup code from order ID.  
  - `normalizeEmail_`: Validates and normalizes email.  
  - `normalizeMalaysiaPhone_`: Normalizes Malaysian mobile numbers to +601x... format.  
  - `aggregateLines_`: Aggregates duplicate SKU lines with valid quantity.  
  - `computeCheckoutFingerprint_`: Computes SHA-256 fingerprint of checkout data.  
  - `isLinkAccessible_`: Checks if post-closure link is accessible based on timestamps.  

- **Key constants**:  
  - `PUBLIC_SKU_ALLOWLIST_`: List of allowed SKU fields.  

- **Dependencies**:  
  - `Utilities.computeHmacSha256Signature`, `Utilities.computeDigest`, `Utilities.base64EncodeWebSafe`, `Utilities.DigestAlgorithm.SHA_256`.  
  - Assumes `order`, `nowMs`, `config` are passed to `isLinkAccessible_` (incomplete).  

- **Security notes**:  
  - All string comparisons use constant-time to prevent timing attacks.  
  - HMAC-SHA-256 used for tokens and pickup codes; SHA-256 for checkout fingerprint.  
  - Mobile number and email validation with strict regex.  
  - Input sanitization and validation at all stages.

### Part 2
- Purpose: Validates order eligibility for public exposure based on closure and anonymization timelines.  
- Main functions:  
  - `isOrderEligibleForPublicExposure()` – determines if an order can be publicly displayed.  
  - `pickAllowlistedSku_()` – extracts only allowlisted fields from a SKU response for public display.  
- Key constants:  
  - `config.link_post_closure_days` (default 30)  
  - `config.anonymise_after_days` (default 90)  
  - `PUBLIC_SKU_ALLOWLIST_` – array of allowed SKU fields  
- Dependencies:  
  - `config` object (from external config)  
  - `Date.parse()` for parsing timestamps  
- DOM/Storage: None  
- External files: Assumes `config` is defined elsewhere; `PUBLIC_SKU_ALLOWLIST_` is defined in another file.

---

## `apps-script\Sheets.js`

### Part 1
- **Purpose**: Manages spreadsheet data layer, including schema definitions, execution context, formula escaping, and cached tab handles.  

- **Main functions**:  
  - `escapeFormula_`: Escapes strings to prevent formula injection.  
  - `createExecContext_`: Initializes execution context with cached spreadsheet/tab handles and headers.  
  - `maybeCrash_`: Test-only crash injection hook.  

- **Key constants**:  
  - `SCHEMA_VERSION_`, `APP_SCHEMA_VERSION_`, `SUPPORTED_SCHEMA_RANGE_`: Schema versioning and range.  
  - `TAB_SCHEMAS_`: Field definitions per tab (e.g., Orders, Operations, etc.).  
  - `DEFAULT_CONFIG_`: Default configuration values for shop and workflow rules.  

- **Dependencies**:  
  - Relies on `PropertiesService.getScriptProperties()` for persistent state.  
  - Uses `SpreadsheetApp` to open spreadsheets.  
  - Assumes `handoff-v4.md` for schema and behavior definitions.

### Part 2
- Purpose: Manage Google Sheets data access with locking, caching, and schema validation, ensuring consistent and safe execution.  
- Main functions:  
  - `withScriptLock_`: Executes a function under a 30s script lock with retry; returns error if busy.  
  - `parseFlags_`: Parses order flags (array or comma-separated) into deduplicated strings.  
  - `serializeFlags_`: Serializes flags array into JSON string.  
  - `getTabHandle_`: Validates and caches sheet headers and column maps per tab.  
  - `formatSheetDate_`: Formats date values as YYYY-MM-DD in Asia/Kuala_Lumpur timezone.  
  - `formatSheetTime_`: Formats time values as HH:mm in Asia/Kuala_Lumpur timezone.  
  - `readTable_`: Reads data rows from a sheet as objects with `_rowIndex`.  
- Key DOM/Storage keys: None (uses no DOM or localStorage).  
- Config constants: `TAB_SCHEMAS_` (sheet schema definitions).  
- Dependencies:  
  - `LockService.getScriptLock()`  
  - `SpreadsheetApp.getSheetByName()`  
  - `Utilities.formatDate()` and `Intl.DateTimeFormat()`  
  - `TAB_SCHEMAS_` (external schema config)  
  - `createExecContext_` (assumed in `withScriptLock_`)

### Part 3
- **Purpose**: Validates sheet schema version compatibility and manages configuration data persistence in Google Sheets.  

- **Main functions / endpoints**:  
  - `readConfig_`: Reads config from the "Config" tab, merging with defaults.  
  - `setConfigValue_`: Updates or appends a config key/value in the "Config" tab.  
  - `checkSchemaCompatibility_`: Validates schema_version against supported range; logs errors if invalid.  

- **Key DOM IDs / keys**:  
  - `Config` tab (for config storage)  
  - `schema_version` (config key)  
  - `SUPPORTED_SCHEMA_RANGE_` (config constant)  

- **Dependencies**:  
  - `DEFAULT_CONFIG_` (default config values)  
  - `SUPPORTED_SCHEMA_RANGE_` (schema version bounds)  
  - `APP_SCHEMA_VERSION_` (app schema version)  
  - `readTable_`, `getTabHandle_`, `invalidateRowCache_`, `withScriptLock_`, `upsertHealth_`, `clearHealth_` (from other files)  

- **Note**: All operations are scoped to a context (`ctx`) and use row-level caching and locking for thread safety.

### Part 4
- Purpose: Utility functions for auditing transitions and managing health alerts in a Google Sheets-based system.  
- Main functions:  
  - `writeTransition_`: Logs status changes with immutable audit entries.  
  - `upsertHealth_`: Adds or updates an alert in Health table by key.  
  - `clearHealth_`: Resolves an alert by key.  
  - `getIntegrityFrozenSkus_`: Returns SKUs under active integrity freeze.  
- Key identifiers:  
  - `alert_key` (used for alert lookup in Health table).  
  - `log_id`, `op_id`, `order_id`, `from_status`, `to_status` (audit fields).  
- Dependencies:  
  - `readTable_`, `appendRows_`, `updateRowFields_`, `ctx.nowIso` (assumed from context).  
  - `Utilities.getUuid()` for generating unique IDs.

---

## `apps-script\Triggers.js`

### Part 1
- **Purpose**: Defines installable, idempotent triggers for background workers and scheduled tasks (e.g., recovery, expiry persistence, backups, cleanup, digests) with error isolation and health logging.  

- **Main functions / endpoints**:  
  - `triggerSweepAndReconcile()` – 5-minute worker for system recovery, email, photo sync, and health checks.  
  - `triggerPersistExpired()` – 15-minute worker for expiring orders and closure evaluation.  
  - `triggerDailyBackup()` – Daily 03:00 MYT backup of Sheets with 28-copy limit.  
  - `triggerRetentionCleanup()` – Daily 04:00 MYT retention & anonymisation of 90-day post-closure data.  
  - `triggerDailyDigest()` – Daily 08:00 MYT email digest for committee.  

- **Key constants / config keys**:  
  - `ctx.nowIso` – ISO timestamp used for logging last run times.  
  - `last_recovery_run_at`, `last_expiry_run_at`, `last_email_reconciler_run_at`, `last_worker_run_at`, `last_sweep_run_at`, `last_backup_run_at` – stored in localStorage under ScriptLock.  

- **Dependencies**:  
  - Relies on functions like `runRecovery_`, `sweepCommands_`, `reconcileOrphanReceipts_`, `syncPhotos_`, `reconcileEmails_`, `processEmailQueue_`, `verifyDestinationsIntegrity_`, `checkSystemTabIntegrity_`, `evaluateOperationalHealth_`, `runDailyBackup_`, `runRetentionCleanup_`, `sendDailyDigest_`.  
  - Uses `withScriptLock_`, `setConfigValue_`, `upsertHealth_`, `clearHealth_`, `createExecContext_`, `checkSchemaCompatibility_`.

### Part 2
- Purpose: Installs and manages time-based and onEdit triggers for email processing, spreadsheet edits, and background tasks in a Google Apps Script environment.  

- Main functions / endpoints:  
  - `triggerProcessEmailQueue()` – Processes email queue with permission checks.  
  - `triggerOnEdit(e)` – Handles spreadsheet edit events for staff commands.  
  - `createDailyMytTrigger_(handlerName, hour)` – Sets up daily triggers in Asia/Kuala_Lumpur timezone.  
  - `installTriggers_()` – Idempotently installs all required triggers; deletes old ones and adds new ones.  
  - `setupAllTriggers()` – Public entrypoint to install all triggers via Apps Script editor.  

- Key DOM IDs / config constants:  
  - No DOM IDs; uses `MANAGED_TRIGGER_HANDLERS_` array (defined elsewhere) to identify managed handlers.  
  - Timezone: "Asia/Kuala_Lumpur" (MYT).  

- Dependencies:  
  - `createExecContext_()` – Creates execution context (likely for user/permission checks).  
  - `checkSchemaCompatibility_()` – Validates schema compatibility (likely for data structure).  
  - `handleStaffEdit_()` – Handles staff edit actions (from spreadsheet edits).  
  - `processEmailQueue_()` – Processes email queue (likely calls email service).  
  - `MANAGED_TRIGGER_HANDLERS_` – Array of trigger handler names (defined in another file).

---

## `scripts\k6-catalogue-load.js`

- **Purpose**: Runs a k6 load test to simulate read-only catalogue requests to a test deployment of a music club store's Apps Script backend, with strict production environment blocking.  

- **Main functions**:  
  - `validateTestTargetUrl()` – Validates and sanitizes the target URL, rejecting production environments.  
  - `export default function ()` – Main VU execution: performs a GET request to `/exec?op=catalogue`, validates response, and logs metrics.  

- **Key constants**:  
  - `PROD_STOREFRONT_HOST` – Production host (hard refusal).  
  - `PROD_DEPLOYMENT_ID` – Production Apps Script ID (hard refusal).  
  - `EXEC_URL_RE` – Regex to validate target URL format.  
  - `CATALOGUE_URL` – Final URL after validation.  

- **Dependencies**:  
  - `k6/http`, `k6/check`, `k6/metrics` – For HTTP calls, validation, and performance metrics.  
  - Environment variables: `TARGET_URL`, `VUS`, `DURATION`.  

- **Safety & Restrictions**:  
  - Only performs GET requests (`?op=catalogue`).  
  - Explicitly blocks production URLs (host or deployment ID).  
  - Enforces valid Google Apps Script `/exec` URL format.

---
