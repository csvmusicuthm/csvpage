# CSV Music Club Store — Phase 5 Live Launch & Drills Checklist

Complete every item below in order. **The shop stays closed (`Config.shop_open = FALSE`) until every checkbox is signed off** (`handoff-v4.md` §§9, 11).

---

## 1. Infrastructure & Club Account Ownership
- [ ] **Club Google Account Owns:**
  - [ ] Production Google Sheet (`SPREADSHEET_ID`)
  - [ ] Private Google Drive folders (never link-shared): `Receipts` (`RECEIPT_FOLDER_ID`), `Photos Staging` (`PHOTO_STAGING_FOLDER_ID`), `Backups` (`BACKUP_FOLDER_ID`)
  - [ ] Google Apps Script Web App (`Execute as: Me (club account)`, `Who has access: Anyone`)
  - [ ] Club Gmail account (used by `MailApp`)
- [ ] **Club GitHub & Cloudflare Accounts Own:**
  - [ ] GitHub repository & Cloudflare Pages project (`npm run build` → `dist/`, `CSV_API_URL` set to production `/exec` URL)
- [ ] **2FA & Recovery:** 2FA enabled on club Google, GitHub, and Cloudflare accounts; offline recovery codes stored in the committee vault.
- [ ] **Editor Access:** President, Treasurer, and Backup Treasurer added as **Editors** on the Google Sheet (confirm they sign in as Editors, **never** as the Owner).
- [ ] **Production Secrets in Script Properties:**
  - [ ] Fresh high-entropy `server_secret` generated and saved in Apps Script **Script Properties** (never in the Sheet or `web/`).
  - [ ] Repo-scoped fine-grained GitHub PAT (`Contents: Read and write` on storefront repo only, 1-year expiry) saved as `GITHUB_TOKEN`, with expiry date recorded in `Config.github_token_expires_at`.
- [ ] **Initialize Triggers & Workbook Layout (under Club Owner Account):**
  - [ ] Run `installTriggers_()` once in Apps Script and verify all 6 triggers (`triggerSweepAndReconcile`, `triggerPersistExpired`, `triggerDailyBackup`, `triggerRetentionCleanup`, `triggerDailyDigest`, `triggerOnEdit`) are active.
  - [ ] Run `setupAdminWorkbookLayout_()` (or **CSV Store Admin → Organize Tabs**) so **`Dashboard`** is Tab 1, tabs are color-coded, and raw ledgers are hidden.

---

## 2. Pre-Launch Approvals & Store Data
- [ ] **Advisor Written OK:** Written approval obtained for receiving payments into the Treasurer's DuitNow account.
- [ ] **Trilingual Notices Loaded (`ms` / `en` / `zh`):**
  - [ ] Paste `policy` and `privacy_notice` from [NOTICE_TEMPLATES.md](file:///d:/Projects/CSV%20Page/docs/NOTICE_TEMPLATES.md) into the `Text` tab (including `~120-day` backup retention and accounting-ledger identification note).
  - [ ] Confirm `Config.policy_version` matches and committee/advisor approved the wording.
- [ ] **DuitNow QR Verified:** Real QR uploaded to private Drive, added as `status = current` in `PaymentDestinations` (`content_hash` populated), and **tested in at least 2 Malaysian banking apps** (confirming exact amount + `order_id` reference entry).
- [ ] **Physical Stock-Take Committed:** Real physical counts counted at the custodian and committed as an `opening` `Operations` + `StockLedger` entry (`Merch` prices numeric and positive; 理事服 `is_public = FALSE`).
- [ ] **Product Photos Published:** Real product/announcement photos uploaded to `Photos Staging`, `model_permission` verified, `approved = TRUE` in `Photos`, synced via `syncPhotos_`, and confirmed HTTP 200 on Cloudflare Pages.
- [ ] **Pickup Slots & Snapshot Published:** `Slots` configured (`Asia/Kuala_Lumpur` dates/times/cutoffs) and **Publish Shop Changes** clicked with zero `publish_draft_errors` in `Health`.

---

## 3. Human Operational Drills (`T44`, `T45`)
- [ ] **`T44` — Successor Drill (README Only, Non-Builder Teammate):**
  - [ ] Hand [STAFF_README.md](file:///d:/Projects/CSV%20Page/docs/STAFF_README.md) to a committee member who did **not** build the system (signed in as an Editor).
  - [ ] **Normal order:** Place a test order → record payment in sidebar (`Queued` → `APPLIED`) → confirm payment → collect using 6-digit pickup code (`APPLIED`).
  - [ ] **Operational exception:** Simulate 1 exception (e.g., reject an unreadable receipt, record an overpayment + partial refund, or cancel a paid order + record refund) using only the handbook.
  - [ ] Record any confusing wording in `STAFF_README.md` and clarify before launch.
- [ ] **`T45` — Staff Absence & Backup Treasurer Drill:**
  - [ ] Leave a submitted order unreviewed past 3 days (or test in staging) to confirm `staff_backlog` pause + `Health` alert trigger.
  - [ ] Have the **named Backup Treasurer** sign in with their own Editor account, review/verify the order via `CSV Store Admin`, and confirm the pause and `review_backlog` alert clear automatically.

---

## 4. Live RM 1.00 Production Smoke Test & Go-Live Switch
*Automated dry runs for `T43`, `T65`, and RM1 smoke test are in `tests/phase5/p5-drills.test.js`. Run the live RM 1.00 check against the production Sheet/Web App with a real RM 1.00 DuitNow transfer before opening:*

1. **Verify `SKU-TEST-RM1` (`is_public = FALSE`, `price_rm = 1`):** Confirm it does **not** appear on the public storefront (`GET ?op=catalogue`).
2. **Run Real RM 1.00 Collect + Refund Smoke Orders (`is_test = TRUE`):**
   - [ ] Send a real **RM 1.00** DuitNow transfer with the smoke Order ID as reference.
   - [ ] Verify receipt upload, `Order` link access on a signed-out phone, email delivery (`order_ack` + `payment_confirmed`), and `Dashboard` counts.
   - [ ] Complete 1 collection with the 6-digit pickup code (`APPLIED`) and 1 refund (`record_refund` RM 1.00, `amount_due = 0`, `refund_owed = 0`).
   - [ ] **Leave all RM 1.00 smoke records in the ledgers** as auditable history (never delete money/stock rows).
3. **Final Pre-Open Check:**
   - [ ] Confirm `Health` has **0** open alerts.
   - [ ] Confirm `triggerDailyDigest` delivered an **`ALL CLEAR`** email to `Config.committee_email`.
   - [ ] Confirm `runDailyBackup_` created a dated copy in `BACKUP_FOLDER_ID`.
4. **Go Live:**
   - [ ] Set `Config.shop_open = TRUE` and click **Publish Shop Changes**.
   - [ ] Verify the live Cloudflare Pages storefront shows `OPEN` on a signed-out phone.
