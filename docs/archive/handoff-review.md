# Independent Review: Club Merch Online Shop Handoff

**Reviewed:** 27 October 2026  
**Source:** [handoff.md](D:/User/Download/handoff.md)  
**Scope:** Review of the proposed plan, not an audit of an implemented shop.

## Verdict

This is a useful brief, but I would not approve it as a build-ready specification. It describes the normal purchase flow reasonably well, but leaves several money, stock, and recovery rules undefined. A developer could satisfy the entire checklist and still deliver a shop that mishandles paid orders.

The handoff was treated as a proposal. Its “do not re-litigate” and “next session’s job” statements do not constrain this independent review.

The scope is sensible: existing stock, campus pickup, no shipping, no customer accounts. The main weakness is the assumption that a custom shop with manual payment verification will need very little administration.

## Findings

### 1. Critical: the expiry rule can punish someone who already paid

The system knows whether the treasurer has **confirmed** payment, not whether payment happened.

Example: a buyer pays at hour 47; the treasurer checks at hour 50. The system has already released the stock, potentially selling it to someone else.

Add a `payment_submitted` state, a defined review window, and a late-payment resolution process. Receipt submission should flag an order for review without being treated as proof of payment. That review state also needs a deadline so a fake upload cannot hold stock indefinitely.

### 2. Critical: stock has no unambiguous accounting model

What does `stock_total` mean?

- Original stock received?
- Units physically held now?
- Units remaining after paid sales?

The plan says stock is “committed” on payment but does not define which figures change. Paid goods still physically exist until collection.

Choose a clear rule, such as:

```text
available = physical stock − unpaid reservations − paid, uncollected allocations
```

Then define what happens on payment, expiry, collection, cancellation, damage, and refund. Otherwise a plausible implementation will subtract twice—or put sold units back on sale.

### 3. Critical: the Sheet-editing promise conflicts with the write restrictions

“The Apps Script must be the only thing that writes to the Sheet” contradicts staff changing stock, prices, and payment checkboxes.

Replace that with an explicit distinction:

- Staff edit designated input cells.
- The script controls order records, calculated balances, and transition results.
- Protected columns cannot be casually overwritten.

Stock corrections should be recorded as adjustments with a reason, rather than allowing someone to overwrite an unexplained balance.

### 4. Critical: locking order creation is insufficient

Payment confirmation, expiry, cancellation, and inventory adjustments can also change availability. They must follow the same concurrency rules.

A particularly dangerous race is expiry and payment confirmation happening together. Also, a script lock does not stop a person editing a cell, and it does not undo partially completed writes after an error. Specify shared locking, valid state changes, and recovery after partial failure. Google describes LockService as coordinating script execution, not providing database transactions. [LockService documentation](https://developers.google.com/apps-script/reference/lock/lock-service)

### 5. Critical: repeated checkout requests can create duplicate orders

A phone connection drops after the server creates an order. The buyer sees no confirmation and taps again. Now two orders reserve stock.

Each checkout attempt needs a reusable request identifier so retrying returns the original order. This is separate from preventing two buyers from buying the last unit.

Receipt uploads and payment processing also need protection against repeated requests.

### 6. Critical: a receipt screenshot is not payment verification

The treasurer must reconcile against money actually received. Screenshots can be duplicated, altered, or attached to the wrong order.

The payment log needs, at minimum, received amount, transaction reference, payment time, verification time, and the associated order. It must flag the same transaction being used twice.

Define how staff handle underpayment, overpayment, duplicate payments, missing references, and transfers from someone other than the buyer.

### 7. High: “the QR with the exact total” is ambiguous

Displaying an amount beside a static QR does not mean the banking app receives that amount automatically. Static DuitNow QR flows generally require the buyer to enter it. [UOB’s DuitNow QR explanation](https://www.uob.com.my/business/transact/payments/duitnow-qr.page)

The specification should explicitly state whether amount and reference are manually entered. Test the actual receiving QR and representative banking apps; do not assume every app provides the same reference workflow.

Also show the expected recipient name so buyers understand why a club purchase is payable to an individual.

### 8. High: the mobile payment journey is incomplete

Most customers will see the QR on the same phone they use for banking. The plan assumes they can scan it.

Specify a tested same-phone route, such as saving the QR and importing it where the banking app supports that. Provide copyable amount/reference and an alternative instruction when that route is unavailable.

More importantly, buyers must be able to return after switching apps, refreshing, or closing the page. A secure order-resume link should restore payment instructions, upload, and status without requiring an account.

### 9. High: the browser/backend connection is an assumption, not a validated design

A `text/plain` POST can avoid preflight, but that alone does not establish that the browser can read the response. Apps Script Content Service also redirects its responses. [MDN CORS documentation](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS), [Google Content Service documentation](https://developers.google.com/apps-script/guides/content)

Before building the full interface, prove this exact deployment works from the real Pages origin, while signed out:

- Read products.
- Submit an order and read its ID.
- Upload a receipt and read the result.
- Recover after a failed request.

This is a verification gate, not a claim that the architecture cannot work.

### 10. High: the public endpoint needs a security contract

“No secrets in the frontend” is necessary but insufficient.

The server must calculate prices and totals, validate positive whole-number quantities, reject inactive/internal products, validate pickup slots, and reject all buyer attempts to change payment or collection status.

A predictable order number must not authorize access to an order or receipt upload. Use a separate unguessable access token.

Also define limits on order quantities, repeated reservations, and upload volume. Otherwise someone can reserve the entire catalogue or consume the account’s storage and execution capacity.

### 11. High: “only expose Merch” could still leak internal information

Merch includes `holder(s)`, which buyers do not need.

Return an explicit allowlist of public fields rather than serializing the tab. Excluding 理事服 must apply to both catalogue output **and direct order submissions**, even when someone supplies its ID manually.

Treat buyer text safely when writing it into Sheets and rendering it in pages or emails, including values that could be interpreted as spreadsheet formulas.

### 12. High: receipt storage has no privacy or lifecycle rules

Receipts may contain names, banking details, and transaction identifiers.

Specify private Drive permissions, allowed formats, file-size limits, replacement rules, and a retention/deletion policy. An order-resume link should not expose internal receipt files.

Explain why name, WhatsApp, and email are all required. They may be justified, but every collected field adds handling obligations and support work. Include a short customer-facing explanation of how their information is used and whom to contact.

### 13. High: “exactly one email” promises more than the design supports

There is an awkward failure case: the email sends successfully, then the script crashes before recording that it sent. A retry can send a duplicate. Recording success before sending creates the opposite risk: no email.

Use a durable email queue with attempts, timestamps, errors, and manual recovery. Define how uncertain delivery is handled; “no duplicate emails from ordinary checkbox re-edits” is a realistic acceptance criterion.

An ordinary simple `onEdit` trigger also cannot send email requiring authorization. An installable trigger can, but runs under its creator’s account; script/API edits do not themselves fire it. [Simple triggers](https://developers.google.com/apps-script/guides/triggers), [Installable triggers](https://developers.google.com/apps-script/guides/triggers/installable)

### 14. High: the order model only covers successful sales

Missing cases include cancellation, rejected payment evidence, refunds, missed pickup, damaged goods, size exchanges, and partial collection.

You do not need automated workflows for all of them. You do need documented policies and a safe way for staff to record exceptions.

For simplicity, the club could prohibit partial collection initially. But that needs to be a decision, not something a developer discovers later.

### 15. High: distributed stock does not guarantee pickup availability

Knowing that five shirts exist across three holders does not establish that they will be at the pickup location.

Choose between centralizing stock before sale or assigning responsibility for moving sold items to pickup. Define when goods must arrive and who checks the count.

Pickup slots also need actual dates, local time, booking cutoffs, and cancellation/rescheduling rules. A buyer should not book a slot before payment can reasonably be checked.

### 16. High: three tabs can become three conflicting versions of an order

Orders, Payments, and Handover need to be linked by immutable order IDs, never row position.

Sorting one tab must not make a checkbox apply to a different buyer. Define which fields are authoritative and make the other tabs controlled views or action surfaces.

Similarly, distinguish a product ID from a variant/SKU ID. Each size needs a stable unique identifier.

Historical order lines must preserve purchased quantity, unit price, and description. Editing tomorrow’s price must not rewrite yesterday’s order.

### 17. High: “shared club email” is not a complete succession plan

Club ownership is the right objective. Shared credentials alone do not provide reliable accountability or recovery.

The handover must cover source-code ownership, deployment access, Apps Script trigger ownership, recovery methods, two-factor authentication, backups, and removal of outgoing members’ access.

The receiving bank account is another succession dependency. Changing the QR affects new orders, while old outstanding orders may still contain the previous treasurer’s payment instructions.

### 18. Medium: “Sheet only, never code” needs a boundary

Routine operation can plausibly be Sheet-only. Repairing a broken deployment, expired authorization, or changed integration cannot be guaranteed to be.

Identify who handles technical failures after the original builder leaves. Give staff a visible health panel showing failed emails, overdue payment reviews, stock discrepancies, and the last successful expiry run.

Current consumer Apps Script limits include 100 email recipients per day and 90 minutes of daily trigger runtime. These are operational constraints, not just implementation footnotes. Limits can change. [Google’s quota documentation](https://developers.google.com/apps-script/guides/services/quotas)

### 19. Medium: catalogue maintenance and shop quality are underspecified

One `image_url` does not explain product galleries, model photos, variant photos, or how a successor publishes new images using only the Sheet.

Shirts need measurements and fit guidance. All products need enough detail to avoid preventable questions and exchanges.

“Looks good at 380px” is subjective and narrow. Specify readable bilingual errors, touch targets, keyboard access, contrast, image loading, empty states, unavailable-stock messages, and checkout recovery. Dark mode is much less important than a dependable payment flow.

### 20. High: placeholders need a hard separation from live sales

Unknown prices must not silently become RM0. Missing stock must not mean unlimited stock.

The shop should default to closed, and checkout should remain disabled until prices, counted stock, payment details, approval, and pickup arrangements are complete. A closed shop should still let existing buyers access order status and support.

Also define how quickly configuration changes take effect: a cached catalogue is acceptable; accepting orders after staff close the shop is not.

## Missing Acceptance Tests

The acceptance checklist needs failure scenarios, particularly:

- [ ] Payment submitted before expiry but reviewed afterward.
- [ ] Payment confirmation and expiry running simultaneously.
- [ ] Checkout retried after the original response is lost.
- [ ] Price changed while an item is in someone’s cart.
- [ ] A multi-item order where one item becomes unavailable.
- [ ] Direct attempts to order internal stock or alter totals.
- [ ] Receipt upload failing after money has been transferred.
- [ ] Email delivery failing after payment is recorded.
- [ ] Staff sorting tabs, pasting multiple cells, or correcting stock.
- [ ] A successor operating the system without the original builder.

## Recommended Next Steps

Keep the narrow shop scope, but revise the transaction rules before commissioning the full build. First settle stock accounting, payment-review deadlines, exception policies, and ownership. Then prove one complete purchase on a real phone against the deployed backend.

The most consequential acceptance test is this: **a buyer pays, something fails, and the next committee can resolve it from the Sheet without losing the money trail or selling the same item twice.**
