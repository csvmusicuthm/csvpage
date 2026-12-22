# W0 Feasibility Runbook (v4.2)

**Rules:** test deployment and test Sheet only; no production change; no real receipts or buyer data. Record each result separately; one failed item must not stop the others (v4 §9 Phase 0 rule). Output is a one-page decision record per item (pass/fail, evidence, decision).
**Not run yet:** this runbook was prepared from the plan; it needs the test Cloudflare project and test Apps Script/Sheet to execute. The Cloudflare behaviours below are assumptions to verify, not confirmed facts.

## W0.1 Cloudflare Access on `pages.dev`
- **Goal:** protect `/admin` and `/api/admin/*` on the Pages hostname with Access (email one-time PIN, committee allowlist).
- **Steps:** create a Zero Trust self-hosted application for the hostname and paths; add an allow policy for two test emails; try an unlisted email; check whether `/api/admin/*` is covered as well as `/admin`; check preview versus production hostnames.
- **Pass:** unauthenticated and unlisted requests never reach the Function; listed emails do.
- **Fail path:** record exactly what Access cannot cover, then run W0.3.

## W0.2 JWT verification in Pages Functions
- **Steps:** read the `Cf-Access-Jwt-Assertion` header; fetch the team JWKS from `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`; verify the signature (RS256 via WebCrypto), `iss`, `aud` (the Access application tag) and `exp`; cache the keys and refetch on an unknown `kid`; take the verified email claim as the admin identity and map it to an `admin_id` allowlist (decide where the allowlist lives: Config tab, KV, or Pages secret).
- **Negative tests:** no header; altered payload; wrong `aud`; expired token; token from another Access app. All must return an error and no data.
- **GAS call:** the Function forwards `{proxy_secret, admin_id, op, payload}` in the **POST JSON body**; GAS returns HTTP 200 with `{ok:false, error:{code:"UNAUTHORIZED_PROXY"}}` when the secret is missing or wrong (direct call test included).
- **Pass:** all negative cases rejected; valid call reaches GAS; GAS rejects a direct call.

## W0.3 Custom-auth fallback (run only if W0.1 fails)
- PBKDF2 hash/verify inside the free CPU limit (measure at the chosen iteration count); KV lockout (test "slows down" under parallel requests, since KV is eventually consistent); hashes stored where editors cannot read; HttpOnly, Secure, SameSite=Strict cookie plus CSRF check.
- **Pass:** hashing fits the CPU limit; lockout slows repeated failures per account; a second account on the same IP is unaffected.

## W0.4 Receipt fetch: images and PDFs
- **Steps:** test Drive folder with a JPG, PNG and PDF at 1 MB, mid-size and the **maximum size allowed by the Config cap**; GAS returns the bytes (base64 in the JSON envelope) to the Function; Function returns them with `Cache-Control: no-store`; check large PDFs for timeouts and response limits.
- **Pass:** all sizes up to the Config cap retrieve reliably; the unauthenticated request fails; nothing is cached; if a size fails, record the safe cap.

## W0.5 `/admin` CSP and PDF display
- **Policy under test:** `default-src 'self'; img-src 'self' data: blob:; frame-src 'self' blob:` (or `object-src` variant); no inline script or style.
- **Steps:** display images via blob URLs; display PDFs via a blob in an iframe/object; also test "open in new tab" and "download" with `Content-Disposition: attachment`. **Test on a real iPhone (Safari) and an Android phone**, since iOS iframe handling of PDFs can show only the first page or fail.
- **Pass:** an approved method works on both phones for both file types; record the chosen method and exact CSP.

## W0.6 `admin_command` feasibility
- **Steps:** an authenticated call writes a CommandLog row (`command_id, payload_json, payload_hash, submitted_at, admin_id, source=admin`) and processes it once under the lock. Commands to prove on the test Sheet: `publish` (Sync Store Now), `adjust_stock` (reason + signed StockLedger delta), `pause`/`resume` (cannot clear `integrity`). Replay with the same `command_id` must be a no-op; a double-click must apply once; results return as `applied | rejected + message`.
- **Pass:** all three behave idempotently; every action is attributable to an `admin_id`.

## W0.7 Cloudflare free-tier limits
- Record current free-tier limits for Pages Functions requests/day, CPU time per request, and KV reads/writes per day (only if W0.3 is used). Compare with expected committee usage (2–5 admins, a few hundred actions/day at most).

## Decision record template (one per item)
`Item | Result (pass/fail/partial) | Evidence (screenshots, HAR, logs, IDs) | Decision | Impact on W2A/W2B`

## Implementation notes carried into W2A/W2B (from the 7 Dec approval; no plan revision needed)
1. **Sync Store Now (`publish`) goes through `admin_command` from W2A**, so there is one write path from day one. Consequence: the minimal `admin_command` core (CommandLog write, once-only processing, result return) lands in W2A with `publish` as its first command; W2B adds the rest. The W2A gate therefore includes a **T72 subset (publish via `admin_command`)**, and W2B's T72 covers the remaining commands.
2. **T72 verification in W2B also covers:** `adjust_stock` (reason required, signed StockLedger delta, live Available updates) and `pause`/`resume` (cannot clear `integrity`), in addition to `confirm_payment` parity, `mark_reviewed` clearing `staff_backlog`, and the refused-confirm message when no payment is recorded.
3. **Bundle notes** (variant pricing rule and same-item slot picker) are in `CONTRACT_AMENDMENT_v4.2-W1_Bundles.md`.

## Prompt for Antigravity (copy as is)
> You are executing W0 of v4.2 for csv-store. Read `W0 Feasibility Runbook.md`, `CSV Store v4.2 Plan v1.1.md` and `handoff-v4.md` §4, §5.6, §5.11–5.13 first. Work only in the test Cloudflare Pages project and the test Apps Script/Sheet; do not touch production. Run items W0.1–W0.7 independently; if one fails, record it and continue. For each item produce the decision record with evidence (HAR/curl logs, screenshots, deployment/commit/version IDs, Sheet IDs, and a phone recording for W0.5). Do not change policy, money handling, the data model or any v4 section-5 rule; stop and escalate if a result requires it. Report results to the planning session (Claude) when all items are done.
