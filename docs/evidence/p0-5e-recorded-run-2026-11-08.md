# Case E response diagnostic run · 8 November 2026

Case E passed on the current build, supported by the supplied recording, authenticated server diagnostics, and independent Sheet counts. Google sign-out is operator-attested. Hook shutdown is operator-confirmed. Formal P0-5 closure awaits disposition of sign-out evidence and the original Version 2 divergence. P0-6 remains paused pending the owner's direction.

## Recording review and shutdown

The operator confirmed completion of the requested hook disablement and expiry clearing before supplying the recording. This is operator-confirmed, without independent property readback.

Recording supplied locally: `D:/User/Download/WhatsApp Video 2026-11-08 at 17.37.39.mp4`. Duration 88.025167 s, 378 × 850, no audio stream. SHA-256 `6d3fb672deaa14a362e1047a356138b36cd3b362fdc705db3c313f7d0aaf3ae3`.

Visual review used frames sampled once per second across the clip and a full-resolution final-log frame. It shows the baseline 12/24/1/2, airplane mode activation, Wi-Fi appearing disabled, the offline attempt, the recovery controls, restored cellular connectivity, reconnect recovery, entry of the unchanged final counts, and the final server-v2 comparisons and Case E PASS matching the supplied log. The clip begins after initial checkout creation. It does not independently establish Google sign-out or show the separate failed-webpage connectivity check. The ending view is horizontally clipped, so the complete text log above remains the readable reference.

Personal notification previews appear during connectivity changes, and the browser address bar briefly appears near the end. Redact those areas before sharing a review copy. Preserve the original file. No complete request credential or token was identified in the sampled frames, but this sampling is not a frame-by-frame privacy certification.

The recording supplies evidence for this particular Case E pass. Independent review must still address the original failure and the remaining Phase 0 gate requirements.

## Updated independent review

The owner relayed Claude's revised verdict that Case E is closable as a pass for this build, with decisions open on sign-out evidence and the original failure. This review does not itself constitute owner risk acceptance or permission for another live test.

Environment references already exist in Section 2 of `phase-0-evidence.md`. The test Sheet ID is `1J4OFtOuXoWQeQSTqpKQGFaGmweGxV1dpWpFqOR5uhHM`, receipt folder `1-vv_tcc2pZdZSil080KeVA90-u-qFXVi`, and staging folder `1PVWxjmLa9nrRgX__GuCj0jFZjSvrLWTl`. Cloudflare project is `csvtestpage` at `https://csvtestpage.pages.dev/`. The central file's Pages deployment UUID belongs to the older deployment and must not be presented as the current commit's deployment UUID. The current runner's commit and live byte hash are verified above.

P0-6 is the fragment security and refresh recovery test implemented by `fragmentTest` in the runner. It covers authenticated reads after refresh, rejected missing/tampered credentials, inspected outgoing requests, and checkout refresh recovery with localStorage disabled. Its completion does not close the entire Phase 0 gate.

The owner authorized proceeding to P0-6 with P0-5 closure conditions still open. This lifts the project pause on P0-6 only. It is not acceptance of the original failure, sign-out attestation disposition, or the Phase 0 gate.

Read-only comparison against runner commit `667f271` shows that the original Case E captured a local request ID and reused it for initial, offline, and reconnect calls. The new runner adds comparisons and authorization for diagnostic responses and changes the synthetic fixture and refresh behavior. The reviewed Case D function sends a catalogue test hook and records its result. This source comparison does not explain the original divergence or establish a Case D interaction defect.

## Build and independent inspection

- Pages commit: `00ed73ab4cfa13388bbb8c593c46d2ef97ec512a`.
- Live runner SHA-256 verified before the attempt: `3806f7f2e5005292832a6a1cbcbe23ceebfe8c5ba481192785af81bd7c104da6`.
- Apps Script Version 4 on the existing disposable deployment, as recorded in `p0-5e-response-deployment-2026-11-06.md`.
- Independent Sheet reads before and after reconnect showed 12 Orders and 24 OrderLines, including one header and two lines for the fresh fixture. The fixture contains TEST-BAG qty 2 and TEST-PIN qty 2.
- The authenticated server response established that its loaded row set contained the reference row, ordinary lookup found that original row, both raw and normalized request-ID comparisons matched, and the original row was reused.
- The offline result was handled at 09:34:03.003Z and the reconnect dispatch occurred at 09:34:19.319Z, about 16.3 s later. This is dispatch timing from the runner, not an independent measurement of how long all network interfaces were disabled.

## Sanitized phone log

```text
Phase 0 diagnostics: credentials and raw payloads are excluded.
2026-11-08T09:31:56.529Z RUN 1: P0-5 (retain earlier log entries).
2026-11-08T09:31:56.531Z P0-5: PENDING EVIDENCE
2026-11-08T09:32:00.991Z P0-5E-DIAG-01 runner-v2 INITIAL_OUTBOUND_CAPTURED
2026-11-08T09:34:02.922Z P0-5E-DIAG-01 runner-v2 OFFLINE_OUTBOUND equal_raw=true equal_normalized=true
2026-11-08T09:34:03.003Z Case E: unknown offline outcome handled; the same checkout credential is preserved.
2026-11-08T09:34:19.319Z P0-5E-DIAG-01 runner-v2 RECONNECT_OUTBOUND equal_raw=true equal_normalized=true
2026-11-08T09:34:23.225Z P0-5E-DIAG-01 server-v2 reference_row_loaded=true
2026-11-08T09:34:23.226Z P0-5E-DIAG-01 server-v2 lookup_found_original=true
2026-11-08T09:34:23.227Z P0-5E-DIAG-01 server-v2 equal_raw=true
2026-11-08T09:34:23.227Z P0-5E-DIAG-01 server-v2 equal_normalized=true
2026-11-08T09:34:23.228Z P0-5E-DIAG-01 server-v2 ORIGINAL_ROW_REUSED
2026-11-08T09:35:18.159Z Case E: PASS real-offline handling and operator-verified idempotent recovery.
2026-11-08T09:35:18.159Z P0-5 Case E: PASS with required observations
```
