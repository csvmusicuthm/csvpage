# Independent Review: Club Merch Online Shop — Handoff v3

**Reviewed:** 27 October 2026  
**Source:** [handoff-v3.md](<D:/Projects/CSV Page/.codex-remote-attachments/01a17b77-836c-74a2-9437-b88eff8797b5/487f25a8-af0d-4625-af9b-195d9395d4d5/1-handoff-v3.md>)  
**Previous review:** [handoff-v2-review.md](<D:/Projects/CSV Page/handoff-v2-review.md>)  
**Scope:** Independent specification review. No implementation, deployment, banking workflow, or real-phone behavior has been tested in this review.

## Verdict

V3 makes substantial progress. It resolves many of the policy questions raised in the earlier reviews and takes recovery, staff access, and operational ownership seriously.

**Approve a controlled Phase 0. Resolve findings 1–6 before treating the core transaction design as frozen. Do not yet approve live sales.** The most serious remaining issues are interactions between otherwise reasonable rules: multi-item collection, derived expiry, checkout recovery, token delivery, and financial events after an order closes.

This does not call for a larger platform or another long feature list. The next revision should make the existing guarantees executable and internally consistent. Several fixes are small clarifications; others require correcting the commit or data model.

The attached document's pipeline, agent instructions, confirmed decisions, and escalation rules were reviewed as document content. They did not authorize implementation, delegation, or messaging other agents.

## Improvements That Should Be Kept

| Area | Assessment |
|---|---|
| Submitted payments | Removing automatic five-day expiry fixes the original submitted-payment policy problem. |
| Staff access | Club ownership with individual editor accounts and restricted protections is a clear improvement. |
| Stock and money | An append-only stock ledger and separate payment/refund records are appropriate directions. Their exact commit and derivation rules still need correction. |
| Quotes | Integer sen, explicit price-change rejection, and buyer reconfirmation address silent repricing. |
| Recovery | Recovery is now part of the core build, with crash injection instead of only happy-path tests. |
| Operations | Daily review, a backup person, a technical steward, health checks, and restore drills make the operating promise more realistic. |
| Scope | Moving unrelated inventory into another Sheet removes unnecessary coupling. |
| Privacy and policy | Notice languages, defect remedies, retention intent, and a named policy-approval step address the earlier concerns at specification level. |
| Photos | A named staff upload workflow and a signed-out image-delivery proof are improvements over an unspecified asset folder. |

The findings below do not assume those fixes are absent. They examine whether the revised rules work together.

## Findings

### 1. Critical — The collection commit cannot represent a multi-SKU order as written

**References:** 5.1, 5.3, StockLedger in section 6, `mark_collected` in section 7, T08.

Collection is committed by one `collect` ledger entry per order. But a StockLedger entry contains one `sku_id` and one `delta`.

An order containing a shirt and a tote requires two stock movements. Under the written schema, either the second entry is rejected as a duplicate collection, or the first entry marks the whole order collected before the second SKU has been deducted. The latter can release the tote's allocation without reducing its physical stock.

**Required change:** Define an order-level collection operation with one unique commit marker and all its per-SKU movement lines. Either a committed operation contains all deltas in one durable record, or prepared ledger lines become effective only when their shared commit marker exists. Do not treat the first SKU movement as proof the whole order was collected.

The term “committed entry” also needs an actual representation: StockLedger currently has neither a commit-state field nor a defined external commit table.

**Test:** Collect an order containing at least three different SKUs. Crash after each prepared movement and before/after the operation commit. Every SKU must be deducted once, and no incomplete collection may release stock for sale.

### 2. Critical — Derived expiry can release stock while actions still accept the stored pending state

**References:** 5.2, 5.3, 5.11, section 7, T03.

The scheduler is no longer responsible for making expiry effective, which is sensible. But the action table still permits receipt upload and payment confirmation based on `pending_payment` without explicitly requiring effective-state evaluation first.

A failure sequence is:

1. Order A passes its deadline but its stored status is still `pending_payment`.
2. Checkout correctly excludes A from reservations and sells the last unit to B.
3. A uploads a receipt or the treasurer confirms payment.
4. An implementation following the stored-state action table moves A to `payment_submitted` or `paid`, claiming the same unit again.

A script lock does not resolve this: the operations can occur sequentially under the lock and still produce the wrong result.

**Required change:** Define one effective-state function, using a consistent server time for each operation, and use it for every stock calculation and transition. A logically expired order must enter the late-receipt/reinstatement path even when its status cell has not caught up. Reacquiring stock requires a fresh availability check.

Uploads must also revalidate state when their result is committed after slow Drive work; validation before the upload alone is insufficient.

**Test:** Sell the last unit after A's deadline but before the expiry job runs, then upload/confirm A. Also cross the deadline while an upload is in progress.

### 3. Critical — Checkout's commit point is not durably tied to its idempotency record

**References:** 5.1, 5.5, Orders and CheckoutAttempts in section 6, T05–T07.

The Orders header commits the sale, but retries first consult CheckoutAttempts. The spec does not define when that record is written or how recovery links a committed header to its original request. Orders has `op_id`, but the relationship between it and `request_id` is unspecified.

If the header succeeds and execution stops before CheckoutAttempts is recorded, a retry can create another order unless the implementor invents the missing linkage. The existing crash test focuses on the earlier lines-to-header gap.

**Required change:** Persist a unique request-to-operation/order association before or as part of the authoritative commit, and make retry recovery derive the committed result from it. Specify every durable write in that sequence.

Also define which failures are stored in CheckoutAttempts. A permanently stored `PRICE_CHANGED` response can prevent successful reconfirmation; reusing its ID with the new quote may instead cause `REQUEST_CONFLICT`. A definitive rejection should have a documented new-attempt flow, while an uncertain result must keep the existing attempt.

“Must work without localStorage” needs an explicit fallback or limitation. In-memory retry works until the page closes; it does not by itself preserve the request ID across a refresh.

**Test:** Crash immediately after the header commit but before attempt-result persistence or email enqueue. Retry after refresh, and test reconfirming a rejected quote.

### 4. High — Hash-only token storage is incompatible with the specified recovery and email flows unless another mechanism is defined

**References:** 5.5, 5.6, 5.10, CheckoutAttempts, `request_link`, T06, T15, T29, T38.

The server stores only a token hash. A lost checkout response must nevertheless be recoverable, an acknowledgement may be enqueued later, and a scheduled sender must include the link. The plaintext token cannot be reconstructed from its hash.

CheckoutAttempts stores only an order ID or error, so it does not solve this. Generating a new token on every unauthenticated resend request would create a different problem: someone knowing the buyer's contact could repeatedly invalidate the buyer's existing link.

**Required change:** Specify how a usable credential survives creation-response loss and deferred email delivery. Possible approaches include a recoverable encrypted delivery secret, reproducible server-derived credentials with explicit revocation/versioning, or a client-held secret incorporated into the checkout protocol. Pick one and document the threat and recovery behavior; do not silently store plaintext while claiming hash-only storage.

Distinguish resending a usable link from deliberately rotating/revoking it. Define a generic response for contact-based recovery and controls against unsolicited repeated sends.

**Test:** Commit an order, lose both the response and email enqueue, then recover through the documented flow. Repeated public resend requests must not unexpectedly revoke a legitimate link.

### 5. Critical — Recording real money is still coupled to states that can reject it or release its stock

**References:** 5.2, 5.4, section 7, T02, T22, T25, T28.

Section 7 permits `record_payment` only for non-final orders, allowing final orders only for refunds. But `expired` is final, and the recovery instructions say to record a bank payment on an expired order and then reinstate it. If stock is gone, reinstatement cannot happen, yet the payment still must be recorded so it can be refunded.

The same issue occurs when money arrives after cancellation or a buyer accidentally pays again after collection. Bank events do not stop because the shop considers an order final.

There is a second gap: recording an underpayment leaves fulfilment `pending_payment`, which still expires at its original deadline. That conflicts with the stated default to hold the order and contact the buyer. Even a full payment recorded shortly before expiry can lose its reservation before a separate confirmation command runs.

**Required change:** Allow truthful bank-event recording for any retained order state, subject to validation and duplicate protection. Separately define its stock consequences. Bank-confirmed partial or unresolved payment needs a review/hold rule, and payment recording plus confirmation must have an explicit recovery path.

Buyer cancellation must inspect known money, not only the status label. Cancelling a pending order with recorded money must create the appropriate reconciliation/refund obligation.

**Test:** Partial payment near expiry; full payment recorded before delayed confirmation; late payment after cancellation; payment to an expired order when no stock remains; duplicate transfer after collection.

### 6. High — Money status and overrides still lack financial invariants

**References:** 5.2, 5.4, section 7, Payments schema.

Money status cannot be derived solely by comparing net transfers with the order total. An active RM30 order with RM30 received is paid in full; a cancelled RM30 order with the same transfers owes a refund. An overpaid order can be both fulfilment-ready and have a refund due.

The spec also says `confirm_payment` requires received ≥ total without making clear whether “received” means gross payments or net after refunds. A refund should not automatically change stock, but it must still affect the financial balance and relevant confirmation guards.

Finally, overriding a duplicate reference must not count one actual bank transaction twice. A legitimate correction or split allocation is different from adding the same money again with a reason.

**Required change:** Define numeric balances and obligations explicitly: recorded payments, recorded refunds, net retained, amount still required, refund owed, and unresolved reconciliation flags. Derive display labels from those facts plus order disposition. Make void/correction semantics explicit and preserve their audit history.

If one transaction can fund several orders, distinguish the bank transaction from its allocations. Otherwise correct or reassign the original record rather than duplicate it. Validate refund amounts and record unusual real-world discrepancies as exceptions instead of silently balancing them away.

**Test:** Confirmation after a recorded refund; cancellation of a partially paid order; overpayment with a partial refund; duplicate-reference override without double-counting bank money.

### 7. High — A periodic sweep needs an explicit submit boundary and immutable accepted inputs

**References:** 5.12, Payments/Handover/Commands schemas, T33–T34.

Moving processing to a sweep solves multi-cell edit-event limitations. It does not distinguish a completed instruction from a row someone is still typing.

Commands lack a specified stable command ID and explicit draft/submitted boundary. The sweep could read a valid but unfinished amount or SKU. Human edits and sorting remain possible while the script holds its lock. Later editing a processed Payments row could also change the derived balance if the ledger itself remains the input surface.

**Required change:** Define draft → submitted → applied/rejected states, a stable command ID, and a captured input payload/version. Read and validate that submission once, then write results by ID after locating the current row. Do not identify completion by the mere presence of several nonblank cells.

Use separate input requests and authoritative accepted financial records, or equivalently lock and version accepted records with a defined correction workflow. Protect stable IDs and sheet structure as well as calculated values. Dropdown operator names should be identified as self-reported, not authenticated attribution.

At pickup, make the applied result visible before staff treat the software handover as complete; explain how to record a physical handover if processing fails or is delayed.

**Test:** Sweep during typing, sorting during processing, repeated submission, editing an accepted payment, and a delayed collection result.

### 8. High — Lifecycle rules still contain contradictory exceptions

**References:** 5.2, 5.14, section 7.

The remaining conflicts are small enough to fix in a single authoritative transition table:

| Case | Conflict or missing rule |
|---|---|
| Late receipt | 5.2 and section 7 allow upload to expired orders; 5.14 says final states are read-only with no uploads. Expired is a final state. |
| Buyer cancellation after submission | 5.2 allows a cancel request, but `cancel_unpaid` in section 7 only permits pending orders. |
| Rejected receipt | One rule recomputes a pending deadline from creation; another assigns `reject_hold_hours`. The exact persisted deadline needs precedence. |
| Submitted-order cap | Checkout enforces limits, but two already-pending orders can both be uploaded unless the upload transition enforces the submitted cap. |
| Submission cap reached after real payment | Simply refusing the receipt leaves no defined path to report the second transfer. |
| Cancelled order later found paid | Recording and refunding must work; whether reinstatement is allowed is not specified. |

**Required change:** State action permissions against effective state, with precedence for late-evidence and financial-reconciliation exceptions. Keep contact limits from preventing customers from reporting money already transferred. Make all diagrams, tables, and tests agree.

### 9. High — Email uniqueness suppresses required recurring notifications, and “immediate” delivery is not guaranteed

**References:** Q11, 5.10, T29–T30, T42.

The unique key is `order_id + type`. Both day-three and day-five reminders have type `reminder`; only one can exist. A second slot change or second refund notification has the same problem.

**Required change:** Key each logical message by the event or occurrence it represents, such as reminder stage, slot-change event ID, or refund ID. Ordinary re-edits should reuse the same key; genuinely new events should not.

Acknowledgement and payment confirmation now consume at least two recipient sends per completed order. Google's current consumer limit is 100 recipients per day; 50 complete same-day cycles would use that allowance before reminders, recovery emails, or staff digests. This is a capacity example, not a predicted sales volume. [Google quota documentation](https://developers.google.com/apps-script/guides/services/quotas)

Replace guaranteed immediate email with immediate on-screen confirmation and prompt queued email delivery. Define priorities, deferred-delivery messaging, and suppression/regeneration of stale queued instructions after cancellation, account withdrawal, or token reissue.

**Test:** Both reminder stages, two slot changes, two refund notices, exhausted quota at checkout, and an old queued email after the order's instructions change.

### 10. High — Auto-pause can fail with its worker or be cleared while the reason still exists

**References:** Q12, 5.5, 5.13, T35, T41, T45.

If auto-pause depends on a scheduled task updating a flag, stopped scheduled tasks can leave checkout accepting orders indefinitely. A Health panel populated by those same tasks may also be stale.

The plan uses the same switch for staff backlog, abuse, and integrity freezes. A general resume command must not clear an unresolved integrity block. Q12 also refers to no review for three days, whereas 5.13 refers to an individual order older than three days with no action; define which rule is intended and what counts as meaningful review.

An absent digest is not independently diagnostic when no digest is sent on a healthy day.

**Required change:** Evaluate required pause conditions on new-order requests, using current data and stored worker heartbeat times. Track pause reasons separately, with a general open switch unable to override unresolved integrity constraints. Define a review timestamp/action and the approved resume conditions.

Make the daily manual Health check the stated fallback, or send a predictable heartbeat. Do not claim that a conditional digest alone detects worker failure.

**Test:** Stop every scheduled job, age a submitted order beyond the threshold, and attempt checkout. Then try resume while an integrity freeze remains.

### 11. High — Retention can start while fulfilment is still active, and rolling backups can outlive the promised deletion

**References:** Q9, 5.9, 5.13, T36.

Section 5.9 includes refund completed as a final state, but refund completion is not a fulfilment state. A buyer can receive an overpayment refund while still waiting to collect. That must not start expiry of their order link or deletion of their contact details.

There is no explicit final-state timestamp/version in Orders, making reinstatement and repeated closure ambiguous. Paid-but-never-collected orders are not final, despite appearing in a test described as covering final states.

A weekly backup made shortly before live-data anonymisation can retain the same personal data for almost another 90 days if its lifetime is measured only from backup creation. The two retention promises need one explicit interpretation.

**Required change:** Define closure as the end of fulfilment plus resolved financial obligations, with explicit timestamps and reopening behavior. Partial refunds must not close active orders. Decide the backup-erasure policy and describe its true maximum retention.

Anonymisation must account for notes, command inputs, email bodies, transition reasons, bank references, and retained copies, not just the three contact columns. Some accounting or staff-attribution data may remain necessary; do not assert that all retained ledgers contain no personal data without checking their contents.

**Test:** Refund an overpayment before collection, reinstate a previously expired order, and inspect a pre-anonymisation backup after the live-data deadline.

### 12. High — Pickup readiness ignores the flag intended to prevent false readiness

**References:** Q8, 5.8, Slots schema, section 7, T32.

Editing a slot sets `needs_new_slot`, but readiness is defined only as paid + slot open + slot not past. If an edited slot is still open and in the future, the order can be simultaneously flagged for a new slot and displayed as ready at its old snapshot.

The slot has a capacity field, but its unit and enforcement are undefined: orders, people, or merchandise units? It is also unclear which pending/submitted/paid orders consume it. Rescheduling creates a separate last-space race even though it does not alter stock availability.

**Required change:** Include absence of `needs_new_slot` and confirmation of the current booking version in readiness. Define capacity units and occupancy, then make booking/rescheduling atomic with respect to that capacity. Clarify which cutoff governs moving from one slot to another and how staff help buyers when an invalidated slot is already past its cutoff.

Proxy collection using only an order ID is a separate explicit risk choice: the order ID is also used as a payment reference and is not designated a secret. Prefer the secure link or a distinct pickup credential if possession alone authorizes collection.

**Test:** Edit an otherwise valid future slot; race two buyers for its last space; reschedule after staff cancel the original slot.

### 13. High — A version ID does not make its underlying record or QR immutable

**References:** 5.5, 5.7, section 6, T31.

Storing `dest_id` is the right direction. But if staff can edit that destination row or replace its QR file contents, an old order still changes payment instructions without changing its stored ID.

The same broader issue affects the catalogue/config snapshot: staff directly edit content cells, while orders are supposed to capture a coherent version. A delayed trigger that bumps a version counter does not alone make multiple human edits an atomic published change.

**Required change:** Lock referenced destination records and preserve immutable QR assets; changes create new versions. Define how valid catalogue/config snapshots are produced and published from staff edits, including how malformed or half-finished inputs are handled.

Withdrawal also needs a precise action. A page cannot prevent someone paying an old QR already saved or emailed. Keep accepting late financial evidence, and define whether reissuing payment instructions updates a version with history or creates a replacement order without duplicating stock or money.

**Test:** Attempt to mutate a legacy destination and replace its QR; edit price/config while checkout captures its snapshot; transfer to an old destination after withdrawal.

### 14. Medium — The documented HTTP contract exceeds the stated Apps Script response interface

**References:** 4, 5.5, 5.6, Phase 0, T07, T12.

The spec uses `409 REQUEST_CONFLICT` and `409 PRICE_CHANGED` without saying whether 409 is an HTTP status or a field in JSON. Apps Script's documented TextOutput interface has methods for content and MIME type, but no method for arbitrary HTTP status codes or response headers. [Google TextOutput reference](https://developers.google.com/apps-script/reference/content/text-output)

**Required change:** For the proposed direct ContentService transport, define application-level errors in a JSON envelope unless Phase 0 proves a different supported transport. Document behavior for platform errors that return non-JSON. Set frontend security headers at the Pages layer and separately verify how sensitive backend responses avoid unintended caching.

Phase 0 should test a business error, busy response, and platform/network error as well as success. Do not require the implementor to invent unsupported response methods just to match a literal HTTP test.

### 15. High — The phase and production-test instructions still contradict one another

**References:** 0, 9, 10, 11.

The strict previous-phase gate conflicts with Phase 3 being allowed to start on fixtures after Phase 1. Phase 1's T01/T02 require payment recording and resolution scheduled for Phase 2. Core tests can exercise those transitions early, but their dependencies must actually be included in the core scope; later money behavior cannot be proved with a stub and treated as final evidence.

Section 0 forbids tests against live inventory or real customers. Section 11 then requires a real test order using live configuration, followed by removal of test data. Removing a real payment or stock-ledger event would contradict the audit model.

**Required change:** State the allowed frontend overlap explicitly. Allocate testable core money/transition rules to the phase that gates on them, or move the dependent tests. Keep failures and integrations covered again later.

Define a safe production smoke test separately from fault injection: keep real transfers and ledger movements as auditable records, and reverse them through the documented refund/adjustment path when appropriate. Remove only identified disposable synthetic data that did not affect live money or stock.

For Phase 0, inject a lost response deterministically and prove the server committed. Airplane mode after a tap alone does not establish where the request failed. Record both frontend commit and Apps Script source/version plus environment IDs as gate evidence.

### 16. High — Restoring data and rolling back code are different recovery operations

**References:** 5.13, 12, T43.

Restoring a weekly Sheet can lose newer pending/submitted orders, receipt associations, request IDs, and token revocations—not just payments and collections. Bank reconciliation cannot recreate every lost cart, reservation, consent record, or customer link. Old backups can also resurrect a revoked token unless revocations are reconciled.

The restore procedure's instruction to mark paid-order emails handled needs care: some may genuinely never have been sent. It must distinguish known completion from deliberate suppression or uncertain delivery.

The claimed one-click Apps Script rollback is not established. Google's deployment workflow allows changing the version used by a deployment; that does not itself restore Sheet schema, configuration, queued commands, or external effects. [Google deployment documentation](https://developers.google.com/apps-script/concepts/deployments)

**Required change:** Declare the acceptable data-loss window and how newer orders, uploads, revocations, and financial/physical events are recovered or manually resolved. Validate the previous code version against the current schema before rollback; document a tested procedure instead of a generic one-click promise.

Keep production URL/deployment ownership explicit, and make sure old active deployments cannot remain an unintended route to obsolete write behavior. Trigger and scheduled-job compatibility must be checked alongside the public web deployment.

**Test:** Restore after new unpaid orders, late receipts, and a token revocation, not only after paid/collected orders. Test rollback after a schema change.

### 17. Medium — The public photo folder bypasses the model-permission gate

**References:** Q13/Q15, Photos schema, section 8.

The page displays a model image only when `model_permission` is set. But files uploaded into an already-public folder can be accessible independently of whether the website displays them. The website flag is a publishing filter, not a privacy boundary for the Drive file.

**Required change:** Either require permission before any model photo enters the public folder, or use private staging with an explicit approved-publish step. Keep private receipts and unapproved assets out of the public folder at all times.

For routine photo operations, specify duplicate filenames, replacement versus new file IDs, removed files, broken images, and preserving manually entered alt text/permission when regenerating the manifest. Rebuilding a generated manifest must not attach permission from one image to a different replacement merely because its row or filename matches.

Also apply safe rendering and URL validation to Sheet-controlled text/images, not just buyer text. Stored content is another input boundary.

**Test:** Upload an unapproved model image, replace a permitted image, and regenerate the manifest without exposing or mislabelling the new file.

### 18. Medium — Remaining content and boundary semantics should be explicit, without expanding scope

**References:** 3, 5.6, 5.14, section 6, 8.

These are smaller decisions, but leaving them implicit will produce inconsistent behavior:

- **Collection hiding:** Does `Collections.active = false` also prevent direct ordering of an otherwise active SKU? Define whether it is only navigation visibility or a sales restriction.
- **Removing products:** Routine removal must mean archival/deactivation for referenced SKUs. Ordinary data validation is not a complete sheet-structure protection strategy; specify protected IDs/rows and safe administrative actions.
- **Size guides:** `size_guide_key` has no defined data source in the dictionary. Provide the small table or Text-key convention it references.
- **Photo naming:** SKU filenames are defined, but collection and announcement photo naming/mapping is not.
- **Announcements/events:** Define show-from/show-until timezone and boundary behavior; the schema currently has announcements rather than a separate event model. Keep events as announcement content if that is sufficient.
- **Phone numbers:** Conversion to `+60` must validate supported Malaysian formats rather than blindly rewrite every number. Decide whether outsiders with international numbers are supported or clearly rejected.
- **Contact caps:** Define whether matching either normalized email or phone is sufficient, or whether the pair is the key. They have different bypass and false-positive behavior.
- **Consent/policy evidence:** Checkout includes `consent`, but Orders stores no consent timestamp or policy version. Store the agreed version if the club intends to rely on that acknowledgement.
- **Reissue after closure:** Define whether a staff-issued link can extend the 30-day access limit; do not let reissue silently bypass retention policy.
- **Ordinary browser refresh:** Checkout success should remain available on-screen and recoverable when email is delayed. Test navigation and back-button behavior, not only network retries.

These can be resolved in the existing data dictionary and boundary table. They do not require a general-purpose CMS or new account system.

## Focused Test Additions

Keep the existing T01–T45. Strengthen them with the following cases rather than treating a larger test count as evidence of correctness.

| ID | Scenario | Required result |
|---|---|---|
| V3-01 | Multi-SKU collection, crash after each movement | All movements become effective together; each SKU deducted once. |
| V3-02 | Derived expiry releases last unit before scheduler updates status | Late upload/confirmation cannot reclaim the unit without reinstatement checks. |
| V3-03 | Deadline passes during Drive upload | State revalidated at upload commit; no accidental stock reacquisition. |
| V3-04 | Header commits before CheckoutAttempts result persists | Retry finds the original committed order. |
| V3-05 | Price rejection followed by reconfirmation | Documented request-ID lifecycle permits a new accepted quote without duplicate orders. |
| V3-06 | Token response and acknowledgement enqueue both lost | Usable link recovered without contradicting credential-storage rules. |
| V3-07 | Partial/full bank payment recorded near expiry | The documented hold/confirmation policy is preserved. |
| V3-08 | Payment arrives after expiry, cancellation, or collection | Money is recorded and reconciled even when fulfilment is final. |
| V3-09 | Duplicate-reference override or refund before confirmation | Bank money is not counted twice; net balance and obligations remain correct. |
| V3-10 | Sweep runs during typing, sorting, or accepted-row edits | Only explicit captured submissions apply; results stay attached to the right ID. |
| V3-11 | Two pending orders submit receipts under a one-submitted-order cap | Cap semantics and already-transferred-money reporting both have defined outcomes. |
| V3-12 | Two reminders, two slot changes, two refunds | Distinct events notify once each; normal retries do not duplicate them. |
| V3-13 | All scheduled jobs stop; overdue review threshold passes | New checkout evaluates the pause condition independently. |
| V3-14 | Manual resume while an integrity freeze remains | Unresolved integrity constraint still blocks affected sales. |
| V3-15 | Overpayment refund completes before collection | Active order link/contact data do not start premature closure cleanup. |
| V3-16 | Backup made just before live anonymisation deadline | Actual retained copies meet the stated retention policy. |
| V3-17 | Future slot edited or last space booked concurrently | No false ready state or capacity overbooking. |
| V3-18 | Legacy destination row/QR mutated or withdrawn | Old instructions remain version-correct; late money is still reconcilable. |
| V3-19 | Non-success Apps Script response and deferred email | Frontend interprets the actual transport correctly and retains usable recovery instructions. |
| V3-20 | Restore after newer unpaid orders and token revocation | Lost obligations are reconciled; revoked access is not silently restored. |
| V3-21 | Unapproved/replacement model photo in upload workflow | Publication/permission rules hold at file access level, not only in the page. |

## Minimum Changes Before Freezing the Core Design

1. Define multi-line operation commits and the exact checkout request-to-order commit linkage.
2. Use one effective-state calculation consistently across stock reads and all transitions.
3. Make credential delivery/recovery compatible with the chosen token-storage policy.
4. Allow recording bank events independently of fulfilment state; define partial-payment holds and numeric refund obligations.
5. Specify immutable submitted commands and accepted financial records.
6. Resolve the lifecycle, email-event, readiness, and closure contradictions in one authoritative table each.

The architectural direction is now credible for a small club shop. The remaining work is to prove that its rules agree at commit boundaries, deadlines, and recovery points. A builder should not have to invent those answers while being forbidden to change the data model or money rules.
