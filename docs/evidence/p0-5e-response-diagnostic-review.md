# Case E response diagnostic for review

Prepared locally on 6 November 2026. Deployment and the phone sequence remain pending approval.

## Response change

Successful checkout responses can include `data.p05e` while the existing test hook is exactly enabled and its UTC expiry is valid and in the future. The reconnect request supplies the original test order's existing access token in `_p05e_token`. The parser strips both that field and `_p05e_reference` before canonicalization and all checkout hashes.

The server authenticates the reference against the original test order using the existing HMAC token and constant-time comparison. Only the authenticated caller receives the diagnostic. Missing rows, wrong tokens, missing or invalid references, expired or disabled hooks, and diagnostic exceptions produce no diagnostic response field. Diagnostic collection adds no writes.

The response contains the fixed version `server-v2`, four booleans (`reference_row_loaded`, `lookup_found_original`, `equal_raw`, `equal_normalized`), and the fixed outcome `ORIGINAL_ROW_REUSED`, `OTHER_ROW_REUSED`, or `NEW_ROW_WRITTEN`. It contains no request ID, reference order ID, hash, token, contact field, or free-form exception text.

The runner labels itself `runner-v2`, prints only the explicitly validated fields, and reports `DIAGNOSTIC_UNAVAILABLE` for missing or malformed diagnostic data. A successful order recovery without this evidence stops the diagnostic sequence. Definitive checkout errors retain their ordinary envelopes and leave diagnostic evidence unavailable.

## Local checks

- Checkout differential passed for create, replay, and conflict. Original checkout response fields, hash inputs, Orders, OrderLines, and TransitionLog contents matched across enabled/disabled and present/absent diagnostic cases, excluding the approved additional response field.
- Server checks passed for unauthorized and absent credentials, missing/invalid reference, disabled hooks, invalid/expired expiry, mismatch, normalization-only difference, and caught exceptions.
- Runner simulation passed for normal recovery, changed outbound ID, case-only difference, malformed server data, and exact fixture-ID/token scans of simulated display and console output.
- Existing runner regression, syntax checks, and changed-file whitespace checks passed.

These are simulated checks. Live response readback, platform output inspection, independent Sheet comparison, hook shutdown readback, and the signed-out phone recording remain pending.

## Rollout and retest

Deploy server before runner, record the immutable version and commit, and verify deployed source and live runner bytes. Preserve the editor-only publisher during the server snapshot procedure. Open the short diagnostic window only when the phone operator is ready. The existing phone tab uses runner-v1 and cannot display this new response evidence.

An approved runner-v2 attempt needs a fresh baseline and fixture, a recording through offline handling and reconnect recovery, the server-v2 fixed lines, and independent Sheet counts. A pass still does not explain or close the original divergence. P0-6 remains paused.
