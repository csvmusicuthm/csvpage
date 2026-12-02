# Phase 0 closure plan

**Date:** 8 November 2026, Asia/Kuala_Lumpur.  
**Prepared by:** Codex, following the owner's request to proceed with planning.  
**Status:** Execution authorized by the owner on 8 November. C0 and local C1/C2 remediation completed; retained-record C3 assessment and C4 capture packet prepared. Three-file publication explicitly approved and committed as `beac10bdf3da47b0a8a0ef39aa9e4d7b3a07f92e`; source readback matches. Pages live bytes/headers remain unverified due connectivity/browser availability; phone execution not started. See [execution record](../evidence/phase-0-closure-execution-2026-11-08.md).  
**Gate:** Phase 0 remains CONDITIONAL / INCOMPLETE. Phase 1 remains explicitly unauthorized.

## 1. Authority and intended result

Authority is [handoff-v4.md](../../handoff-v4.md), Sections 0, 4, 5.1, 5.2, 5.5, 5.6, 5.9, 9, 10 and 13, plus [Phase 0 ticket](phase-0-poc.md), Task 0.3 and P0-1 through P0-6. This plan specifies implementation and evidence work; it does not amend the handoff or grant exceptions.

Inputs:

- [Owner-relayed independent review and reconciliation](../evidence/phase-0-evidence.md#8-independent-review-reconciliation--8-november-2026).
- [Codex independent review](../evidence/phase-0-independent-review-2026-11-08.md), findings IR-01 through IR-04.

Intended result: a reviewable final Phase 0 build, complete condition-by-condition evidence, and explicit disposition of historical failures, ready for the independent planning/review session's gate decision under Sections 0 and 9. A local PASS, a published build, a new phone PASS or owner risk acceptance alone is not the Phase 0 gate decision.

Default approach: obtain fresh recording coverage rather than request recording waivers. Preserve all earlier logs, failed rows, files and decisions. Production frontend, business rules, persistent backend schema and later-phase features are outside this plan.

## 2. Work sequence and completion gates

| Work item | Owner | Dependency | Deliverable and exit gate |
|---|---|---|---|
| C0 — Pin implementation baseline | Codex | Execution of plan begins | Known source commit, file comparison and isolated changes; dirty workspace preserved |
| C1 — Correct P0-6 completion tracking | Codex | C0 | IR-01 regression demonstrated before correction; skipped/stale steps cannot award PASS; complete refresh journey succeeds |
| C2 — Require consistent Case E diagnostics | Codex | C0 | IR-03 contradictory-response regressions demonstrated and corrected; consistent recovery still succeeds |
| C3 — Retrospective evidence assessment | Codex; owner for missing history | Existing records | Evidence-backed findings or explicit unknowns for both failures and unattributed order; no inferred resolution |
| C4 — Verify candidate and prepare capture | Codex + phone operator | C1, C2 | Relevant local checks pass; reviewable diff; recording/sign-out method and observation forms ready |
| C5 — Publish and identify final test build | Codex + deployment owner | C4; authorized test publication | Pages SHA/hash verified, Apps Script source/version mapping verified, test environment identity recorded |
| C6 — Recorded phone run | Phone operator; Codex for independent state observations | C5; containment/readiness checks below | Every condition and A–E individually documented, including decisive retry/final-result steps |
| C7 — Reconcile and submit gate evidence | Codex; owner for decisions; independent reviewer for acceptance | C3, C6 | Complete evidence matrix, historical disposition, cleanup status and explicit independent gate verdict |

C3 can be performed without a live retest and does not need to delay reversible local fixes. Unresolved historical issues do block final closure unless appropriately dispositioned. No later-phase implementation is part of C7.

## 3. C0 — Baseline and scope control

The reviewed source reference is `00ed73ab4cfa13388bbb8c593c46d2ef97ec512a`. Before implementation, inspect the actual current repository/remote state and select the baseline explicitly; do not assume that reference is still remote HEAD.

Use an isolated branch/worktree within an allowed workspace when needed. Compare the intended files with the reviewed reference, copy only deliberate changes, and preserve unrelated local modifications. Record the source base and resulting commit. Do not reset the dirty working tree or automatically include untracked evidence/media in a deployment commit.

Expected implementation scope:

- `poc-web/test-runner.js`; minimal unstyled `poc-web/index.html` copy/control adjustments only if needed.
- A focused P0-6 runner regression script and extensions to `docs/evidence/p0-5e-runner-check.cjs`.
- Related evidence/run instructions.

No backend behavior change is currently justified by IR-01 or IR-03. If implementation exposes a backend defect, document it separately before expanding scope. Any policy, money, data-model or Section 5 decision follows the escalation boundary in Section 0.

## 4. C1 — P0-6 completion tracking

Reference: IR-01; ticket P0-6; Sections 4, 5.5, 5.6 and 9.

### Proposed technical approach

Keep machine-observed checks distinct from operator observations. Completion requires both; a final checkbox cannot create missing machine results. Show incomplete substeps explicitly.

Track a small, versioned, test-only run record scoped to the current tab, endpoint, runner revision and fixture. Proposed refresh carrier: `sessionStorage` for non-secret test-progress metadata only. Allowed fields include a non-secret run label, step states, expected ordinary test order ID and timestamps. Never place a token, request ID, raw fragment, checkout payload, contact fields or response body in this progress record.

The existing checkout credential mechanism remains governed by Section 5.5. The storage-disabled test must still block all runner `localStorage` access; test-progress metadata must never supply the request ID or reconstruct the checkout payload. `sessionStorage` is not an alternative credential store. This test continues to prove the specified localStorage-unavailable path, not that every possible browser storage API is unavailable.

After each actual successful step, update its progress marker. On a required reload, validate pending step, run identity and actual navigation type, then perform the read/recovery checks before completing the step. A URL marker alone cannot mark a step complete. Reset or invalidate completion on a different endpoint, fixture, runner revision, explicit new run or relevant failure. Preserve sanitized prior logs externally; a reset must not erase historical failure evidence.

If progress storage is unavailable or invalid, show INCOMPLETE and preserve safe checkout recovery. Do not fabricate previous success or allow final PASS. Do not send a fresh checkout merely to repair missing progress metadata. This is a test-instrumentation limit, not a change to buyer recovery policy.

### Required completion checks

| Check | Basis for completion |
|---|---|
| Initial authenticated fragment read | Actual successful response with expected order identity |
| Authenticated read after real refresh | Pending refresh step, actual reload and a fresh successful authenticated read |
| Missing/tampered credential rejection | Actual expected rejection envelopes |
| Deployed referrer policy | Successful existing header/meta checks |
| Storage-disabled uncertain checkout | Correct lost-response path and independent pre-retry committed-order observation |
| Storage-disabled reload/retry | No localStorage access; same fixture reconstructed from the existing request fragment; retry returns independently observed original order |
| Duplicate/conflict observations | Actual conflict response and operator-entered state observations checked against baseline |
| Outgoing-network observation | Explicit operator confirmation after relevant read/refresh/recovery requests, with sanitized external evidence |
| Final evidence attestation | Explicit recording/log confirmation; cannot substitute for any preceding check |

Count inspection, network observation, recording completeness and signed-out state remain human-observed evidence. Test-progress metadata prevents accidental skipped-step completion; it is not tamper-proof evidence or a replacement for independent review.

### Regression acceptance

Exercise the real runner callbacks with controlled local services. Assert that initial read plus final checkbox cannot pass; omission of each required step blocks PASS; markers alone cannot pass; endpoint/fixture/revision changes and relevant failures invalidate completion; absent/corrupt progress storage fails closed; localStorage methods are never called during the disabled-storage journey; no credential enters progress storage or logs. The complete sequence across modeled reloads must reach PASS. Preserve explicit refresh/retry and conflict-state checks, not just a boolean-helper unit test.

## 5. C2 — Case E diagnostic consistency

Reference: IR-03; diagnostic evidence for Sections 5.5 and 9.

Continue validating diagnostic shape and allowlisting output. For the successful reconnect case require all four comparison booleans to be true and outcome `ORIGINAL_ROW_REUSED`, in addition to the existing returned-order/fixture and count checks. Missing, malformed or contradictory diagnostic data stops the diagnostic sequence using fixed sanitized messages. Do not add automatic retry or create a replacement order after a contradiction.

Extend the real-runner simulation to cover each false boolean and both contradictory allowed outcomes while deliberately keeping returned order identity and counts unchanged. These cases must not produce Case E PASS. Also cover absent/malformed diagnostics, genuine order mismatch, the consistent positive case, and credential-output exclusion. The backend differential test should continue to pass without backend changes.

Client outbound comparisons should be asserted at dispatch as well as logged: an unexpected request-ID change must stop before the altered mutation is sent. If that assertion throws inside the current `post` catch boundary, preserve it as a stop condition rather than misclassifying it as a network outage. Add a regression that checks no changed-ID reconnect request reaches the mocked transport. This is a runner safeguard for the same-request test, not a diagnosis of the historical failure.

## 6. C3 — Historical failures and attribution

| Issue | Investigation boundary | Permitted conclusion |
|---|---|---|
| 4 November Case E | Compare retained client/source/timestamp evidence; inspect immutable Version 2 source read-only if available; assess actual loaded-client provenance and request continuity without exporting credentials | Supported cause with evidence, or cause unresolved. Two different stored request IDs do not establish duplicate handling of one ID |
| 30 October P0-4 | Compare retained execution timing, available error evidence, identities and source/configuration observations | Supported cause with evidence, or cause unresolved. Editor-account folder failures do not establish deployed-account failure |
| Earlier P0-3 same-fixture order | Correlate existing timestamps and operator history for the order recorded as created about 31 seconds before the run | Attribute only with evidence; otherwise retain explicitly unattributed |

Time-box the initial retrospective assessment to approximately 45 minutes, excluding owner availability. This is an efficiency estimate, not a waiver deadline. If evidence is unavailable, produce a short missing-evidence statement and decision packet rather than repeatedly running speculative tests.

Do not redeploy Version 2, replay old receipt attempts, modify failed records, restore compromised secrets, or create new test orders for retrospective attribution under this read-only work item.

If causes remain unknown, the owner decides whether to continue investigation or explicitly accept bounded historical risk. Record any acceptance under Section 13, naming BOTH failures, source uncertainty, retained evidence and follow-up coverage T06, T07, T09, T51 (Section 10), plus receipt error-code logging. No acceptance is prefilled or inferred. The independent reviewer still decides gate completeness. The unattributed order must remain disclosed if attribution is not obtainable.

## 7. C4–C5 — Candidate verification and test readiness

Run the new targeted regression checks and the six existing local scripts listed in the independent review. Review the diff and syntax; verify no production frontend, business rule or backend schema changes. Existing passing results from 8 November are a baseline, not proof of the modified candidate.

Before asking the phone operator to start, have one candidate ready with a concrete source diff, validation output and run instructions. After authorized publication, record the Pages commit and live byte hash, URL/project, and the Apps Script source commit, immutable version, deployment and executing identity. A client-only fix does not require a new Apps Script version: retain verified Version 4 if its deployed source is unchanged, and record separate frontend/backend commits accurately. Publisher editor source must be identified separately from the web-app version.

Readiness requirements for the planned run:

- Verify test Sheet, receipt folder, staging folder, endpoint and no concurrent test writers; take current counts, not historical 13/26 or 12/24 values.
- Confirm containment status using non-secret evidence. Verify revoked-token status and restricted sharing where accessible; do not open/capture settings surfaces that expose secret values. Record any remaining verification limit. Rotation attestations must not silently become independently verified facts.
- Establish a dedicated signed-out, non-incognito phone browser profile that can record. Record device, OS/browser versions and the actual method for verifying absent Google sign-in in that profile. Show the signed-out state before the run and bind it to the same profile/run; a private-mode label alone is insufficient.
- Trial the capture method before sending mutations: frame the test content while excluding address bars, credentials and notifications. Phone video and sanitized desktop observations can be correlated by run label/time. Never export raw HAR, request bodies, storage or Script Properties.
- Prepare operator/state observer roles, sanitized observation forms, recording storage and sufficient device power. Record Malaysia times alongside UTC logs without changing original timestamps.
- Enable only the disposable test hooks required for the active run. Case E requires the existing diagnostic window; it must be valid during that case. Keep values private and record only enabled/expiry-state observations. Disable hooks and clear the diagnostic window when stopped or finished.

Unavailable readiness evidence is recorded as a blocker to starting this planned run, not bypassed by repeating the previous attestations. No production account, customer data or real payment is used.

## 8. C6 — Recorded execution matrix

Recommended order: P0-1, P0-2, P0-2b, P0-3, P0-4, P0-5 A through E, then P0-6. A continuous recording is preferred; labeled segments are acceptable only if all required steps, sign-out continuity and build identity remain traceable. A practical budget is 60–90 minutes plus setup; this is not a promise or time limit on evidence collection.

| Condition | Required capture and independent observation |
|---|---|
| P0-1 | Catalogue response assertions, visible result and runner result |
| P0-2 | Both same-origin PNG and API inline PNG visibly render in the harness; record their individual results |
| P0-2b | Published JPEG visibly renders on this phone; link to original private-staging publication, source/build identity, resize and deployment evidence |
| P0-3 | Initial request/lost response, committed header/expected lines observed before retry, identical-order recovery, post-retry and post-conflict counts, final result |
| P0-4 | Baseline UploadLog/file counts; invalid/missing credential rejection and unchanged counts; one authorized acknowledgment; completed row/file association, integrity and private sharing; final result |
| P0-5 A | Expected business-error envelope and before/after Orders/OrderLines counts |
| P0-5 B | Expected BUSY envelope, same-request retry control, unchanged counts including any retry |
| P0-5 C | Commit-before-retry observation, non-JSON handling, same-order recovery and final state checks; retain its own result even if P0-3 passed |
| P0-5 D | Client handling plus sanitized server exception/time correlation; an arbitrary network error alone is insufficient |
| P0-5 E | Record from baseline creation through physical disconnection, offline request, reconnection, all consistent diagnostic lines, unchanged independent counts and final PASS |
| P0-6 | Both authenticated reads around real refresh, rejected credentials, storage-disabled lost response/reload/retry/conflict, counts and network evidence through final runner result |

For P0-2b, preserve and reuse valid publication evidence with its original build mapping; capture the new phone rendering on the final build. Do not rerun a create-only publisher against the existing asset merely to obtain another clip. If publication evidence itself proves insufficient, a separate scoped synthetic publication must be prepared before that action; do not silently overwrite the existing asset or change approval rules.

P0-6 sanitized network notes record request category, method, allowed host/path category, redirect observations and presence/absence of credentials in query strings and outgoing Referer headers. Cover reads, refresh, recovery and image/redirect requests. Record that credentials were observed in the intended POST body without copying their values. Record exact final runner text/time and recording timecodes.

Do not assume any historical count is still current. Capture actual state around each mutation. On an unknown receipt outcome, stop that attempt and inspect state before any decision about another upload. Retain unexpected failures and follow Section 9/ticket stop rules; do not retry until green, discard failures or mark later unrun conditions as passed. An expected injected failure is successful only when its handling and required observations meet the test.

## 9. C7 — Evidence package and decision boundary

Create a dated run record with per-condition Pages/backend mapping, environment IDs, browser/sign-out method, complete sanitized logs, counts/associations, recording references/timecodes and network notes. Reconcile the central table from actual evidence and keep historical results separate. Update IR finding statuses only to the extent supported: code-fixed/local-verified is distinct from deployed/phone-verified.

Record hook shutdown, diagnostic-window clearing, debug shutdown and credential containment with their actual verification level. Keep unredacted originals private; review copies must exclude credentials and unrelated personal content.

The gate submission must contain:

1. Each condition and P0-5 case supported by the required evidence; no inferred PASS.
2. Explicit disposition of both historical failures and the unattributed-order observation.
3. Owner decisions/Section 13 references for any accepted risk or exception; otherwise mark them unresolved.
4. Independent reviewer identity, date, exact reviewed builds, limitations and verdict under Sections 0 and 9.
5. Explicit phase authorization status. Phase 1 stays blocked until the preceding gate is independently accepted; do not treat this plan or its completion checklist as authorization.

## 10. Decisions reserved to the owner

No decision is required merely to finish planning or to understand this plan. Before dependent actions, obtain only the decisions still missing from the session:

- Disposition of unresolved historical failures after C3 presents the concrete evidence and limits.
- Any recording exception, if the owner chooses to request one instead of supplying coverage; no waiver is the default.
- A policy/data-model/Section 5 change only if an actual implementation finding requires it, under Section 0.

The recommended first execution item is C0 followed by the bounded C1/C2 runner work. This document itself records planning, not completed implementation, publication, phone execution, historical risk acceptance or a gate pass.
