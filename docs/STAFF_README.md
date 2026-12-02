# CSV Music Club Store — Staff Handbook (Non-Technical)

Welcome to the **CSV Music Club Store** operations guide. This handbook is written for the **President**, **Treasurer**, **Backup Treasurer**, and **Pickup Duty** team. You do not need any coding knowledge to run the store.

---

## 1. Golden Account Rules (Read First)
1. **Always sign in with your own Editor Google account** (e.g., your personal committee Google account added as an Editor).
2. **NEVER work in the Sheet as the Club Owner account.**
   - The Club Owner account is only for emergency recovery and owning the Drive folders/triggers.
   - Google Sheets cannot block the Owner from editing protected system columns. If you work as the Owner, protections are **advisory only** (`T40`), and accidental edits can corrupt ledgers.
3. **Self-reported names:** When you enter your name in the **CSV Store Admin** sidebar or in a command tab (`self_reported_by`), it is recorded in the audit log as self-reported (not authenticated). Always enter your real committee name.

---

## 2. Opening Your Workspace (`Dashboard` & `CSV Store Admin`)
When you open the Google Sheet:
- **Tab 1 is `Dashboard`** (green tab, read-only). It shows:
  - Whether the shop is `OPEN`, `PAUSED` (with reasons), or `CLOSED`.
  - Counts of **Awaiting Verification** (highlighting orders unreviewed for **>2 days**), **Ready for Pickup**, **Needs Attention / Flags**, **Refund Owed**, and **Low Stock SKUs (`<= 5`)**.
  - A live summary table of open orders.
- **Tab colors:**
  - **Green (`Dashboard`, `Health`):** Read-only status and alerts.
  - **Blue (`Merch`, `Announcements`, `Slots`, `Photos`, `Collections`, `Text`, `SizeGuides`):** Shop content you can edit as drafts.
  - **Amber (`PaymentEntries`, `Handover`, `AdjustmentRequests`, `Actions`):** Command-tab fallback for staff actions.
  - **Raw database tabs** (`Orders`, `OrderLines`, `StockLedger`, `BankTransactions`, `Allocations`, etc.) are hidden by default. **Do not unhide or edit them directly.**
- **Open the Sidebar:** Click **CSV Store Admin → Open Control Panel** in the top menu bar.
  - *Note:* **Refresh Dashboard** and **Organize Tabs** in the menu are owner-only; `Dashboard` auto-refreshes every 5 minutes via the club owner account.
- **How Sidebar Actions Work (Queued Command Protocol):** When you work as an Editor (President/Treasurer/Pickup Duty) and click any action button in the sidebar, your request is safely queued into the corresponding Amber command tab (`SUBMIT`), shows an amber **`Queued for owner worker...`** banner, and automatically polls until the club owner's background worker applies it (immediately on edit or within 5 minutes) and displays **`APPLIED`** or **`REJECTED`**.

---

## 3. Daily Treasurer Checklist
Perform this check **every day** while orders are open (missing >3 days triggers an automatic shop pause):

1. Open your **bank statement** (DuitNow / bank app transaction history).
   - **Rule:** Always verify against the **real bank statement**, never against a buyer's uploaded screenshot alone.
2. Open **CSV Store Admin → Open Control Panel** and select the **Awaiting Verification** tab.
   - Orders waiting **>2 days** are highlighted with a red border.
   - Click an order to see items, total RM, amount due, and a direct link to the buyer's private Drive receipt (if uploaded).
3. Match the bank statement entry (`Order ID` in payment reference + exact RM amount + receiving account `dest_id`):
   - Enter your **Staff Name** at the top of the sidebar.
   - Enter the **Bank Reference**, **Amount RM**, and **Reason/Note**, then click **Record Payment**.
   - Wait for the **`Queued for owner worker...`** banner to resolve to green **`APPLIED`** (within seconds on edit, or up to 5 minutes).
   - If `amount_due === 0` and there are no blocking flags, click **Confirm Payment** to mark the order `paid` (this queues the buyer's confirmation email).
4. **Check `Health` tab** (or the daily digest email) once per day for any open alerts.

### Command-Tab Fallback (If Sidebar Is Unavailable)
If you prefer using the Amber spreadsheet tabs (`PaymentEntries`, `Handover`, `AdjustmentRequests`, `Actions`):
1. Fill in the input columns on a blank row (rows start as **draft** — typing never triggers anything).
2. Set the `submit` cell to **`SUBMIT`**.
3. Wait for the `result` column to show **`APPLIED`** or **`REJECTED: ...`**.
4. **NEVER edit a row after it has been processed.** If you made a mistake, create a new row (e.g., `void_entry` + new `PaymentEntries` row).

---

## 4. Handling Payment & Order Exceptions
| Situation | What to do |
|---|---|
| **Underpayment** (buyer paid less than total) | Record the actual amount received via **Record Payment**. Do **NOT** confirm payment. Contact the buyer to pay the remaining `amount_due` or cancel & refund. |
| **Overpayment** (buyer paid more than total) | Record the full amount received, **Confirm Payment** (order becomes `paid` / `refund_owed` is flagged), send the excess back via bank transfer, and click **Record Refund** for the excess amount. The order stays `paid` and allocated for pickup. |
| **Duplicate bank reference** | If the system flags `duplicate_bank_reference`, check your bank statement to verify whether it is a genuine second transfer or an accidental re-entry. If genuine, clear the flag using `Actions` (`action = override_flag`, `target_value = duplicate_bank_reference`, `reason = <explanation>`). **Note:** Overrides never bypass `Σ allocations <= bank transaction amount`. |
| **Bad / unreadable receipt** | Click **Reject Receipt** with a clear reason. The order returns to `awaiting_payment` with a fresh 24-hour (`reject_hold_hours`) hold. |
| **Waiting for bank clearing / buyer reply** | Click **Mark Reviewed** with a short note so the 3-day `staff_backlog` timer resets while you follow up. |
| **Late receipt or late bank transfer** (order already `expired` or `cancelled`) | Always record any real bank transfer via **Record Payment**. If stock is still free and the committee agrees, use `Actions` → `reinstate` (or `Confirm Payment` on an expired order). Otherwise, refund the buyer and click **Record Refund**. |
| **Buyer requested cancellation** (`cancel_requested` flag) | Verify whether money arrived. If cancelling, click **Cancel Order** with a reason; if money was retained, refund manually and click **Record Refund**. |

---

## 5. Booth Handover (Pickup Duty)
1. Ask the buyer (or their proxy) for their **Order ID** and **6-digit Pickup Code** (shown on their order link page).
2. In the **CSV Store Admin** sidebar, open **Ready for Pickup** (or search by Order ID / name / phone).
3. Enter the **6-digit Pickup Code** and click **Mark Collected**.
4. **CRITICAL RULE:** **NEVER hand over merchandise until the result banner resolves from `Queued` to `APPLIED`.**
5. **If the Sheet/internet is down at the booth:**
   - Check the buyer's order page on their phone (`Ready for Pickup` + matching pickup code).
   - Record the handover on the **paper fallback log** (Order ID, 6-digit pickup code, buyer name, time, your initials).
   - Enter all paper handovers into the `Handover` tab (`SUBMIT`) as soon as connectivity returns.

---

## 6. Editing Shop Content, Prices, and Pickup Slots
Edit the **Blue** tabs (`Merch`, `Collections`, `Announcements`, `Slots`, `Text`, `SizeGuides`):
- **Never delete a `Merch` SKU row.** To hide or stop selling an item, set `active = FALSE`.
- **Never make 理事服 (`is_public = FALSE`) public.**
- **Slots:** Changing `capacity_orders` or `booking_cutoff` does **not** disturb existing bookings. Changing `date`, `start`, `end`, or `location`, or setting `status = cancelled`, automatically flags affected orders as `needs_new_slot` and emails those buyers to reschedule.
- **Publish your edits:** Click **Publish Shop Changes** in the sidebar (or `Actions` → `action = publish`, `submit = SUBMIT`).
  - If any row has an error (e.g., blank price, missing bilingual name), the **previous live shop stays active** and the `Health` tab lists the exact tab and row number to fix.

---

## 7. Staging & Approving Photos
1. Upload the photo file into the private **Photos Staging** Google Drive folder.
2. Add a row in the **`Photos`** tab: `file_id`, `target` (`sku:<sku_id>`, `collection:<collection_id>`, or `announcement:<id>`), `sort`, `alt_zh`, `alt_en`, `model_permission`, `approved`.
3. **Model permission rule:** If a person is recognizable in the photo, `model_permission` must be `TRUE` before `approved = TRUE` will publish. Replacing a photo (`replaces: <old_file_id>`) copies alt text only — **never** `model_permission`.
4. **Un-approving:** Setting `approved = FALSE` on a published photo removes it from the live website on the next sync.

---

## 8. `Health`, Pause/Resume, Links, and Receiving Account Changes
- **Pause / Resume:**
  - Click **Pause Shop** / **Resume Shop** in the sidebar for `manual_pause`.
  - **`staff_backlog` pause:** Triggers automatically if any `payment_submitted` order goes >3 days unreviewed; clears automatically once reviewed.
  - **`integrity` freeze:** Triggered by an incomplete/corrupt stock or money operation. **Manual resume CANNOT clear an `integrity` freeze** — escalate to the Tech Steward.
- **Resend vs. Rotate Order Link:**
  - Buyers who lose their link should use **"Find My Order"** on the store website (resends the **same** link, up to 3 times/day).
  - Use **Reissue Link** (with a reason) **only** when a buyer's link was exposed or compromised — this **revokes** the old link and generates a new one. (Post-closure links can be extended at most 7 days, and never past 90-day anonymisation.)
- **Changing the Receiving Bank Account / DuitNow QR:**
  - **NEVER edit or overwrite an existing `PaymentDestinations` row or QR file** (doing so triggers a critical `content_hash` violation in `Health`).
  - Instead: upload the new QR image to Drive, add a **new row** with a new `dest_id` (e.g., `D2`) and `status = current`, and change the old row's `status` to `legacy` (or run `withdraw_destination` + `reissue_instructions` in `Actions`). Continue reconciling late transfers against the old destination.

---

## 9. When Something Goes Wrong (Escalation)
| Symptom | Immediate Action |
|---|---|
| Daily digest email did not arrive by 09:00 MYT | Open the Sheet, check **`Health`** tab manually, and notify the Tech Steward (`worker_stale` may be active). |
| Sidebar shows `REJECTED (BUSY)` | Wait 10 seconds and click the button once more. |
| `Health` shows `integrity`, `schema_incompatible`, `github_token_expiry`, or `backup_error` | **Do not edit system tabs.** Screenshot the `Health` row and contact the **Tech Steward** immediately. |
