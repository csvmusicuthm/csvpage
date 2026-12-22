# CSV Music Club Store — Term Handover Checklist

Complete this checklist at every committee term transition before opening the store for a new term (`docs/specs/handoff-v4.md` §§11, 12).

---

## 1. Account Ownership & Access Control
- [ ] Confirm **club account** (not any individual's personal account) owns:
  - [ ] Google Sheet & Apps Script project
  - [ ] Private Google Drive folders (`Receipts`, `Photos Staging`, `Backups`)
  - [ ] GitHub repository (`FubDuck88/csvtestpage` or club-owned fork/repo)
  - [ ] Cloudflare Pages project
  - [ ] Club Gmail account
- [ ] Verify **2FA** is enabled on all club accounts and recovery codes are updated in the committee vault.
- [ ] Add incoming **President**, **Treasurer**, and **Backup Treasurer** as **Editors** on the Google Sheet (confirm they sign in as Editors, **never** as the Owner).
- [ ] Name the incoming **Tech Steward** and grant repository/Cloudflare/Apps Script access.
- [ ] Remove **all outgoing committee members** from Google Sheet, Drive folders, Apps Script, GitHub, and Cloudflare.

## 2. Secrets, Tokens & Triggers
- [ ] Verify `server_secret` is stored in Apps Script **Script Properties** (never in the Sheet or `web/`).
- [ ] If any outgoing member had access to Script Properties, rotate `server_secret` via `rotateServerSecret_` (`docs/TECH_STEWARD_GUIDE.md` §5).
- [ ] Check `GITHUB_TOKEN` (repo-scoped fine-grained PAT, `Contents: Read and write` only) and `Config.github_token_expires_at`. Renew if expiring within the term.
- [ ] Under the **club account**, run `installTriggers_()` in Apps Script and verify all 6 triggers (`triggerSweepAndReconcile`, `triggerPersistExpired`, `triggerDailyBackup`, `triggerRetentionCleanup`, `triggerDailyDigest`, `triggerOnEdit`) are active and owned by the club account.

## 3. Financial & Policy Setup
- [ ] Obtain **Advisor's written OK** if payments go to the Treasurer's account.
- [ ] Add a **new `PaymentDestinations` row** (`dest_id`, `recipient_name`, `qr_file_id`, `fallback_details`, `status = current`) for the incoming Treasurer's DuitNow QR; mark the previous term's row `legacy` or `withdrawn` (never overwrite an existing row).
- [ ] Test the new DuitNow QR in **at least two Malaysian banking apps** (confirming exact amount + `order_id` reference entry).
- [ ] Review `Text` tab (`policy` and `privacy_notice` in `ms`, `en`, `zh`) against `docs/NOTICE_TEMPLATES.md` and confirm `Config.policy_version` matches.

## 4. `Config`, Stock, Slots & Backups Check
- [ ] Review all `Config` values (`hold_hours`, `reject_hold_hours`, `late_evidence_days`, `max_pending_per_contact`, `max_submitted_per_contact`, `max_units_per_order`, `max_orders_per_hour`, `daily_email_quota`, `committee_email`, `backup_max_copies = 28`, `anonymise_after_days = 90`).
- [ ] Run **CSV Store Admin → Organize Tabs (Hide Raw Ledgers)** and confirm `Dashboard` is Tab 1 and protected read-only.
- [ ] Verify `BACKUP_FOLDER_ID` contains recent backups and pruning to 28 copies is working.
- [ ] Confirm `triggerDailyDigest` delivers the `"ALL CLEAR"` email to `committee_email`.
- [ ] Conduct physical stock-take, record opening stock operation, set `Slots`, and publish a clean snapshot (`Publish Shop Changes`) before setting `shop_open = TRUE`.
