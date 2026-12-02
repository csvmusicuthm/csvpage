# P0-5E diagnostic deployment · 4 November 2026

- Apps Script: disposable `test csv page` project, existing web-app deployment `AKfycbzaKq7jvXkKwk60a0nH9G9amTQTnHPaoXlMrbMVGC4w9-3KPqfXEEc9XsgAcRhJumQMHQ` updated to Version 3 at 23:28 Malaysia time. Description: `P0-5E-DIAG-01 server-v1; Version 2 plus diagnostic`.
- Project History readback matched Version 3 checkout source to the locally tested candidate. The Version 3 publisher and test hook matched Version 2. The visible manifests showed identical settings. The newer editor-only publisher was restored and independently read back after saving.
- Test GitHub commit: `84f86f9a259fbe2f79307f123a0777baa2fb594e`. The commit was staged and tested in the isolated worktree, then fast-forward pushed to `main` after the server deployment. No changes to the primary worktree were made during rollout.
- Cloudflare Pages: `https://csvtestpage.pages.dev/`. Live `test-runner.js` SHA-256 matched the local diagnostic runner: `5b10ea07b6d6b7fcca94b215b1d4a5498d187c76147f7e467997638bb3c188ef`. Build label: `P0-5E-DIAG-01 runner-v1`.
- Local Case E simulation, checkout differential, and existing runner regression passed before push. Script Properties were not opened or changed. Live hook settings, phone execution, independent Sheet comparison, and platform log scan are pending. P0-6 remains paused.

## 5 November phone sequence

The initial synthetic checkout increased the Sheet from 7 Orders and 14 OrderLines to 8 Orders and 16 OrderLines. The new order has one header and two lines, with two units of each fixture item. The operator supplied this runner evidence:

```text
2026-11-04T18:07:57.357Z P0-5E-DIAG-01 runner-v1 INITIAL_OUTBOUND_CAPTURED
2026-11-04T18:10:08.638Z P0-5E-DIAG-01 runner-v1 OFFLINE_OUTBOUND equal_raw=true equal_normalized=true
2026-11-04T18:10:11.435Z P0-5: FAIL
2026-11-04T18:10:11.437Z FAIL: real offline attempt did not produce a network failure or timeout.
2026-11-04T18:10:11.437Z STOP AND REPORT: envelope, recovery, publisher or credential protection failed. Preserve evidence
```

The independent post-stop Sheet read still showed 8 Orders and 16 OrderLines, with one header and two lines for the diagnostic order. Under the diagnostic abort rule, this sequence did not qualify as genuinely offline and did not consume the one reconnect attempt. No reconnect comparison was reached. Pending evidence: whether a Version 3 Web App doPost began around 02:10:08–02:10:11 Malaysia time, and the connection status displayed by the runner after the stop.

The operator's execution screenshot shows a completed Version 3 Web App `doPost` starting at 02:10:09 Malaysia time and taking 1.545 s. This aligns with the attempted offline dispatch.

A second sequence captured the initial outbound request at 18:14:58.875Z and stopped at 18:15:42.763Z with `FAIL: offline baseline order does not match the committed fixture.` The runner checks that field before dispatch. No offline or reconnect request was sent in this sequence. The Sheet contained 9 Orders and 18 OrderLines after the new initial checkout. The one reconnect attempt remains unused.

The third sequence captured its initial outbound request at 18:17:59.447Z. At 18:19:19.667Z the offline outbound comparison reported both equalities true, and at 18:19:19.701Z the runner reported the handled offline outcome. Reconnect outbound at 18:19:46.843Z reported both equalities true. The independent Sheet check confirmed the referenced original row exists and the counts stayed at 10 Orders and 20 OrderLines, with one header and two lines for this fixture. The approved reconnect attempt was used. Runner confirmation and sanitized Version 3 execution evidence are pending.

Apps Script Executions showed a Version 3 Web App `doPost` starting at 02:19:47 Malaysia time and completing in 3.641 s. The execution had no visible log expansion control and its Cloud logs and Cloud errors menu actions were disabled. Server diagnostic comparison lines and the live platform log scan were therefore unavailable from this view. The phone runner's final confirmation and hook disablement readback remain pending.

The operator supplied the final phone confirmation:

```text
2026-11-04T18:22:07.448Z Case E: PASS real-offline handling and operator-verified idempotent recovery.
2026-11-04T18:22:07.448Z P0-5 Case E: PASS with required observations
```

Case E passed on this controlled run. The earlier duplicate-order failure remains unexplained. The overall P0-5 gate, phone recording reference, and hook disablement readback remain open. P0-6 remains paused.

The operator reported that the test hooks were still enabled after the run and that no phone recording was captured. Shutdown verification is pending. No further phone attempt is authorized by this record.

The operator subsequently confirmed completion of the requested shutdown and readback steps: `ENABLE_TEST_HOOKS=false` and the diagnostic expiry cleared. This is operator-confirmed. The original failure and missing signed-out phone recording remain open for independent review.
