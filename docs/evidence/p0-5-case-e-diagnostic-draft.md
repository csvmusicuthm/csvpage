# P0-5 Case E diagnostic draft

Review only. Scope is one fresh synthetic Case E attempt on the disposable test deployment after separate approval to deploy and run. Preserve the failed run and its two orders.

## Checkpoints

1. In `offlineCase`, capture the initial checkout's request ID in memory. At the `post` serialization boundary, compare the outbound ID for the offline and reconnect calls against that baseline. The runner displays only the fixed step label and match result. Keep the baseline out of storage, URLs, and logs.
2. On reconnect only, include the original synthetic order ID as a diagnostic lookup reference in the POST body. Gate server inspection on the disposable test hook setting and a valid test-order ID. Use the Orders rows already loaded under the checkout lock to find that original order. Compare its stored request ID with the parsed request ID and record whether normal request-ID lookup found that same row. If the reference is absent or no baseline row is found, treat the diagnostic evidence as unavailable. Keep the diagnostic outside canonical checkout input and the response envelope.
3. Capture the fixed outcome of normal lookup, either original row reused or new row written. If a new row is written, use a read-only Sheet check to compare its persisted request ID to the original in memory. Record only equality and the row-count delta.

The server diagnostic writes fixed labels and booleans to execution logs. It emits no request IDs, order IDs, hashes, tokens, contact fields, request bodies, or URL fragments. It adds no response fields, ledger columns, or order behavior changes.

## How to interpret the result

| Evidence | What to inspect next |
| --- | --- |
| Runner reports an outbound mismatch | Client state and request construction before serialization |
| Runner reports a match and the server sees a different ID from the original stored row | Original checkout correlation and the boundary between runner serialization and server parsing |
| Server sees a matching ID and normal lookup misses the original row | Versioned checkout lookup and the Sheet values loaded under lock |
| Server reuses the original row but the runner reports a different order | Response construction and response correlation |
| All checks match and the counts stay fixed | The new attempt passed. The earlier divergence remains unexplained. |

## Acceptance before deployment

- Exercise the real runner with a stubbed transport and verify that it detects a changed outbound ID and exposes only the fixed match result.
- Exercise server-side cases for original row found, original row missing, ID mismatch, and test hooks disabled. Confirm that diagnostic logging leaves checkout results and row counts identical to the corresponding undiagnosed calls.
- Check captured output for request identifiers, order identifiers, tokens, and raw inputs. Only fixed labels and booleans are permitted.
- Confirm the phone and server use the reviewed diagnostic versions and agree on the before-and-after Sheet totals. Stop after one reconnect attempt and preserve the result. Disable test hooks when testing pauses or finishes.

Applicable requirements are Sections 5.5, 5.6, and 9 of the handoff. The draft leaves P0-6 paused pending the P0-5 result.
