# CSV Music Club Store — Tech Steward Guide

This guide is for the club's **Tech Steward** (and successor maintainers). It covers deployment, rollback, triggers, secret rotation, GitHub token renewal, and disaster recovery per `docs/specs/handoff-v4.md` §§5.6, 5.9, 5.13, 12.

---

## 1. Club-Owned Infrastructure Map
All production resources must be owned by the **club Google / GitHub / Cloudflare accounts** (never a personal student account):
- **GitHub Repository:** Hosts `web/` (Cloudflare Pages static storefront), `scripts/build-photos.cjs`, `apps-script/`, `docs/`, and `tests/`.
- **Cloudflare Pages Project:** Builds with `npm run build` (`node scripts/build-photos.cjs`), output directory `dist/`, environment variable `CSV_API_URL` (`https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`).
- **Google Sheet (Database & Admin UI):** Referenced by `SPREADSHEET_ID` in Apps Script Properties.
- **Private Google Drive Folders** (never link-shared):
  - `RECEIPT_FOLDER_ID` — buyer payment receipts.
  - `PHOTO_STAGING_FOLDER_ID` — staff-staged product/announcement photos.
  - `BACKUP_FOLDER_ID` — automated dated Sheet backups (28-copy cap).
- **Google Apps Script Project:** Bound/standalone V8 project deployed as Web App (`Execute as: Me (club account)`, `Who has access: Anyone`).

---

## 2. Deployment Workflow (Preview Before Live)
1. Run the full integrated test suite and build locally:
   ```powershell
   npm.cmd test
   npm.cmd run build
   ```
2. Push to a non-main branch (or PR) first to generate a **Cloudflare Pages Preview Deployment**.
3. Verify the preview URL on a **signed-out mobile phone** (catalogue load, checkout, order link, receipt upload).
4. Merge/push to `main` to deploy production Cloudflare Pages.
5. For Apps Script changes:
   - Push `apps-script/` to Apps Script **HEAD** (via `clasp push` or Script Editor).
   - Create a new numbered version (`clasp version "<summary>"`).
   - Update the production Web App deployment to point to the new version, and verify `CSV_API_URL` if the `/exec` URL changed.

---

## 3. Rollback Procedures (§5.13)

### A. Cloudflare Pages Rollback (One-Click)
In the Cloudflare Dashboard → **Pages → Deployments**, find the last known-good production deployment and click **Rollback to this deployment**.

### B. Apps Script Rollback (Schema-Checked, 6 Steps)
Every Apps Script release declares `APP_SCHEMA_VERSION_` and `SUPPORTED_SCHEMA_RANGE_` in `apps-script/Sheets.js`.
- **Rule:** Roll back **only** to a commit whose `SUPPORTED_SCHEMA_RANGE_` includes the Sheet's current `Config.schema_version`. (`checkSchemaCompatibility_` halts scheduled triggers and raises `schema_incompatible` in `Health` if mismatched.)
- **Important:** **Installable triggers execute `HEAD`**, not the pinned Web App deployment version!

**Exact Rollback Steps:**
1. `git checkout <previous-good-commit>` (confirm `SUPPORTED_SCHEMA_RANGE_` matches `Config.schema_version`).
2. Push that code to the Apps Script project **`HEAD`** (`clasp push`).
3. Create a new Apps Script version (`clasp version "Rollback to <commit>"`).
4. Point the production Web App deployment at that new version.
5. **Archive** any older Web App deployments so no obsolete write path remains live.
6. Verify triggers (`installTriggers_()` if needed) and run smoke checks (`?op=catalogue`, `triggerSweepAndReconcile`).

---

## 4. Installable Triggers & Worker Heartbeats
All background jobs run via installable triggers owned by the **club account** (`apps-script/Triggers.js`):
- `triggerSweepAndReconcile` — every 5 minutes (`runRecovery_`, `sweepCommands_`, `reconcileOrphanReceipts_`, `reconcileEmails_`, `processEmailQueue_`, `verifyDestinationsIntegrity_`, `checkSystemTabIntegrity_`, `evaluateOperationalHealth_`, `refreshDashboard_`).
- `triggerPersistExpired` — every 15 minutes (`persistExpiredOrders_`, `evaluateOrderClosures_`).
- `triggerDailyBackup` — daily at 03:00 MYT (`runDailyBackup_`).
- `triggerRetentionCleanup` — daily at 04:00 MYT (`runRetentionCleanup_`).
- `triggerDailyDigest` — daily at 08:00 MYT (`sendDailyDigest_`).
- `triggerOnEdit` — spreadsheet `onEdit` (`handleStaffEdit_`).

To install or repair all triggers idempotently under the club account, run **`installTriggers_()`** once in the Apps Script editor.

**Diagnosing Stale Workers / Missing Digest (`T41`):**
- If the daily digest email is missing or `Health` shows `worker_stale`, check Apps Script **Executions** under the club account for expired authorization, quota errors, or `schema_incompatible`.
- Note: `order.create` evaluates `staff_backlog`, `worker_stale`, and `integrity` live on every checkout request even if all triggers have stopped.

---

## 5. `server_secret` Rotation (§5.6)
If `server_secret` in Script Properties is ever suspected of leaking (which would allow forging order links or pickup codes):
1. Generate a new high-entropy random secret (at least 32 bytes hex/base64).
2. Run `rotateServerSecret_(createExecContext_(), { new_secret: '<NEW_SECRET>', actor: '<your_name>', reason: '<reason>' })` from the Apps Script editor (or via an internal admin script).
3. This updates `server_secret`, increments `Config.secret_epoch`, logs the rotation in `TransitionLog`, and queues `link_resend` emails for all active non-closed orders.
4. Run `processEmailQueue_(createExecContext_())` (or wait for the 5-minute sweep) to send updated links.

---

## 6. Annual GitHub Publishing Token Renewal (§5.9)
The photo publisher (`apps-script/Publishing.js`) uses a **repo-scoped fine-grained GitHub PAT** (`Contents: Read and write` on the storefront repo only, maximum 1-year expiry).
- `Health` warns **30 days before** `Config.github_token_expires_at` (or `GITHUB_TOKEN_EXPIRES_AT` in Script Properties).
- To renew:
  1. Generate a new fine-grained PAT in the club GitHub account scoped solely to the storefront repo (`Contents: Read and write`, 1-year expiry).
  2. Update `GITHUB_TOKEN` in Apps Script **Project Settings → Script Properties**.
  3. Update `github_token_expires_at` (ISO date, e.g. `2027-11-01T00:00:00Z`) in the `Config` tab.
  4. Clear any `github_token_expiry` alert by running `evaluateOperationalHealth_(createExecContext_())`.

---

## 7. Backup & Restore Reconstruction Procedure (§5.13)
- **Backup cadence:** `runDailyBackup_` creates a dated Sheet copy in `BACKUP_FOLDER_ID` **daily** while `shop_open = TRUE` and **weekly** when `shop_open = FALSE`, pruning copies beyond **28** (`~90 + 28 ≈ 120 days` true maximum PII retention).
- **Acceptable data-loss window (RPO):** Up to 24 hours.

**Full Restore Procedure:**
1. **Pause the shop:** Ensure `shop_open = FALSE` / `manual_pause = TRUE` (and treat as `integrity` review) before restoring.
2. **Restore the backup Sheet:** Open the latest clean dated copy in `BACKUP_FOLDER_ID`, make it the active Sheet, and update `SPREADSHEET_ID` in Script Properties (and re-run `installTriggers_()` if container-bound).
3. **Reconstruct post-backup events (do NOT auto-send any emails yet):**
   - **Gmail Sent folder:** Check acknowledgement/confirmation emails sent after `last_backup_at` to identify orders created or confirmed since the backup.
   - **Receipts Drive folder (`RECEIPT_FOLDER_ID`):** Filenames contain `<order_id>_<upload_id>` and creation timestamps; match late receipts to orders.
   - **Bank statement:** Re-record any payments or refunds made after the backup via `PaymentEntries` / sidebar.
   - **Paper handover notes:** Re-enter any booth collections via `Handover`.
4. **Rebuild `EmailLog`:** Mark any email whose post-backup send state cannot be confirmed from Gmail Sent as `status = uncertain` for manual committee decision — never blindly resend.
5. **Reissue links:** Because token rotations/revocations since the backup are lost, run `reissueLink_` (or `rotateServerSecret_`) for all open orders so revoked links stay dead and buyers receive valid links.
6. **Verify stock & reopen:** Run `runRecovery_`, verify `Merch` availability against physical stock, then resume/open the shop.

---

## 8. 2FA, Recovery & Member Offboarding
- Enable **2FA** on the club Google, GitHub, and Cloudflare accounts; store backup recovery codes in the club's sealed committee vault.
- When a committee member leaves:
  1. Remove their Google account from the Sheet, Drive folders, Apps Script project, GitHub org/repo, and Cloudflare team.
  2. If they had access to Script Properties or `GITHUB_TOKEN`, rotate `server_secret` (`rotateServerSecret_`) and renew `GITHUB_TOKEN`.
