# P0-2 targeted investigation — P0-IMG-02

Authority: `handoff-v4.md` Sections 0, 4, 9 and 13; explicit user request dated 28 October 2026, Asia/Kuala_Lumpur. No architecture, backend, business policy, data model or production frontend change. Only the unstyled Phase 0 harness and evidence were changed.

Time box began 00:47:11 +08:00; deadline 01:47:11 +08:00. Status: IMAGE PROBING STOPPED; updated deployment verified. The user identified the supplied partial log as phone incognito: form a loaded in both attribute modes. Personal Gmail ownership and Anyone-with-link Viewer sharing are user-confirmed. Separate desktop incognito, complete b/c phone results, visible rendering, signed-out verification method and exact browser network evidence remain pending. Prior image failure remains recorded. No image-delivery fallback was implemented.

The conversation resumed after an operator update and “continue.” A later clock check returned 08:54:16 +08:00, after the original deadline; no fresh time box was explicitly set. Further image probing was stopped. The deployed main-harness catalogue check logged 08:53:22 +08:00 and is retained below as a later observation, not represented as occurring inside the original 60-minute window.

## Fixture and sharing

- User-supplied public dummy image ID: `1259GeH12g6sQB9zj4O4ZZuPlCMPg7o34`.
- Drive metadata reported `mime_type=image/jpeg`, `shared=true`, `permissions=null`, `source_visibility_status=access_not_verified`. The user subsequently confirmed “Anyone with the link: Viewer” in response to the explicit sharing-dialog question. This is operator-confirmed sharing, not an independently retrieved permission record. Owner email/account type was not exposed by the connector. No sharing settings changed.
- Image owner account: Personal Gmail, explicitly confirmed by the user. No university/Workspace owner restriction was reported.
- Anonymous curl uses no Cookie, Authorization or Referer header. This establishes an unauthenticated HTTP probe, not an incognito or phone run.
- The available app browser is not incognito. Its Google sign-in state is unverified. Automatic approval review blocked an attempted sign-in-state check because it redirected to a private account page; no private account content was read. Do not count app-browser observations as signed-out evidence.

## Harness preparation

- Existing catalogue `<img>` had no `crossorigin` attribute. All six new probe images likewise omit it completely, including no empty attribute.
- `poc-web/_headers` now includes `https://drive.google.com`, `https://*.googleusercontent.com`, and `https://drive.usercontent.google.com` in `img-src`.
- `poc-web/image-probe.html` and `image-probe.js` run forms a/b/c sequentially, each once with the image `referrerpolicy` omitted and once with `referrerpolicy="no-referrer"`. Page-level no-referrer remains active for both modes. No stronger referer header is forced.
- Logs record load/error/15-second timeout, natural dimensions, attribute absence, and CSP violation events. Image errors do not expose an HTTP status or Chromium network code. The displayed request URL/currentSrc must never be described as the final redirect URL.
- Image-only failures no longer halt unrelated P0-3–P0-6 buttons, as explicitly authorized. Other gate failures still halt. No gate status is silently changed to PASS.
- Test package: `docs/evidence/p0-targeted-pages.zip`; files at archive root. The user deployed it to a new test origin, `https://csv-test-page-1.pages.dev/`. The probe and actual response security headers were verified there. No git remote/deployment tooling was configured in this checkout. Deployed SHA/version identity remains pending.

## curl -IL observations

Run: `./docs/evidence/p0-2-headers.ps1 -FileId 1259GeH12g6sQB9zj4O4ZZuPlCMPg7o34`.

Captured 00:51:03–05 +08:00. Headers are allowlisted at capture; cookies and Google request identifiers are not retained. See `p0-2-curl-headers.txt` for complete retained output. Initial sandbox connectivity failures were retried with reviewed network access; they are not Google image failures.

| Form | Input URL | Redirect chain | Final URL | Final status | Content-Type |
|---|---|---|---|---:|---|
| a | `https://lh3.googleusercontent.com/d/1259GeH12g6sQB9zj4O4ZZuPlCMPg7o34=w1000` | No redirect | Same as input | 200 | image/jpeg |
| b | `https://drive.google.com/thumbnail?id=1259GeH12g6sQB9zj4O4ZZuPlCMPg7o34&sz=w1000` | 302 → 200 | `https://lh3.googleusercontent.com/d/1259GeH12g6sQB9zj4O4ZZuPlCMPg7o34=w1000` | 200 | image/jpeg |
| c | `https://drive.google.com/uc?export=view&id=1259GeH12g6sQB9zj4O4ZZuPlCMPg7o34` | 303 → 200 | `https://drive.usercontent.google.com/download?id=1259GeH12g6sQB9zj4O4ZZuPlCMPg7o34&export=view` | 200 | image/jpeg |

All exits were 0. Form c's final response included `Cross-Origin-Resource-Policy: same-site`; a and b did not emit that header in this capture. All three final responses emitted `Access-Control-Allow-Origin: *`. These are observed headers, not proof of plain-image browser acceptance.

Supplementary GET comparison at approximately 00:52 +08:00 used no credentials, discarded image bodies, and sent `Sec-Fetch-Dest: image`, `Sec-Fetch-Mode: no-cors`, `Sec-Fetch-Site: cross-site`. Forms a/b ended at the same URLs with 200 image/jpeg. Form c instead returned **403 text/html; charset=utf-8** at the original drive.google.com/uc URL, without a redirect. See `p0-2-curl-get.txt`. This is an HTTP-client observation; do not substitute it for a browser DevTools error.

## Local app-browser observations — supplementary only

Origin: `http://127.0.0.1:8787/image-probe.html`, served using the exact local `_headers` policy. First run 00:51:29–31 +08:00. No API calls or mutations. Referrer mode did not change outcomes.

| Form | Image referrerpolicy | Load event / dimensions | Observed error evidence | Browser final URL/status/type |
|---|---|---|---|---|
| a | omitted | LOAD, 1000 × 524 | No CSP event for this image | Not exposed by connected browser tool; see separate curl observations |
| a | no-referrer | LOAD, 1000 × 524 | No CSP event for this image | Not exposed |
| b | omitted | ERROR, 0 × 0 | `securitypolicyviolation`: effectiveDirective `img-src`, disposition `enforce`, blockedURI equals form-b input | Not exposed |
| b | no-referrer | ERROR, 0 × 0 | Same CSP event fields | Not exposed |
| c | omitted | ERROR, 0 × 0 | Generic image error; exact Chromium network error unavailable | Not exposed |
| c | no-referrer | ERROR, 0 × 0 | Generic image error; exact Chromium network error unavailable | Not exposed |

The connected browser's error/warning log API returned an empty list. That does **not** establish a clean console: two CSP events were observed. No `ERR_BLOCKED_BY_ORB`, browser 403/429, or other exact network code is asserted without DevTools evidence. CSP diagnosis remains open despite all requested hosts being present in the local policy.

A repeat at 00:53:58–59 +08:00 produced the same six outcomes. The additional `originalPolicy` field confirms the CSP events refer to the updated policy with all three requested hosts. Its `statusCode=200` is the violation event's document status, **not** proof that the blocked image returned 200. Full sanitized events: `p0-2-app-browser-log.txt`; screenshot: `p0-2-app-browser.png`.

At 00:56:24 +08:00, the actual updated catalogue harness called the supplied test endpoint from localhost. It displayed a readable HTTP-200 JSON result and both synthetic catalogue items, then the expected image failure. Buttons 2, 3, 4 and 5 were each verified enabled afterward. See `p0-image-failure-continuation.txt` and `p0-image-failure-continuation.png`. This verifies the requested image-failure isolation in the real page; it is not a Pages-origin signed-out phone gate.

Syntax checks passed for both JavaScript files, and the 19 P0-3–P0-6 local checks passed again after the edits. `p0-targeted-sha256.json` records hashes of the five harness files and upload archive. These working-tree hashes do not replace required deployed commit/version evidence.

## Required signed-out runs

A deployment check after local testing still returned the old main harness at `/image-probe.html` (Pages fallback), not the new probe. Do not treat HTTP 200 at this path alone as deployment verification; the heading must say “P0-2 plain image investigation.”

**Subsequent deployment:** the user provided `https://csv-test-page-1.pages.dev/`. At approximately 01:07 +08:00, `curl -IL` of `/image-probe.html` returned 308 to `/image-probe`, then 200 `text/html; charset=utf-8`. Both responses included the updated CSP, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff`. Browser inspection confirmed the correct probe heading and six-case controls. The actual policy was:

```text
default-src 'self'; script-src 'self'; connect-src 'self' https://script.google.com https://script.googleusercontent.com; img-src 'self' data: https://drive.google.com https://*.googleusercontent.com https://drive.usercontent.google.com; style-src 'self' 'unsafe-inline';
```

The deployed app-browser run at 01:07:33–34 +08:00 repeated the local results: a LOAD in both modes, b img-src CSP events in both modes, c generic image errors in both modes; no crossorigin attributes. The connected console-log API again returned an empty list despite recorded CSP events. Exact retained events: `p0-2-deployed-app-browser-log.txt`; screenshot: `p0-2-deployed-app-browser.png`. This is still not signed-out incognito or phone evidence.

An optional deployed-file byte-comparison script was prepared as `p0-deployment-check.cjs`, but its execution was blocked because automatic approval review could not complete after hitting a usage limit. The tool explicitly classified this as a review failure, not an unsafe-action determination. No comparison output or source-byte identity is claimed; no alternate execution was attempted.

### Partial operator log received

At 01:09:30–32 +08:00, the user supplied the following partial run. Device, signed-out status, visible-render confirmation and the remaining b/c output were requested. Do not classify it as phone or incognito until those details arrive.

```text
No checks run.
2026-10-27T17:09:30.950Z BEGIN: plain img, no crossorigin; page-level no-referrer remains active.
2026-10-27T17:09:30.953Z START a / attribute omitted https://lh3.googleusercontent.com/d/1259GeH12g6sQB9zj4O4ZZuPlCMPg7o34=w1000
2026-10-27T17:09:31.871Z a / attribute omitted: LOAD; natural dimensions 1000 x 524; crossorigin absent=true
2026-10-27T17:09:31.871Z START a / no-referrer https://lh3.googleusercontent.com/d/1259GeH12g6sQB9zj4O4ZZuPlCMPg7o34=w1000
2026-10-27T17:09:31.872Z a / no-referrer: LOAD; natural dimensions 1000 x 524; crossorigin absent=true
2026-10-27T17:09:31.872Z START b / attribute omitted https://drive.google.com/thumbnail?id=1259GeH12g6sQB9zj4O4ZZuPlCMPg7o34&sz=w1000
2026-10-27T17:09:32.357Z b / attribu…
```

The last line was already truncated in the user's message; no missing result has been reconstructed. The user subsequently identified this run as **phone incognito**. Thus form a has operator-supplied phone load-event evidence in both attribute modes (1000 × 524), not merely desktop evidence. Phone model/browser, explicit visible-render confirmation, signed-out verification method, b/c results, browser redirect/status/type details and recording remain unsupplied. Incognito alone is not independent proof of signed-out Google state. No further image requests were made to obtain this clarification.

### Later independent catalogue/continuation observation

The actual updated main harness at `https://csv-test-page-1.pages.dev/` successfully read the catalogue from the supplied test API, displayed the two synthetic items, then logged the image failure at `2026-10-28T00:53:22.611Z` (08:53:22 +08:00). Buttons 2–5 remained enabled. See `p0-new-origin-catalogue-log.txt` and `p0-new-origin-catalogue.png`. This is supplementary app-browser evidence, not signed-out phone evidence, and it occurred after the original investigation deadline.

A metadata-only search of connected Drive did not identify the disposable test Sheet. No unrelated spreadsheet contents were read. The test Sheet and private receipt-folder links were requested so P0-3/P0-4 can obtain independent row/file observations; no live checkout or upload was initiated without that evidence path.

Use the verified new deployment at `https://csv-test-page-1.pages.dev/image-probe` without a query string or fragment. Confirm the actual response CSP contains all three requested hosts. Open DevTools Console and Network, preserve logs and disable cache. Enter only the fixture ID and run all six checks. Verify the visible image as well as the load event.

Repeat in (1) a signed-out incognito browser and (2) a signed-out real phone, using phone remote inspection for exact network errors. Record model/OS/browser, signed-out verification method, connection type, time, sanitized video reference and deployment identity. Do not export raw API captures, account cookies or credential-bearing fragments.

| Form / referrerpolicy | Incognito load | Incognito exact error / final URL / status / type | Phone load | Phone exact error / final URL / status / type |
|---|---|---|---|---|
| a / omitted | Separate desktop run PENDING | PENDING | LOAD, 1000 × 524; user identifies phone incognito | Exact browser network evidence PENDING |
| a / no-referrer | Separate desktop run PENDING | PENDING | LOAD, 1000 × 524; user identifies phone incognito | Exact browser network evidence PENDING |
| b / omitted | PENDING | PENDING | PENDING | PENDING |
| b / no-referrer | PENDING | PENDING | PENDING | PENDING |
| c / omitted | PENDING | PENDING | PENDING | PENDING |
| c / no-referrer | PENDING | PENDING | PENDING | PENDING |

For successful requests, record “no error” only after checking the console/network. For failures, copy the exact observed distinction (`ERR_BLOCKED_BY_ORB`, CSP violation, 403, 429, etc.). Record each browser's actual final URL separately from curl HEAD results. Confirm no CSP violation only if actually observed.

If none loads on the signed-out phone, STOP image investigation and report to planning for its Section 13 fallback decision. An unavailable phone run is **not** equivalent to all three failing. P0-3–P0-6 continuation is documented separately in `p0-3-onward-targeted.md`; Phase 0 and later phase gates remain unpassed.
