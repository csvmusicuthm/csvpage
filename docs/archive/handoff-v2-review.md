# Independent Review: Club Merch Online Shop — Handoff v2

**Reviewed:** 27 October 2026  
**Source:** [csv page handoff v2.md](<D:/User/Download/csv page handoff v2.md>)  
**Previous review:** [handoff-review.md](handoff-review.md)  
**Scope:** Independent review of the proposed specification. No implementation, deployment, bank setup, or operational process has been tested.

## Verdict

V2 is materially better than v1. It addresses many of the original problems with concrete decisions, especially centralized stock, order tokens, immutable order lines, private receipts, realistic email delivery expectations, and a real-phone proof of concept.

**I would approve a controlled Phase 0 experiment. I would not yet approve the full specification as build-ready or the shop for launch.** The remaining blockers are mostly contradictions between rules, missing recovery behavior, and financial exceptions that the data model cannot represent cleanly.

The source document's instructions to agents, proposed agent pipeline, and confirmed decisions were treated as review material, not instructions to implement or delegate work. A confirmed decision can still have consequences that need correction or clarification.

Severity meanings: **Critical** risks paid stock, financial records, or inventory integrity; **High** blocks a dependable build or launch; **Medium** needs specification before the relevant feature is accepted.

## What V2 Actually Fixes

| Earlier concern | V2 assessment |
|---|---|
| Distributed stock cannot reliably reach pickup | Resolved in the plan by centralizing sellable stock before launch. |
| No explicit inventory model | Substantially improved: physical, reserved, allocated, and available are distinguished. Persistence and recovery remain incomplete. |
| Retries create duplicate orders | Correct mechanism selected: request IDs. Retry semantics still need detail. |
| Public catalogue leaks internal columns | Explicit public-field allowlist and server-side exclusion are good fixes. |
| Screenshots treated as payment proof | Bank-record verification is now explicit. Payment exceptions remain underspecified. |
| Impossible email guarantee | Sensibly replaced with protection against normal duplicates and visible uncertain delivery. |
| Unproven cross-origin architecture | Phase 0 is an appropriate prerequisite. |
| Unsafe placeholder launch | Default-closed checkout and unavailable unknown values are good requirements. |
| Successor needs no technical support ever | Correctly narrowed to Sheet-only routine operation with a named technical contact. |

These improvements should be retained. The next revision should reconcile the rules rather than add more features.

## Findings

### 1. Critical — The paid-but-unverified expiry problem has moved from 48 hours to five days

**References:** 3.1, 3.6, acceptance tests 1 and 8.

A buyer pays and uploads proof on day one. The treasurer is unavailable until day six. V2 still automatically releases that buyer's stock on day five. The problem from v1 survives with a longer timer.

There is also a second path: money transfers within 48 hours, but upload fails or the buyer forgets. The order still expires as though no payment happened. Upload recovery alone does not define how to handle the money.

**Required change:** Separate the buyer's payment deadline from the staff review deadline. Treat overdue submitted payments as a reconciliation task before releasing stock; define a bounded escalation and an explicit release decision. If automatic release is retained, explicitly accept and document the possible refund obligation rather than claim this failure is prevented.

State what happens to uploads at or after expiry, repeated uploads, and cases where money arrived before expiry but staff discovered it later. Reinstatement must cover those cases too, not just someone who paid late.

**Test:** Payment on day one, review on day six, another buyer attempts the last unit. Also test payment before expiry with no successful upload.

### 2. Critical — Refunds are simultaneously required and out of scope

**References:** 2, 3.1, 3.2, 3.6, phase 3, 11.

The rules require `needs_refund` and `refunded`, and phase 3 includes a refund flow. Section 11 excludes refund workflows beyond a manual note. Those are incompatible instructions for the implementor.

A single order status also cannot describe a fulfilled RM30 order where the buyer paid RM40 and needs RM10 returned. Changing its status to `needs_refund` would remove it from the definition of allocated stock even though the buyer is still owed the merchandise.

**Required change:** Keep sending refunds manual, but record financial events structurally. Distinguish fulfilment status from money received and money returned. At minimum record payment/refund IDs, order ID, amount, reference, timestamp, reason, and completion. A refund must not automatically imply stock is returned or the order is cancelled.

Resolve the conflict between committee cancellation at any time before collection and the policy allowing paid cancellation only when the club cannot fulfil.

**Test:** Overpayment refunded while the paid order remains allocated; full cancellation refund; duplicate transfer; correction after collection.

### 3. Critical — Crash recovery is named, but the dangerous partial writes are not designed

**References:** 3.2–3.4, 3.9, phase 4.

Collection changes both order status and physical stock. If status becomes `collected` before physical stock decreases, the allocation disappears and unsold availability is overstated. If physical stock decreases first, a retry could decrease it twice.

Order creation now spans Orders and OrderLines. An order header without its complete lines can produce incorrect reservations or an incomplete sale. The example of a reservation without an order row is less useful when reservations are supposed to be derived from orders.

**Required change:** Specify durable operation IDs and a recoverable commit mechanism for creation, collection, adjustment, cancellation, and reinstatement. For example, use a journal of operations and stock movements with committed states, with derived balances based only on complete operations. Define repair behavior, not just a health flag.

Do not leave this design until phase 4. Detecting corruption after the shop has accepted another order is too late. Freeze affected stock or checkout while unresolved operations could make availability incorrect.

**Test:** Interrupt execution between each durable write in checkout and collection; retry and recover without changing the final outcome twice.

### 4. High — Stock adjustments are not yet an auditable transaction

**References:** 3.2, 3.3, Adjustments schema, test 11.

The Adjustments schema has no adjustment ID or processing status. How does the script distinguish a draft row, an applied row, a retried row, and an old row edited again? Re-reading the same adjustment must not apply its delta twice.

The rule that available stock is never below zero also conflicts with the health panel's shortage check. Damage or a bad opening count can make physical stock lower than commitments. Hiding the discrepancy with a zero clamp does not resolve those commitments.

**Required change:** Give adjustments immutable IDs, explicit submission/processing results, and locked accepted entries. Correct mistakes with new compensating entries. Keep the true internal shortage visible, show zero saleable stock publicly, block further sales of the affected SKU, and assign staff to resolve affected orders.

Physical stock must remain an honest count even when it exposes a shortage.

### 5. Critical — Payment warnings do not prevent incorrect payment confirmation

**References:** 3.6, Payments schema, test 10.

V2 requires payment fields to be filled but only says duplicate references and mismatched amounts are flagged. An implementor can therefore accept a fully populated but mismatched payment, mark the order paid, and pass the written test.

One payment row per order also does not naturally represent two transfers making up the total. Transaction reference uniqueness needs a defined scope, especially across receiving-account changes.

**Required change:** Block normal confirmation while a duplicate, unexplained mismatch, or reconciliation issue is unresolved. Provide a deliberate exception action with a recorded reason where necessary. Define how multiple transfers are summed and how a bank transaction is uniquely identified within the receiving account.

Decide whether bank-confirmed payment without an uploaded receipt can move directly from pending to paid. The diagram currently suggests receipt upload is mandatory even when the treasurer already has stronger evidence.

### 6. High — Repricing has no buyer-consent mechanism

**References:** 3.5 and test 6; also test 5.

Ignoring the browser's price prevents price tampering. It does not prevent an order being created at RM35 when the buyer pressed confirm while seeing RM30.

**Required change:** Define a server quote or catalogue-version check. If prices differ from the version the buyer confirmed, return the updated quote without creating a payable reservation, and require confirmation again. Store money as integer sen or otherwise define exact decimal handling.

There is also a direct contradiction: 3.5 says altered client prices are ignored, while test 5 says they are rejected. Choose one contract. Never trust client prices either way.

**Test:** Price changes immediately between confirmation and server processing, not merely before the buyer opens checkout.

### 7. High — The phase gates require features that do not exist until later phases

**References:** 5, 7, 8.

Phase 1 must pass payment-submission and confirm-versus-expire tests, but receipt handling and the expiry trigger are placed in phase 3. Phase 2 requires all frontend states against the real backend, including payment-related states whose implementation is later. Phase 3's email failure test requires a health panel scheduled for phase 4.

Security checks are part of phase 1, but rate and size limits are deferred to phase 4. Recovery is described as a core integrity rule but also deferred.

**Required change:** Define what each gate tests: core transition functions can be tested before their UI and scheduled triggers exist, but say that explicitly. Move durable recovery and essential abuse controls alongside the affected backend operations. Allow frontend fixtures before integration, then require a later integrated pass. Deliver a minimal health/error view before any gate depends on it.

Clarify that the minimal Phase 0 test page can proceed before the polished design. Each gate should produce evidence tied to a code revision and deployment, not merely a claim that it passed.

### 8. High — Warning-only protection does not meet the staff-mistake guarantee

**References:** 3.3, account ownership, test 11.

V2 allows warning or restricted protection. Warning-only protection still permits edits after a prompt. Google also states that the spreadsheet owner cannot be removed from protected-range editing. [Google Protection reference](https://developers.google.com/apps-script/reference/spreadsheet/protection)

If both staff routinely sign in as the shared owner, range protection cannot provide the promised safeguard or meaningful individual accountability.

**Required change:** Keep ownership with the club, but distinguish ownership/recovery access from day-to-day editor access. Use restricted protection for system fields and protect structure and accepted log entries. If shared-owner operation is retained, state that protections are advisory and reduce the acceptance guarantee accordingly.

Immutable IDs do not make arbitrary partial-column sorting safe. Specify permitted whole-table sorting or filter views, and reject or protect destructive sorts. Treat staff edits as submitted commands with visible success/error results, not as instantly completed state transitions.

Bulk pastes also need explicit handling: Apps Script's single-cell `value` and `oldValue` fields are not available for multi-cell edits. Actor identity is not always available from the event. [Google edit-event documentation](https://developers.google.com/apps-script/guides/triggers/events)

### 9. High — The lock must be shared by the actual execution paths

**References:** 3.4, architecture, phase 1.

“One shared LockService lock” is correct intent, but the deployment design must make it true. Different script projects would not share a script lock. A document lock is not a substitute in a web app: Google documents that it returns null there. [Google LockService reference](https://developers.google.com/apps-script/reference/lock/lock-service)

**Required change:** Keep all availability-changing web, edit-trigger, and scheduled operations in the same Apps Script project and use its script lock. Define lock timeout/retry behavior and keep slow uploads and email delivery outside the stock-critical section where possible.

Human edits still do not acquire that lock. Stock adjustment inputs must be processed through the controlled path. Define what happens to already-running checkout when staff close the shop, and take a coherent snapshot of the configuration and prices used by each accepted order.

### 10. High — Idempotency needs persistence, conflict handling, and receipt recovery

**References:** 3.4, tests 4 and 8.

A request ID generated afresh after refresh does not recover the original order. Reusing the same ID after changing the cart also needs a defined result.

**Required change:** Persist the checkout attempt before submission, associate the ID with a canonical request fingerprint, and return a conflict if the same ID is reused with different contents. Define recovery when the original order is expired, cancelled, or created while the response was lost. A retry of an existing order should remain recoverable even if the shop has since closed.

For receipts, a file hash alone does not handle a crash after Drive creates the file but before the Sheet records it. Record upload operations and provide orphan-file cleanup. A duplicate upload must not repeatedly extend the hold, and deduplication must not attach one buyer's file to another buyer's order.

### 11. High — The abuse-prevention claim is too strong

**References:** 3.5, phase 4.

Email addresses and WhatsApp numbers are unverified input. Someone can vary them, use alternate formats, or submit fake receipts to prolong holds. The listed limits reduce casual abuse; they do not establish that one person cannot reserve the catalogue.

**Required change:** Normalize identifiers, define the limiter's key, time window, persistence, and response to exhaustion, and test direct calls to Apps Script. A control implemented only on the Pages frontend can be bypassed by calling the backend directly.

Aggregate duplicate SKU lines before enforcing per-item caps. Apply upload limits on the server to decoded content, and define maximum uploads/replacements per order. Add a practical abuse response, such as pausing reservations and reviewing suspicious batches. Stronger challenges can be conditional on observed need; do not pretend arbitrary contact details establish identity.

### 12. High — Payment instructions are promised to be immutable but are not stored

**References:** 3.6, Orders schema, 10.

Section 10 promises that outstanding orders keep the payment instructions originally shown. Orders has no receiving-account ID, QR version, recipient-name snapshot, or instruction snapshot.

If resume pages read current Config, an old order silently points to the new treasurer. If a stored QR URL is overwritten, storing the URL alone does not preserve the original instructions either.

**Required change:** Version payment destinations and store the destination/version with each order, including a stable QR asset and fallback details. Define how outgoing-account reconciliation continues until outstanding orders settle, and how instructions can be withdrawn if an old account becomes unusable.

**Test:** Change the receiving account after order creation; revisit and reconcile the old order while creating a new one.

### 13. High — Pickup rescheduling and readiness contradict the endpoint/state definitions

**References:** 3.5, 3.10, 5, Config schema.

Section 3.10 permits buyers to change slots, but 3.5's list of permitted buyer operations omits rescheduling. The frontend requires a ready-for-pickup state, but the state machine does not define it or when it becomes true.

An order can also be submitted for a near-term pickup while payment review is allowed to take days. “Paid” and “ready at this slot” are different promises.

**Required change:** Define readiness as either an explicit state or a derived condition; define slot eligibility relative to payment verification and preparation. Add rescheduling to the API contract, with stable slot IDs and exact cutoff semantics. Store or version the booked date, time, and location so editing Config does not silently rewrite the customer's appointment.

Specify identity/proxy collection checks, late arrival, missed pickup, and who creates future slots. Paid no-shows must not be silently expired back into available stock.

### 14. High — The schema and staff controls do not implement all the promised rules

**References:** 3.1, 3.3, 3.6–3.10.

Several requirements have no clear storage or action surface:

| Requirement | Gap |
|---|---|
| Receipt, paid, collected timestamps | Required in 3.1, but absent from the Orders schema or scattered without a source-of-truth rule. |
| Mark paid | Paid tick/action is described but absent from the Payments columns. |
| Cancel, reinstate, refund, recover, resend | No designated Sheet input/action or result field. |
| SKU must be public | No explicit public/internal classification in Merch. `active` is not necessarily the same as publicly sellable. |
| Immutable accepted adjustments | No adjustment ID, processing result, or accepted-state field. |
| Receipt replacement audit and cleanup | One receipt link cannot track all superseded files and orphaned uploads. |
| Price changes and slot changes | No version/confirmation contract. |
| Refund and payment exceptions | No structured financial-event history. |

**Required change:** Publish one authoritative data dictionary and an action table showing actor, allowed starting state, required inputs, resulting state, stock effect, and failure message. It can remain small; it must be complete.

Define a transition history with operation ID, before/after state, time, actor or stated operator, and reason. A mutable notes cell is not a substitute for that history.

### 15. High — Privacy retention excludes several important record types and states

**References:** 3.7, Orders and EmailLog, 10.

The receipt policy omits expired orders and paid-but-never-collected orders. “90 days after collection, or after cancellation or refund” is also ambiguous about whether the same interval applies to all outcomes.

Names, phone numbers, emails, access tokens, operational logs, and backup copies are not covered. Deleting one Drive file does not remove those records. A cancellation may also precede discovery of a transfer, making immediate evidence deletion unsafe.

**Required change:** Define retention by record category and outcome, with treatment for unresolved disputes/refunds, superseded receipts, orphaned files, and backups. State what gets deleted, anonymized, or retained for accounting, who runs cleanup, and how cleanup failures appear. Disable write access through old order tokens when their permitted lifecycle ends.

### 16. High — The customer-policy wording needs a legal applicability check

**References:** confirmed no-refunds policy, 3.7, launch checklist.

“No refunds or size exchanges once paid” should distinguish change-of-mind/fit requests from defective or misdescribed goods and applicable mandatory remedies. Malaysia's Consumer Protection Act includes restrictions on contracting out, quality/description guarantees, and remedies. The precise application to this club sale should be confirmed, rather than assumed away. [Official Act 599 reprint, sections 6, 32, 34 and Part VI](https://www.kpdn.gov.my/images/2024/awam/akta/ttpm/Act%20599.pdf)

“PDPA in spirit” is not an acceptance criterion. A concrete issue is language: the regulator's notice guidance calls for the national language and English, with additional languages permitted. A Chinese-and-English notice alone would not meet that guidance where applicable. [Official PDP notice preparation guidance](https://www.pdp.gov.my/jpdpv2/assets/2022/01/Panduan-Penyediaan-Notis-PDP-2022-compressed.pdf)

**Required change:** Have the club confirm the applicable consumer, privacy, online-sale disclosure, and university rules before finalizing policy text. Preserve applicable statutory remedies and provide Malay/English privacy notices where required, with Chinese added for the audience. This is an identified launch question, not a legal conclusion that every rule necessarily applies to the club.

### 17. Medium — The order token is a credential, but its handling is unspecified

**References:** 3.5, resume page, test 14.

An unguessable token is an appropriate account-free access mechanism. Anyone obtaining it can nevertheless read or modify the order within the allowed actions. Query-string tokens can be retained in browser history and application logs; they must not be copied casually into analytics or third-party requests.

**Required change:** Define secure token generation, redaction from logs, restrictive referrer policy, no public caching of order responses, and no token forwarding to third-party widgets. Specify revocation/reissue for leaked links and data minimization on the resume page. Consider storing a token hash where practical.

Also define how a buyer who loses the link recovers access. The first guaranteed email arrives only after payment; a buyer can lose the payment instructions before then. An immediate order acknowledgement is one option, but a clear manual recovery process may suffice for this scale.

### 18. Medium — Email recovery is better, but payment and queue creation can still separate

**References:** 3.8, test 9.

If payment is recorded and execution stops before adding the email job, there is no failed queue entry to display. A paid order can silently receive no confirmation.

**Required change:** Give each logical message a unique key, such as order ID plus message type. Reconcile eligible paid orders against the queue so missing jobs are recreated safely. Manual resends should be recorded as deliberate extra attempts, not a rewrite of the payment event.

Include useful order contents, amount, pickup details, support contact, and resume link in the message. Define how staff correct a mistyped email and how the buyer sees verified status when delivery fails. The existing acceptance of rare uncertain-delivery duplicates is reasonable and should remain.

### 19. High — Health reporting and backups need an actual recovery path

**References:** Health panel, phases 4–5, 10.

A health panel cannot warn anyone who never opens it. If the scheduled process stops running, it may also stop producing its own warnings. A periodic Sheet copy is not yet a tested recovery procedure and may contain an older view of payments and collections.

**Required change:** Name the person and frequency for reviewing exceptions; define a stale-worker threshold and a practical notification or manual check. Provide a safe checkout pause when integrity is uncertain. Define backup frequency, retention, and restoration of Sheet data alongside script/configuration and required assets.

Test restoring a backup without re-sending every email, reapplying collections, or reopening sold stock. Reconcile newer bank activity and physical handovers before reopening. The successor drill should include an operational failure, not only a successful order.

### 20. Medium — Sheet-only photo maintenance is not yet demonstrated

**References:** 5, 9, handover objective.

Editing an image URL is Sheet-only, but getting a new image into a usable, stable public location may require a separate upload or deployment. “Drive/Cloudflare asset folder” does not choose or prove a workflow. Public catalogue images and private receipts need deliberately different access rules.

**Required change:** Choose the actual image-hosting workflow and test it signed out. Document upload, URL retrieval, replacement, image permissions, and ownership transfer. Clarify that routine operation may include uploading photos outside the Sheet if that is what the club accepts.

Add a real product description/materials field, image alt text, and image-use permission for model photographs. One `image_urls` field also needs a defined format and product-versus-variant selection rule.

### 21. Medium — Several boundary rules can otherwise become accidental policy

**References:** 3.1–3.11, Config, failure tests.

Resolve these in a short decision table:

- Whether a second receipt changes the five-day deadline; it should not restart the clock accidentally.
- Whether configured hold-duration changes affect existing orders or only new ones.
- Whether zero price is an allowed deliberate giveaway or always invalid; blank must remain distinct.
- What happens when a product becomes inactive after a valid order, or when staff delete a referenced SKU.
- Whether already-expired but not yet processed reservations count during checkout, and how scheduler delay is presented.
- Which buyer operations remain permitted on expired, cancelled, paid, collected, or refund-pending orders.
- Whether cancellation during payment submission is a simple cancellation or a reconciliation request.
- Whether the shop-close switch blocks only new orders or also changes to existing orders; retries must still recover existing results.
- What happens when no future pickup slots exist or a booked slot is cancelled.
- How currency, timestamps, phone normalization, and local-time display are represented consistently.

These are normal purchase cases, not enterprise feature requests.

### 22. Medium — The specification is growing faster than the operating model

**References:** goal, internal inventory tabs, agent pipeline, all phases.

The seed catalogue has 266 units across 11 SKU rows. That does not eliminate the need for correctness, but it is a reason to avoid building an unnecessarily general commerce system.

Instruments, Etc, and an all-inventory summary are not necessary to sell the merch. Their integration increases the chance that unrelated editing breaks the shop. A simple sum of unlike inventory categories also needs a stated business purpose.

The multi-agent pipeline is a production arrangement, not a quality guarantee. Copying every binding rule into each prompt can create divergent versions and unnecessary stops over routine decisions.

**Required change:** Keep one versioned authoritative spec, a short unresolved-decision register, and a requirements-to-test map. Allow implementors to choose reversible technical details while escalating policy/money questions. Keep unrelated inventory integration optional unless it already exists and is needed.

Define a realistic operating commitment: who reviews payments, how often, who covers absences, and what happens during semester breaks or leadership change. RM0 hosting does not mean zero staff time.

## Minimum Additional Acceptance Tests

Retain the existing tests, but add or strengthen the following. Tests should assert both buyer-visible behavior and final stock/money records.

| Scenario | Required result |
|---|---|
| Paid and uploaded on day one, reviewed on day six | Explicit reconciliation policy; no silent release contrary to the buyer's payment status. |
| Payment before expiry, upload never completes | Staff can reconcile and either fulfil or refund without losing the payment trail. |
| Crash between order header and line writes | No incomplete order exposes payment instructions or loses reservations; retry/recovery is deterministic. |
| Crash between collection status and stock movement | Exactly one physical deduction; no temporary availability permits another sale of that unit. |
| Adjustment edited, pasted, or processed twice | No duplicate application; accepted log history remains intact. |
| Physical count falls below commitments | Honest shortage recorded; affected sales stop and staff see which orders require action. |
| Duplicate or mismatched bank transaction | Normal paid action is blocked until resolved or deliberately overridden with a recorded reason. |
| Two transfers cover one order | Both recorded, correct total reconciled, no duplicate stock allocation. |
| Partial overpayment refund | Fulfilment allocation remains correct; money returned is recorded separately. |
| Price changes at the final confirmation boundary | Buyer reconfirms the new price; no silently repriced payable order. |
| Same request ID with different cart contents | Conflict, not silent reuse or a second order. |
| Checkout response lost, then shop closes | Retry recovers the existing order rather than losing access or creating another one. |
| Drive upload succeeds, Sheet update fails | Retry avoids duplicate effective submissions; orphan cleanup can find abandoned files. |
| Duplicate SKU lines and varied contact formatting | Quantity caps apply to aggregated SKU quantities; normalized identifiers enforce intended limits. |
| Receiving account changes | Old and new orders retain the correct versioned instructions and reconciliation destination. |
| Slot is edited, cancelled, or passes during review | Buyer and staff receive a defined outcome; no misleading ready-for-pickup promise. |
| Paid state commits but email job does not | Reconciliation creates the missing job without resetting payment. |
| Owner versus ordinary editor, sort and bulk paste | Documented protections and command results behave as promised for the actual accounts used. |
| Expired and uncollected orders reach retention review | Defined treatment of receipts, personal data, tokens, and unresolved money. |
| Restore a backup after later payments/collections | Recovery reconciles later events before reopening, without duplicate email or stock movements. |

## Recommended Sequence

1. **Resolve policy and representation:** payment-review expiry, cancellation, separate financial events, pickup readiness, and applicable customer/privacy terms.
2. **Finish the contract:** complete transition table, data dictionary, staff action controls, price confirmation, and instruction/slot versioning.
3. **Run controlled Phase 0:** use test data, the actual deployment origin, signed-out real phones, and deliberate response loss after a server-side write. Keep it separate from live inventory and real customer records.
4. **Build integrity with the core:** shared locking, durable operation recovery, idempotency, protected staff commands, minimum health reporting, and essential request/upload limits.
5. **Integrate the designed interface:** prove the complete purchase, payment, exception, and pickup journeys against the real backend.
6. **Verify operations and handover:** recovery, cleanup, backups, account changes, staff absence, and successor drills before opening sales.

The decisive question for v3 is: **Can every accepted payment and every physical item be accounted for after a timeout, staff mistake, overdue review, or leadership change?** V2 has the right ingredients, but several rules still produce incompatible answers to that question.
