# P0-5 Case E failure · 4 November 2026

Case D completion was reported by the operator. Case E detected the offline outcome, then failed its order identity assertion on reconnect. P0-5 remains failed.

```text
2026-11-04T14:51:03.186Z Case E: unknown offline outcome handled; the same checkout credential is preserved.
2026-11-04T14:51:58.268Z P0-5: FAIL
2026-11-04T14:51:58.268Z FAIL: offline recovery returned a different order.
2026-11-04T14:51:58.268Z STOP AND REPORT: envelope, recovery, publisher or credential protection failed. Preserve evidence.
```

Read-only Sheet verification found 6 Orders and 12 OrderLines before disconnect, and 7 Orders and 14 OrderLines after the failure. The original test order was created at 14:47:44.518Z and the additional order at 14:51:53.328Z. The two rows have distinct request IDs and matching checkout fingerprints. Each order has one header and the same two synthetic lines. Request credentials were excluded.

The operator supplied an Apps Script Executions screenshot showing Version 2, `doPost`, Web App, started 4 November at 22:51:51 Malaysia time (14:51:51Z), 4.205 s displayed, status Running at capture. The additional Sheet write at 14:51:53.328Z falls within the displayed execution window. The screenshot establishes timing correlation. The execution's terminal status and the source of the distinct request ID remain unconfirmed. No phone recording was available for this run. No rerun or ledger cleanup was performed.

The refreshed Executions screenshot shows the 22:51:51 entry completed in 4.379 s. The adjacent older Version 2 Web App `doPost` started at 22:47:43 and completed in 3.398 s, consistent with the original order write. The screenshot shows no other entry between the two. It does not include request bodies or establish where the changed request ID originated.

A local VM probe ran the runner's real `offlineCase` and `post` with simulated UI inputs and a stubbed network. It compared the serialized initial, offline, and reconnect request IDs in memory. All three matched and Case E passed when the stub returned the original order. Returning a different order reproduced the reported stop. This verifies the runner logic under simulation and does not establish what the phone sent or what Version 2 stored during the live run.

The recorded Version 2 deployment description names commit `1590bf29f224`, and the prior evidence records editor source readback before deployment. The commit has no diff against the current local `Code.js` or `TestHooks.js`. Its `doPost` parses the POST body, and checkout uses the supplied `request_id` for both lookup and the new Orders row. This comparison uses the recorded deployment source reference. The immutable Google version was not independently fetched.
