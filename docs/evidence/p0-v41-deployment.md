# Phase 0 v4.1 candidate — deployment and remaining evidence

**Latest stop — P0-PUB-03, 29 October 2026 11:17:03 +08:00:** staging configuration passed, then GITHUB_NOT_CONFIGURED stopped before any Drive/GitHub calls. In this Apps Script project's Script Properties, owner must save GITHUB_REPO=`FubDuck88/csvtestpage` and a nonempty private replacement GITHUB_TOKEN. Do not capture either secret or settings. No publication retry before correction confirmation. Both image routes remain untested.

**Latest stop — P0-PUB-02, 29 October 2026 11:13:09 +08:00:** corrected dummy approval passed, then configuration/STAGING_NOT_SEPARATE stopped before Drive/GitHub. Owner must correct TEST_PHOTO_STAGING_FOLDER_ID to `1PVWxjmLa9nrRgX__GuCj0jFZjSvrLWTl`, distinct from receipt folder, and confirm remaining GitHub configuration privately. No retry until correction confirmed. Both image routes remain untested. Hooks are enabled for ongoing test setup; disable if pausing and at final cleanup.

**Current stop — P0-PUB-01, 29 October 2026 11:09:13 +08:00:** publisher returned configuration/DUMMY_NOT_APPROVED before any Drive or GitHub work. Verify the dummy ID and lowercase approval property privately; disable hooks while paused. Do not repeat publication until corrected. Route 1 has not been exercised, so Route 2 is not activated. Preserve the failed invocation and use a new label for the next attempt.

**Containment confirmed — 29 October 2026, recorded 10:45:04 +08:00:** the owner confirmed replacing the test server secret and setting `ENABLE_TEST_HOOKS=false`. Do not inspect or capture Script Properties to verify the replacement. P0-SEC-01 remains recorded as FAIL; this confirmation permits preparation to resume but does not pass any gate. Hooks remain disabled until a controlled run resumes. No secret value belongs in chat or evidence.

Current setup: Git-connected Pages is live at https://csvtestpage.pages.dev/, deployment `cf101b84-79df-4f58-860d-d6e0f1715d67`, source `1590bf29f22467548b2b1b9d9d6704c5991b8bce`; public bytes and actual headers passed verification at 2026-10-29 03:16:25 +08:00. Three Apps Script JavaScript files are saved and verified, but /exec is NOT updated. Google saved the manifest timezone as Asia/Singapore after Asia/Kuala_Lumpur entry; retain this discrepancy for review. Private staging folder `1PVWxjmLa9nrRgX__GuCj0jFZjSvrLWTl` and approved synthetic JPEG `1If8ZrRzDNB-V2BZEKhwEhXfDB0gd_mtf` are created and private. Publisher properties/PAT are not configured and publication is NOT RUN. Historical setup instructions below describe the candidate workflow; these current observations supersede their earlier missing-access statements.

Authority: `handoff-v4.md`, Sections 0, 4, 5.7, 5.9, 9 and 11, plus the user's planning decision dated 28 October 2026. Production frontend and data model are unchanged. This is a local candidate, not a deployed or passed gate.

## Files and configuration

**Current next action:** owner authorization is complete. Manage deployments confirms Version 2 (29 October 2026, 10:50), verified 10:52:52 +08:00, with the existing deployment ID and /exec URL. Configure publisher properties privately before the controlled test run. Do not read or capture Script Properties. Test hooks remain owner-confirmed disabled; no publisher or new phone test has run.

Apps Script editor files: `apps-script/Code.js`, `TestHooks.js`, **`PhotoPublisher.js`**, and `appsscript.json`. The manifest retains Sheets/Drive scopes and adds `https://www.googleapis.com/auth/script.external_request`. Reauthorize as the disposable test deployer, then deploy a new version of the existing anonymous web app. Record Script ID, version, deployment ID and source commit separately; a saved editor change does not update `/exec`.

Keep the existing test Sheet, private receipt folder, `server_secret`, and `TEST_MAX_UPLOAD_BYTES` settings. Remove the obsolete `TEST_IMAGE_URL` property. No public-image-folder setting is used. Do not change any historical Drive sharing permission as part of this work.

Additional publisher Script Properties:

| Property | Value to configure privately |
|---|---|
| ENABLE_TEST_HOOKS | `true` only during disposable Phase 0 execution; set `false` after the run |
| TEST_PHOTO_STAGING_FOLDER_ID | `1PVWxjmLa9nrRgX__GuCj0jFZjSvrLWTl` — separate private staging folder |
| TEST_DUMMY_JPEG_FILE_ID | `1If8ZrRzDNB-V2BZEKhwEhXfDB0gd_mtf` — staged synthetic JPEG |
| TEST_DUMMY_JPEG_APPROVED | `true` only after the operator verifies it is the approved synthetic fixture |
| GITHUB_REPO | `FubDuck88/csvtestpage` |
| GITHUB_TOKEN | Fine-grained PAT: **one repository, Contents read/write only, expiry at most 30 days**; enter directly in Script Properties, never chat/source/evidence |

The 1600 × 900 dummy source is `p0-dummy-source.jpg` beside this guide (44,728 bytes). Upload it only to the separate **Restricted** staging folder; set the file ID above after upload. Do not reuse the receipt or the historical public Drive image. The publisher checks folder/file sharing, parent folder, approval property, JPEG dimensions, and the 2,500,000-byte source cap. These are disposable fixture safeguards, not the production Photos approval model.

## GitHub → Pages setup

The existing `csv-test-page-1.pages.dev` deployment was manually uploaded. GitHub source is now at https://github.com/FubDuck88/csvtestpage, main commit `1590bf29f22467548b2b1b9d9d6704c5991b8bce`. Pages Git wiring has **not** been established. Use a disposable Git-connected Pages project and repository; do not assume the manual-upload project redeploys after GitHub commits.

Publish the candidate source commit to that test repository. Pages settings for Route 1: framework **None**, repository root, build command **`exit 0`**, output **`poc-web`**, deploy the repository's default branch. The Contents API creates the photo on the default branch. Record the Pages deployment ID and exact commit SHA. Publish only `poc-web`, never Apps Script files or evidence. `p0-v41-pages.zip` can test the static harness separately, but uploading that ZIP does not prove P0-2b.

After deployment run `node docs/evidence/p0-deployment-check.cjs https://<test-project>.pages.dev/`. It compares actual public bytes and records actual security headers in a timestamped JSON file. Required image directive: `img-src 'self' data:`. Connections allow only same-origin checks and `script.google.com` / `script.googleusercontent.com`. No Google image hosts. A local `_headers` file is not deployment evidence.

## Execution order and stops

Use new label **P0-IMG-03** for the first v4.1 image run. Keep P0-IMG-01 FAIL and P0-IMG-02 history. Record +08:00 times, device/OS/browser, explicit Google signed-out verification and sanitized phone video. The page's current results table is not durable evidence; retain its complete log before navigating/reloading. It deliberately never stores credentials or raw bodies in evidence.

1. Button 1 records P0-1 separately, then attempts both P0-2 images even if a catalogue-field assertion fails. Confirm both blue/gold patterns visibly render on the signed-out phone. The API's `test_png_data_url` is a synthetic catalogue-response fixture for Section 9; it is not a payment QR or a production contract change.
2. Run **`publishPhase0DummyPhoto` in the Apps Script editor**, not from the page or a public API. It calls `publishPhotoToRepo(fileId)`. Capture only its constructed evidence result. It first fetches the authenticated `w1200` Drive thumbnail; browser Drive embedding is never attempted. OAuth is not forwarded to content redirects. JPEG width must be 1200, with the expected aspect ratio. A GitHub Contents PUT creates `poc-web/photos/<file_id>-1200.jpg`; existing files are never blindly overwritten.
3. If thumbnail Route 1 fails, retain the returned stage/code and **prepare Route 2 next**, before retrying: commit the size-capped original and configure a Pages build resize. Route 2 is **not implemented or activated in this first candidate**, because no real Route 1 attempt has occurred. No Pages build has been changed. A GitHub failure/unknown commit outcome stops publication; inspect the repo before any repeat. If both authorized routes fail, stop and report. No alternate architecture is authorized.
4. On the phone use the **separate P0-2b action**, entering only the returned relative photo path, commit SHA and `acknowledged_at`. It polls same-origin HEAD for at most five minutes, then loads a plain image and checks width. Record the observed time from commit acknowledgement to first HEAD 200 (an upper bound if polling started late), dimensions, byte size, route, deployment ID and visible phone result. The browser never receives the PAT or calls the publisher.
5. Run Buttons 2–5 per the original ticket/evidence form for P0-3, P0-4, P0-5 A–E and P0-6. Inspect Sheet counts before retry. Use physical offline mode for E. The five envelope cases must all complete their observations before P0-5 becomes PASS. P0-6's final confirmation requires the recording/log to prove both refresh journeys and credential-free network observations.
6. Ordinary assertion/image failures leave later conditions available. Unexpected envelope/recovery failure, publisher failure or credential leakage stops the run. Pending operator inspection is not PASS. Do not use reloading to erase a stop or bypass an unresolved checkout/upload.
7. After evidence collection **set ENABLE_TEST_HOOKS=false**, revoke the test PAT in GitHub, remove GITHUB_TOKEN from Script Properties, and record both times and revocation confirmation without values. Neither action has been completed by this candidate.

## Validation and known limits

- `node docs/evidence/p0-3-onward-local-check.cjs`: 19 existing backend/client checks passed.
- `node docs/evidence/p0-v41-runner-check.cjs`: ordinary-failure continuation, fatal unreadable-envelope handling and the bounded upload deadline passed. The original runner failed the continuation assertion before the edit.
- `node docs/evidence/p0-v41-publisher-check.cjs`: six grouped checks passed, covering safe publication boundaries, approval/privacy guards, redirects, invalid thumbnail results, commit failure/unknown outcome, and static/inline PNG consistency.
- The receipt request deadline is 60 seconds; other API requests remain 15 seconds. The previous live upload took 23.041 seconds from prepared row to completed state and exceeded its old 15-second deadline. This reversible client adjustment requires a new live acknowledgement test; upload idempotency/reconciliation remain deferred.
- The revised harness initialized in the local app browser. This does not prove Pages headers, anonymous Google transport, real phone rendering, OAuth thumbnail availability, GitHub access or deployment latency.
- No new live order/upload/publisher mutations were made while access is pending. The previous completed PNG was not retried. No PAT was created; hooks have not been disabled because live Script Properties access is unavailable.

API references checked for this implementation: [Apps Script URL Fetch](https://developers.google.com/apps-script/reference/url-fetch/url-fetch-app) (scope, explicit redirect handling, bounded fetch timeout) and [GitHub Contents API](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents) (base64 PUT, Contents write permission, 201 create response). The requested Drive thumbnail route remains an empirical Phase 0 test, not an asserted supported public image API.
