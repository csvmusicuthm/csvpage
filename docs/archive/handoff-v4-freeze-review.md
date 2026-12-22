# Handoff v4 — Independent Freeze Review

**Reviewed:** 27 October 2026  
**Source:** [handoff-v4.md](<D:/Projects/CSV Page/.codex-remote-attachments/01a17b77-836c-74a2-9437-b88eff8797b5/748a3316-9330-45f7-8954-56018c8ffc49/1-handoff-v4.md>)  
**Previous review:** [handoff-v3-review.md](<D:/Projects/CSV Page/handoff-v3-review.md>)

## Recommendation

**Freeze the product scope now. Proceed with controlled Phase 0. Make the four corrections below in a short binding addendum before treating the implementation rules as final.**

V4 does not need another broad redesign or another expanding feature list. It substantially resolves the earlier blockers: multi-SKU collection has an operation commit, effective expiry is centralized, the order header carries its request ID, credentials can be regenerated, staff commands have a submit boundary, and money has explicit balances and allocations.

However, an unconditional sign-off would overlook four remaining consistency problems affecting money, access recovery, and retained data. These are corrections to existing promises, not requests for additional product features.

This is a document review, not implementation validation. The source document's declaration that Phase 0 is approved is not treated as an instruction to build. The referenced `frontend-handoff.md` was not supplied or found in the workspace, so its consistency with v4 has not been reviewed.

## Four Corrections Before Implementation Freeze

### F1 — Extend the commit/recovery rule to money and the reservation it creates

**References:** 5.1, 5.2, 5.4, 5.11; BankTransactions/Allocations; T52.

The stock operation protocol is now concrete. The equivalent protocol for financial records and their order-state consequences is not.

The dangerous sequence is still possible unless explicitly prevented:

1. An allocation records a partial or full payment against a pending order.
2. Execution stops before changing the order to `payment_submitted`.
3. Its deadline passes.
4. Availability treats it as expired and releases its stock, even though the spec promises that recorded money creates a hold.

Operations includes a `record_payment` type, but BankTransactions and Allocations have no specified operation linkage or rule making their prepared records ineffective. A multi-order allocation also needs a defined commit boundary. The existing one-cell commit pattern can be reused; there is no need for another architecture.

**Required rule:** Financial operations must have an explicit authoritative commit and deterministic recovery of all associated hold/state consequences before affected stock can be sold. Define how prepared bank/allocation records are linked, ignored, completed, or voided. Corrections must use the same rules. While an operation is unresolved, conflicting actions on the affected orders must not race ahead of its recovery.

Also preserve the distinction between incoming bank payments and outgoing bank refunds. The current allocation type alone does not establish the bank transaction's direction; one incoming deposit must never be usable as evidence that a refund was sent.

**Acceptance evidence:** Crash after each bank/allocation/state write, cross the order deadline, and retry. Include one transaction allocated to two orders and a correction. No money is double counted, and no promised hold disappears.

### F2 — Make revocation and access expiry apply to the checkout recovery credential too

**References:** 5.5, 5.6, 5.9, 5.13; T37, T43, T65.

The original `request_id` is a second credential: replaying it with the matching request fingerprint returns the order and its current token. It has no stated lifetime or revocation rule.

Consequently, if the checkout credential and matching request data leak, rotating the order link alone does not remove that access: replay can obtain the newly generated token. The retry path can also return order details after the normal link-access deadline unless it observes the same restrictions.

Restore adds another concrete problem. Suppose a backup stores `token_version=1`. Afterward, version 2 is issued, leaked, and revoked by issuing version 3. Restoring the backup and incrementing once recreates version 2 under the same secret. That reactivates a previously revoked credential.

**Required rule:** Keep idempotency identity separate from authorization to receive sensitive order details or a fresh credential. Revocation, closure-based access expiry, and anonymisation must govern the retry path as well as the resume page. A restricted retry must still recognize the existing order rather than create a duplicate, but route access recovery through the permitted verified channel.

Restore must establish a fresh credential generation that cannot recreate any pre-restore revoked token. Use a real new key or a generation/epoch outside the restored Sheet that actually participates in derivation and verification. Merely mentioning an epoch or incrementing restored per-order counters is insufficient. Include recovery credentials in that reset.

**Acceptance evidence:** Replay an old checkout request after revocation and access expiry. Restore across several token rotations and prove that none of the superseded credentials work.

### F3 — Separate buyer late-evidence limits from staff recording of real money

**References:** 5.2, 5.4, 5.7, 5.9, 5.14, section 7.

V4 still gives contradictory instructions:

- Section 5.4 and the action table permit payment recording in any order state.
- Section 5.7 says late evidence against an old destination is always recordable.
- Section 5.14 prohibits new payments on closed orders except refund records.

There is a related closure ambiguity: cancelled orders without money or unresolved flags can appear eligible for immediate closure, while 5.2 promises a 14-day late-evidence window after cancellation. If immediate closure makes them read-only, the promised upload window disappears.

**Required rule:** A buyer's upload/access window must not prevent staff from recording an actual bank event. State explicitly how staff reopen reconciliation or record an unmatched/suspense transaction if the original order's personal information has already been anonymised. Do not recreate erased personal details merely to reconcile money.

Apply the stated late-evidence window consistently to both expired and cancelled orders before closure, or explicitly choose a different cancellation rule and update every table. Record the relevant transition timestamps so the window is measurable.

**Acceptance evidence:** Record a payment after cancellation, after closure, and after anonymisation. Test a receipt arriving within the promised cancellation evidence window. Financial truth remains recordable without bypassing buyer privacy/access limits.

### F4 — Replace copy-count retention with an age limit, and qualify the recovery window

**References:** 5.9, 5.13, Q9, Decision Register.

The stated approximately 120-day maximum assumes 90 days in live data plus about 28 days of backups. But 5.13 keeps the last 28 backups and switches to weekly backups when closed. Twenty-eight weekly copies can survive far longer than 28 days. If creation stops altogether, count-only pruning might not remove old copies at all.

The unconditional acceptable data-loss window of 24 hours also conflicts with weekly backups while the shop is closed. Closed checkout does not mean inactive data: existing customers can still pay, upload, collect, and receive refunds.

**Required rule:** Prune backup data by age, not only by number of copies, and run pruning independently of whether new backups are created. Keep the promised roughly 28-day backup-age cap if the notice is to retain the approximately 120-day statement.

Back up daily while any live obligations or changing records remain, or explicitly disclose the longer recovery window during weekly operation. For receipt/asset copies, apply the same promised retention logic to every retained copy, not just the live file.

**Acceptance evidence:** Close the shop for several weeks while completing an outstanding order. Verify backup freshness and age-based deletion, including periods with no new snapshots.

## Details to Settle During Implementation, Not Another Broad Planning Round

These do not justify reopening the product scope, but the implementor should make the contract explicit in the affected gate:

- **Production test authorization:** the committee-only test-SKU link needs authenticated or explicitly authorized access. A client-supplied `is_test` flag must not bypass normal sellability. Preserve real RM1 flows in accounting even if test orders are excluded from sales-performance reports.
- **Snapshot boundaries:** identify which controls remain live. Shop closure, pause conditions, slot capacity, and destination withdrawal should not silently wait for a content publish cycle if their rules require immediate enforcement.
- **Upload caps:** 5.6 both specifies an upload/replacement cap and says existing-order uploads are never refused for cap reasons. Clarify that bypass applies to contact/open-order caps if that is the intent; preserve size/type limits and a manual evidence route.
- **Collection recovery:** validate expected movement identities and quantities, not just the number of prepared lines. Reject or quarantine conflicting commands while recovery owns the operation. A count of three rows does not prove that three distinct intended SKUs were written.
- **Key derivation:** use unambiguous, domain-separated inputs for order tokens and pickup codes. Include any epoch relied upon for key rotation in the actual protocol.
- **Unreviewed-order clock:** define the baseline when `last_reviewed_at` is blank, normally the submission/hold start time. A null timestamp must not accidentally disable backlog detection.
- **Frontend companion:** verify it against the frozen API contract before Phase 3; its absence does not block the unstyled Phase 0 proof.
- **Decision Register:** four refinements are still labelled awaiting presidential confirmation. Keep that status honest until resolved; they do not all need to delay the transport proof.

These are implementation clarifications or already-identified club decisions. They should be recorded locally, tested once, and closed, rather than turned into another large requirements expansion.

## Freeze Boundary

| Area | Recommendation |
|---|---|
| Product scope, platform direction, staff operating model | Freeze now. |
| Controlled Phase 0 | Proceed; existing proof gates are appropriate. |
| Core money/recovery and credential rules | Freeze after F1–F3 are incorporated. |
| Retention/backup promise | Correct F4 before approving the policy text and recovery contract. |
| API contract | Freeze after Phase 1 evidence, as the plan already requires. |
| Frontend design | Follow the companion contract and delivered design; not reviewed here. |
| Live sales | Remain gated by implementation tests, club decisions, and the launch checklist. |

**A short v4 addendum is sufficient. The next substantial work should be implementation and evidence, not another general redesign.**
