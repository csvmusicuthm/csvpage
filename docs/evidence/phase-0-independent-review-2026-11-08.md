# Phase 0 independent implementation and evidence review

**Reviewer:** Codex, current implementation session.  
**Review date:** 8 November 2026, Asia/Kuala_Lumpur.  
**Verdict:** CONDITIONAL / INCOMPLETE. Phase 0 is not passed; Phase 1 is not authorized.  
**Status:** Findings documented at the owner's request. No remediation plan or implementation is approved by this document.

## 1. Scope, authority and independence

This is Codex's own source inspection, local verification and assessment of the retained evidence. It is separate from the owner-relayed Claude verdict recorded in [central evidence Section 8](phase-0-evidence.md#8-independent-review-reconciliation--8-november-2026). It is not a substitute for the independent planning/review-session gate acceptance assigned by handoff Section 0.

Authoritative specification: [handoff-v4.md](../../handoff-v4.md), Sections 0, 4, 5.1, 5.2, 5.5, 5.6, 5.9 and 9. Execution/evidence contract: [Phase 0 ticket](../phases/phase-0-poc.md), Task 0.3 and P0-1 through P0-6. Findings below distinguish observed behavior, evidence interpretation and reviewer assessment; they do not amend those rules.

Reviewed source:

- `apps-script/Code.js` and `apps-script/TestHooks.js`.
- `poc-web/test-runner.js` and `poc-web/_headers`.
- `apps-script/PhotoPublisher.js` and `scripts/build-photos.cjs`.
- Existing local check scripts and the central/deployment/phone/failure records referenced below.

No fresh live phone tests, Google deployment readback, Sheet/Drive inspection, credential verification or video review occurred during this review. Historical live observations are taken from retained records, not claimed as newly witnessed.

## 2. Reviewed build identity

| Check | Result | Limit |
|---|---|---|
| Commit reference | `00ed73ab4cfa13388bbb8c593c46d2ef97ec512a` resolves locally | Not a new remote HEAD or deployment check |
| Source comparison | `git diff 00ed73ab4cfa13388bbb8c593c46d2ef97ec512a -- apps-script/Code.js apps-script/TestHooks.js poc-web/test-runner.js` returned no diff | Applies to these three files only; not the whole dirty workspace |
| Local runner SHA-256 | `3806f7f2e5005292832a6a1cbcbe23ceebfe8c5ba481192785af81bd7c104da6` | Matches the hash in the 8 November run record; live bytes were not fetched again |
| Runner syntax | `node --check poc-web/test-runner.js` passed | Syntax only |
| Apps Script Version 4 | Prior immutable-source readback is documented in [deployment record](p0-5e-response-deployment-2026-11-06.md) | Relied on retained evidence; not independently fetched in this review |
| Apps Script Version 2 | Exact immutable source remains unverified | Intended commit descriptions do not establish exact deployed source |

## 3. Findings

### IR-01 — P0-6 completion is not enforced by the runner

**Classification:** Confirmed local runner/evidence weakness. Open.  
**Reference:** `poc-web/test-runner.js`, `fragmentTest`, reviewed lines 623–665; especially the final confirmation at lines 661–664. Ticket P0-6; handoff Section 9.

The final `Record complete P0-6 evidence` action checks an operator checkbox and then calls `record('P0-6', 'PASS')`. It does not verify completion of the authenticated refresh, storage-disabled checkout recovery, or the separate outgoing-network confirmation action. The refresh branch logs success when its conditions are met, but does not gate that final action.

**Local reproduction performed:** Execute the real `fragmentTest` and final callback in a Node VM with synthetic API/header responses, a navigation type of `navigate`, and the final checkbox modeled as checked. Do not invoke the refresh, storage-disabled recovery, or network confirmation callbacks. The final result was `PASS`.

Sanitized probe output:

```json
{
  "scenario": "Initial authenticated read then final checkbox; no refresh, retry, storage-disabled recovery or network confirmation",
  "result": "PASS",
  "limitation": "Synthetic local UI probe; checkbox modeled as checked, read API/header checks stubbed"
}
```

The probe ran in memory and was not saved as a regression-test file. It demonstrates control-flow behavior, not a live browser or network result.

**Implication:** The final P0-6 PASS line is an operator attestation rather than independent proof of the complete journey. This does not establish that the operator skipped steps: the [8 November P0-6 record](p0-6-phone-2026-11-08.md) contains separate logs and Sheet observations supporting substantial execution. Those observations retain their value; the runner label must not substitute for them.

### IR-02 — Case E's historical failure does not establish duplicate handling of one request ID

**Classification:** Evidence interpretation; unresolved cause. Open.  
**Reference:** [4 November Case E failure](p0-5-case-e-failure-2026-11-04.md); `apps-script/Code.js`, `createOrder_`, reviewed lines 268 onward. Handoff Section 5.5.

The retained Sheet inspection reports two distinct request IDs with matching checkout fingerprints. Counts grew from 6 Orders / 12 OrderLines to 7 / 14, and the runner reported a different recovered order. The recovery journey failed, but these observations do not demonstrate that the server created two orders for the same request ID.

The reviewed source looks up the supplied request ID and compares the fingerprint of the existing order. Matching carts alone are not sufficient evidence of a violation of the Section 5.5 request-ID contract.

**Unresolved:** Where request identity changed, including whether the loaded client, browser state, deployed source or another cause accounts for it. No specific cause is established here. The absence of immutable Version 2 source limits retrospective attribution.

The [8 November Case E run](p0-5e-recorded-run-2026-11-08.md) supports successful recovery for that run. The runner/backend build and synthetic fixture changed between the failed and successful runs. A later pass therefore does not establish that the original cause was found or fixed. This finding neither dismisses the historical failure nor grants risk acceptance.

### IR-03 — Case E diagnostic acceptance validates shape, not agreement

**Classification:** Confirmed by source inspection; no new live failure observed. Open.  
**Reference:** `poc-web/test-runner.js`, `showOfflineDiagnostic`, reviewed lines 509–520, and reconnect handling at lines 565–573. Related to the evidence supporting handoff Sections 5.5 and 9; diagnostic checks themselves are test instrumentation.

`showOfflineDiagnostic()` checks the version label, boolean field types and membership of the outcome in an allowlist. It returns true for a structurally valid diagnostic even when comparison fields are false or the outcome is `OTHER_ROW_REUSED` / `NEW_ROW_WRITTEN`.

The reconnect handler separately checks returned order identity; the later confirmation checks operator-entered counts. These are real protections. However, the diagnostic acceptance check does not reject contradictory diagnostic values when those separate checks pass.

**Implication:** A structurally valid diagnostic is not equivalent to a consistent successful diagnostic. The existing simulation checks cover normal recovery, altered outbound identity and malformed diagnostic output, but do not establish rejection of every internally contradictory, well-typed diagnostic response.

The retained 8 November response had consistent comparison values and `ORIGINAL_ROW_REUSED`. This weakness does not invalidate that particular recorded result. No additional full-flow contradictory-response reproduction was performed in this review.

### IR-04 — Evidence collection weakens reproducibility and acceptance confidence

**Classification:** Process/evidence assessment. Open.  
**Reference:** [central evidence](phase-0-evidence.md), [P0-6 run](p0-6-phone-2026-11-08.md), [Case E run](p0-5e-recorded-run-2026-11-08.md), and [Version 4 deployment/containment record](p0-5e-response-deployment-2026-11-06.md). Handoff Section 0 rule 3 and Section 9; ticket Task 0.3.

Build identities, browser sessions, state observations and recordings are spread across historical records. Some recordings omit decisive recovery steps; some PASS labels depend on manual confirmation. Credential exposure incidents and unresolved independent containment verification add uncertainty to the capture process.

The central reconciliation improves discoverability but cannot supply missing observations. No incident root cause, revocation, sign-out state or recording gap is declared resolved by this review.

## 4. Positive implementation evidence and limits

Source inspection and local tests support the following Phase 0 mechanisms:

| Mechanism | Evidence | Specification reference |
|---|---|---|
| Checkout commit and recovery | Lines precede the header; same-ID replay recovers the order; changed fingerprint rejects without writes in local tests | Sections 5.1 and 5.5 |
| Receipt authorization and sequencing | Invalid credentials produce no artifacts in local tests; prepared UploadLog precedes Drive work; Drive write is outside the lock; source revalidates state with fresh time afterward | Sections 5.2, 5.6 and 5.9 |
| Transport and credentials | Reviewed client sends API credentials in the body and distinguishes readable envelopes from unknown outcomes | Section 4 |
| Photo publication | Publisher checks constrain the test asset/path; local boundary tests and image-resize test pass | Sections 5.9 and 9 |

No new reproducible backend defect was found in these reviewed paths. This is a scoped observation, not proof of production readiness, real concurrency correctness, complete crash recovery, receipt retry idempotency, or all later-phase requirements. Existing fixture limitations remain in central evidence Section 5.

## 5. Local verification executed

All six existing check scripts completed with exit code 0 during the review. They use local mocks or local image processing; they do not establish the signed-out phone gate.

| Command | Observed result |
|---|---|
| `node docs/evidence/p0-3-onward-local-check.cjs` | 19 local checks passed: checkout, receipt sequencing, hooks, transport outcomes, authenticated reads and fragment reconstruction |
| `node docs/evidence/p0-v41-runner-check.cjs` | Upload deadline, allowed continuation after ordinary failure, and stop on unreadable envelope passed |
| `node docs/evidence/p0-v41-publisher-check.cjs` | 7 local publisher/image checks passed |
| `node docs/evidence/p0-5e-checkout-differential.cjs` | Case E server differential for create, replay and conflict passed |
| `node docs/evidence/p0-5e-runner-check.cjs` | Simulated recovery, changed outbound ID, stop behavior and fixture-identifier output scan passed |
| `node docs/evidence/p0-route2-build-check.cjs` | Resize passed: 44,728-byte source to 25,385-byte JPEG at 1200 × 675; invalid/oversized inputs rejected |

The additional in-memory IR-01 probe intentionally demonstrated premature PASS. Its result is a review finding, not a passing acceptance test. The six existing scripts passing does not refute that finding.

## 6. Disposition at documentation time

- Technical assessment: credible working Phase 0 architecture with meaningful implementation evidence; no basis found here for restarting the architecture.
- Gate assessment: CONDITIONAL / INCOMPLETE. Phase 0 is not passed and Phase 1 remains unauthorized.
- IR-01 through IR-04 remain open. No runner/backend fixes were made during review or documentation.
- The 30 October P0-4 failure and 4 November Case E failure remain unresolved. No owner exception or risk acceptance is recorded here.
- Planning, prioritization, remediation design and live retest instructions are deferred at the owner's request. Recommendations in the preceding conversation are not converted into approved tasks by this document.
- Documentation changes are limited to this review and links from the central evidence/status records. No specification, business rule, data model, production frontend, live deployment or credential was changed.

## 7. Subsequent planning reference

On 8 November the owner subsequently requested planning. See the [Phase 0 closure plan](../phases/phase-0-closure-plan-2026-11-08.md). Section 6 above preserves the documentation-time disposition; the planning deferral has now ended. No finding is closed and no implementation or gate acceptance is implied by the plan.

## 8. Subsequent execution — 8 November 2026

The owner subsequently instructed execution. [Closure execution record](phase-0-closure-execution-2026-11-08.md) documents IR-01 and IR-03 corrections and real-runner regressions. Their status is **code corrected / locally verified; deployment and phone verification pending**. IR-02 remains unresolved, and IR-04 evidence work remains open. Historical review-time findings and observations above are preserved. Publication was rejected by automatic approval review pending explicit destination/payload authorization. No independent gate acceptance or Phase 1 authorization is implied.


**Approved publication continuation � 8 November 2026:** Owner approved the scoped upload. Commit [`beac10bdf3da47b0a8a0ef39aa9e4d7b3a07f92e`](https://github.com/FubDuck88/csvtestpage/commit/beac10bdf3da47b0a8a0ef39aa9e4d7b3a07f92e) is on test repository main; all three exact source readbacks match. Pages live bytes/headers remain unverified due CLI connectivity and browser-session failures; empty GitHub statuses do not prove deployment. Expected live runner LF SHA-256: `e9f3dae65865116f54b5b663a25cbb688b00d6353ca97b5eb5033df0b0225190`. Apps Script unchanged. Phone execution, historical disposition and independent gate acceptance remain pending; Phase 1 stays blocked. See the closure execution record for full publication details.
