# P0-4 phone retest · 4 November 2026

Status: P0-4 PASS in the phone runner. The operator confirmed the private file association and PNG integrity through the runner. Recording reference pending for the Section 9 gate.

- Pages GitHub HEAD: `667f27158303d6afbf9996bede5ca4783ec8bb03`. Live and local runner SHA-256: `5d8d351037ea21673d130eb4634fa3d88cec776635c36923640a6dfa508b423c`.
- Before and after the rejected requests: 2 UploadLog data rows and 1 private receipt file, verified by read-only Sheet and Drive inspection. The historical 30 October row remained `prepared` with an empty `file_id`.
- After the authorized acknowledgement: 3 UploadLog data rows and 2 private receipt files. New upload `36f3795d-e8e9-4694-b425-a157025499c7` is `completed` and references Drive file `1ICNTBgkOMOyCTWowUnWRc3gBkT5bahXO`. Drive lists that file in the test receipt folder with the upload ID as its name and MIME type `image/png`. File permission metadata lists the owner and a named editor as user grants. The historical row remains `prepared` with an empty `file_id`.

## Sanitized runner log supplied by operator

```text
Phase 0 diagnostics: credentials and raw payloads are excluded.
2026-11-04T14:19:02.754Z RUN 1: P0-4 (retain earlier log entries).
2026-11-04T14:19:02.757Z P0-4: PENDING EVIDENCE
2026-11-04T14:19:49.335Z PASS: invalid upload token rejected. No-file evidence pending.
2026-11-04T14:19:51.240Z PASS: missing upload token rejected. No-file evidence pending
2026-11-04T14:22:36.034Z PASS: authorized dummy receipt acknowledgement. Private file association evidence pending
2026-11-04T14:30:26.884Z PASS: operator verified unauthorized zero writes and authorized private file association.
2026-11-04T14:30:26.885Z P0-4: PASS
```
