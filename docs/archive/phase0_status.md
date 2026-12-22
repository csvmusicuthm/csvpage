# CSV Music Club Store — Phase 0 Status Report & Technical Audit (v2)
# CSV Music Club Store — Phase 0 Status Report & Technical Audit (v3)

**Date:** 3 November 2026  
**Author:** Technical Coordinator & Project Manager (Gemini)  
**Target Implementation Agent:** Codex  
**Authoritative Specifications:** `handoff-v4.md` (Sections 0, 4, 5, 9, 10), `AGENTS.md`  
**Remote Disposable Test Repository:** `https://github.com/FubDuck88/csvtestpage`

---

## 1. Current Verified Project Status (Corrected)
## 1. Current Verified Project Status (Post-Deployment Update)

| Component / Artifact | Current State | Verification Evidence & Authority |
|---|---|---|
| **Local Git State** | Branch: `master`<br>Commit: `8f55738` (*"Prepare Phase 0 v4.1 image and publisher candidate"*).<br>Working tree: Uncommitted modifications in 5 files (preserved). | `git status`, `git log -n 1`. |
| **Remote GitHub (`origin/main`)** | **HEAD: `7707002`** (*"P0-2b publish approved synthetic JPEG"*).<br>Preceding commit: `e2e35d8` (*"Prepare Phase 0 Route 2 original-photo publishing and capped Pages resize"*).<br>Initial commits: `1590bf2`, `925cb01`. | Verified via `git fetch origin` and `git log origin/main -n 4 --oneline`. |
| **Cloudflare Pages Deployment** | Live at `https://csvtestpage.pages.dev/`.<br>**Automatically deployed from `origin/main` HEAD (`7707002`)**.<br>• `poc-web/test-runner.js`: `SHA256: 6fa57c7331e7376889bb80427042582906ccf0ba32fc6bc758ac1de12a296eab` (matches remote `origin/main`).<br>• `poc-web/photos/1If8ZrRzDNB-V2BZEKhwEhXfDB0gd_mtf-1200.jpg`: HTTP 200 OK verified live via curl. | Verified via live HTTP/HTTPS probes to `csvtestpage.pages.dev`. |
| **Local Git State** | Branch: `master`<br>Commit: `8f55738` (*"Prepare Phase 0 v4.1 image and publisher candidate"*).<br>Working tree: Uncommitted modifications in dirty tree preserved without disruption. | `git status`, `git log -n 1`. |
| **Remote GitHub (`origin/main`)** | **HEAD: `667f271`** (*"fix(poc-web): safely log allowlisted error codes on unexpected error envelope"*).<br>Preceding commits: `7707002` (P0-2b dummy photo), `e2e35d8` (Route 2 publisher), `1590bf2`. | Verified via `git rev-parse origin/main` and `git log origin/main -n 3 --oneline`. Fast-forward push confirmed. |
| **Cloudflare Pages Deployment** | Live at `https://csvtestpage.pages.dev/`.<br>**Automatically deployed from `origin/main` commit `667f271`**.<br>• `poc-web/test-runner.js`: `SHA256: 5d8d351037ea21673d130eb4634fa3d88cec776635c36923640a6dfa508b423c` (matches local modified file).<br>• `poc-web/photos/1If8ZrRzDNB-V2BZEKhwEhXfDB0gd_mtf-1200.jpg`: HTTP 200 OK verified live via curl.<br>• Headers: CSP, nosniff, no-referrer, no-store verified via automated probe. | Verified via `node docs/evidence/p0-deployment-check.cjs https://csvtestpage.pages.dev/` (`p0-v41-deployment-2026-11-03T05-06-49-771Z.json`). |
| **Apps Script Deployment** | Deployment ID: `AKfycbzaKq7jvXkKwk60a0nH9G9amTQTnHPaoXlMrbMVGC4w9-3KPqfXEEc9XsgAcRhJumQMHQ`<br>Active version: **Version 2** (29 Oct 2026 10:50 +08). Execute as: `Me (<test-deployer-account>)`. Anonymous access: `Anyone`. | Verified via deployment settings screenshot and `docs/evidence/phase-0-evidence.md` (lines 34–40). |
| **Phase 0 Test Gates** | • **P0-1 (Catalogue):** PASS locally and desktop; phone evidence pending.<br>• **P0-2 (Static & Inline Images):** PASS locally and desktop; phone evidence pending.<br>• **P0-2b (Photo Publisher):** Route 2 committed on GitHub (`e2e35d8`); synthetic JPEG committed (`7707002`) and verified live on Pages; signed-out phone test NOT RUN.<br>• **P0-3 (Deterministic Retry):** PASS live desktop run; phone execution pending.<br>• **P0-4 (Receipt Upload):** **FAIL** (client received error envelope; server left prepared row; no file created).<br>• **P0-5 & P0-6:** **BLOCKED** behind P0-4 per `Section 9` stop rules. | `docs/evidence/phase-0-evidence.md` (lines 63–73). |
| **Phase 0 Test Gates** | • **P0-1 (Catalogue):** PASS locally and desktop; phone evidence pending.<br>• **P0-2 (Static & Inline Images):** PASS locally and desktop; phone evidence pending.<br>• **P0-2b (Photo Publisher):** Route 2 committed on GitHub (`e2e35d8`); synthetic JPEG committed (`7707002`) and verified live on Pages; signed-out phone test NOT RUN.<br>• **P0-3 (Deterministic Retry):** PASS live desktop run; phone execution pending.<br>• **P0-4 (Receipt Upload):** **FAIL / INVESTIGATION IN PROGRESS** (diagnostic harness now deployed live; controlled single retest pending approval).<br>• **P0-5 & P0-6:** **BLOCKED** behind P0-4 per `Section 9` stop rules. | `docs/evidence/phase-0-evidence.md` (lines 63–73). |

---

## 2. Remote vs. Local Reconciliation & Missing Changes
## 2. Remote vs. Local Reconciliation & Completed Git Integration

### What Remote `origin/main` Already Contains
Inspection of commits `e2e35d8` and `7707002` confirms that Codex and the operator **already committed the photo-publishing work remotely**:
1. `apps-script/PhotoPublisher.js`: Route 2 implementation (`original-pages-build`) is **already present on remote `main`**. Local working copy is 100% identical.
2. `docs/evidence/p0-v41-publisher-check.cjs`: Publisher tests are **already present on remote `main`**. Local copy is 100% identical.
3. `package.json`, `package-lock.json`, `scripts/build-photos.cjs`, `docs/evidence/p0-route2-build-check.cjs`: Sharp build scripts and check files are **already committed on remote `main`**.
4. `poc-web/photos/1If8ZrRzDNB-V2BZEKhwEhXfDB0gd_mtf-1200.jpg`: Synthetic photo fixture is **already committed on remote `main`** and successfully deployed on Cloudflare Pages.
### Integrated Diagnostic Files
Using an isolated Git worktree at `d:\Projects\csvtestpage-worktree` tracking `origin/main`, the two missing diagnostic files were staged, verified, committed as `667f271`, and pushed to `main` via a normal fast-forward:
1. **`poc-web/test-runner.js`**: Safely logs allowlisted public error codes (`CONFIG_ERROR`, `INTERNAL_ERROR`, `BUSY`, `UNAUTHORIZED`, `INVALID_STATE`, `INVALID_FILE`, `INVALID_REQUEST`, `REQUEST_CONFLICT`, `PRICE_CHANGED`, `METHOD_NOT_ALLOWED`, `UNKNOWN_ACTION`, or `UNRECOGNIZED_CODE`) when `result.envelope.ok === false` in `success(result)`.
2. **`docs/evidence/p0-v41-runner-check.cjs`**: Automated unit tests asserting that allowlisted error codes are logged while unknown/private messages and tokens are redacted.

### What is Genuinely Missing from Remote `origin/main`
Comparing local uncommitted work against `origin/main` reveals that **only two files** contain uncommitted improvements:
1. **`poc-web/test-runner.js`**: Exposes allowlisted public error codes (`CONFIG_ERROR`, `INTERNAL_ERROR`, `BUSY`, `UNAUTHORIZED`, `INVALID_STATE`, `INVALID_FILE`, `INVALID_REQUEST`, `REQUEST_CONFLICT`, `PRICE_CHANGED`, `METHOD_NOT_ALLOWED`, `UNKNOWN_ACTION`, or `UNRECOGNIZED_CODE`) when `result.envelope.ok === false` in `success(result)`.
2. **`docs/evidence/p0-v41-runner-check.cjs`**: Unit tests verifying that allowlisted error codes are logged while unknown/private messages and tokens are redacted.
### Local Working Tree Integrity
- Local `master` worktree was **not switched or discarded**.
- Uncommitted files in `d:\Projects\CSV Page` remain completely untouched.
- Remote `origin/main` advanced cleanly from `7707002` to `667f271`.

*(Note: `docs/evidence/p0-v41-deployment.md` contains local documentation updates which can be retained locally or committed as test documentation).*

---

## 3. Reassessment of P0-4 Investigation Findings
## 3. Cloudflare Pages Deployment Verification

### Clarification on Folder Access & Deploying Identity
The previous working hypothesis over-indexed on the editor-account diagnostic failure (`<owner-editor-account>`). 
The evidence in `docs/evidence/phase-0-evidence.md` (lines 460–474) confirms:
1. The Apps Script Web App executes as **`Me (<test-deployer-account>)`**.
2. Google Drive folder ownership confirms **`<test-deployer-account>` is Owner** of the private receipt folder (`1-vv_tcc2pZdZSil080KeVA90-u-qFXVi`).
3. Diagnostic `P0-RECEIPT-DIAG-01` run under `<test-deployer-account>` at 14:38:50 +08 returned:
   ```json
   {"diagnostic":"P0-RECEIPT-DIAG-01","checks":{"expected_folder":true,"not_trashed":true,"private":true,"failed_upload_file_present":false},"code":"READ_CHECKS_COMPLETED","stage":"failed-file-lookup"}
   ```
This confirms that the deploying account has access, the folder exists and is not trashed, link sharing is Restricted (`checks.private === true`), and no file named `5a4fce04-9d87-4bd4-b668-4d9c658001d0` was created.
Deployment check executed at `2026-11-03T05:06:49.770Z` (`p0-v41-deployment-2026-11-03T05-06-49-771Z.json`):

### Evaluated Potential Causes for the 30 October Failure
In `apps-script/Code.js` (`uploadReceipt_`), Step 1 succeeded (writing the `prepared` row in `UploadLog`), but Step 2 failed before or during `folder.createFile(...)`. 
| File | Status | Live SHA256 | Matches Local |
|---|---|---|---|
| `index.html` | 200 OK | `b7ea8b1f690cd12366a92e0e28a8a548e1f530540b2d4da324148fdfe5fde5c1` | Yes |
| `test-runner.js` | 200 OK | `5d8d351037ea21673d130eb4634fa3d88cec776635c36923640a6dfa508b423c` | Yes |
| `test-image.png` | 200 OK | `e971724a9e076c2938bacd1f43f8c77e8113e8022ad968a9fafcad612db1715d` | Yes |

Because `respond_()` catches all service exceptions and returns HTTP 200 with `{ ok: false, error: { code: ... } }`, and the deployed `test-runner.js` swallowed `error.code`, the exact cause remains unverified. The open possibilities are:
Security headers confirmed on live origin `https://csvtestpage.pages.dev/`:
- `content-security-policy`: `default-src 'self'; script-src 'self'; connect-src 'self' https://script.google.com https://script.googleusercontent.com; img-src 'self' data:; style-src 'self' 'unsafe-inline';`
- `referrer-policy`: `no-referrer`
- `cache-control`: `no-store`
- `x-content-type-options`: `nosniff`

| Possibility | Expected Error Code | Notes |
|---|---|---|
| **Drive Folder Privacy Check at Runtime** | `CONFIG_ERROR` | Thrown if `folder.getSharingAccess() !== DriveApp.Access.PRIVATE` at 11:23 (e.g. if link sharing was temporarily non-private before containment). |
| **DriveApp Service Exception / Quota** | `INTERNAL_ERROR` | Thrown if `folder.createFile` failed due to storage quota, Drive API limits, or temporary service exception. |
| **Web App Authorization / Scopes** | `INTERNAL_ERROR` | Thrown if anonymous execution lacked active authorization for Drive scopes under Version 2. |
| **State Revalidation Issue** | `INVALID_STATE` | Thrown if `validateUploadState_` rejected the order. |

**Conclusion:** We do not assume any single cause. Deploying the safe error-code logging in `poc-web/test-runner.js` is the necessary and sufficient step to capture the actual error code during a controlled retest.

### Durable State of Ledgers
- `UploadLog`: Contains 2 rows (1 completed from 28 Oct; 1 prepared `5a4fce04...` from 30 Oct).
- Receipt Folder: Contains 1 file (from 28 Oct).
- Rule: **The prepared `UploadLog` row must be preserved as audit evidence and not deleted.**

---

## 4. Minimum Safe Commit & Integration Plan
## 4. Current Ledger State & Baseline Counts for P0-4 Retest

### Git Architecture
- **Local repository (`d:\Projects\CSV Page`):** Full project workspace with documentation (`handoff-v4.md`, `AGENTS.md`, `docs/phases/`, `prototype/`, `screenshots/`).
- **Remote repository (`FubDuck88/csvtestpage`):** Disposable test repository containing only code and deployment assets.
- **Remote `main` HEAD:** `7707002`.
To ensure strict evidence preservation before any test run:

### Safe Integration Strategy (No Force Push, No History Overwrite)
To avoid mixing root project documentation into the public disposable test repository and prevent merge conflicts:
1. Create a dedicated local tracking branch for remote `main`:
   ```bash
   git branch testpage-main origin/main
   ```
2. Apply **only the two missing files** to `testpage-main`:
   - `poc-web/test-runner.js`
   - `docs/evidence/p0-v41-runner-check.cjs`
3. Commit on `testpage-main` with message:
   ```text
   fix(poc-web): safely log allowlisted error codes on unexpected error envelope
   ```
4. Push `testpage-main` to `origin/main`:
   ```bash
   git push origin testpage-main:main
   ```
5. Local `master` remains untouched and retains all authoritative files, while `origin/main` advances cleanly by 1 commit.
### Test Google Sheet (`UploadLog` tab)
- **Data Rows:** Exactly **2 data rows**:
  - Row 1: `faa7c6f7-8557-4c4f-ae1a-56eb16eac288` (completed, 28 Oct).
  - Row 2: `5a4fce04-9d87-4bd4-b668-4d9c658001d0` (**prepared**, empty `file_id`, sha256 `8184ec59...`, created `2026-10-30T03:23:38.600Z`).
- **Rule:** Row 2 is durable audit evidence of the interrupted upload. It **must not** be modified or deleted.

---
### Google Drive (`Test Receipt` private folder)
- **Folder ID:** `1-vv_tcc2pZdZSil080KeVA90-u-qFXVi`.
- **Files Present:** Exactly **1 file** (from historical 28 Oct completed upload).
- **Files Missing:** No file exists for upload `5a4fce04-9d87-4bd4-b668-4d9c658001d0`.

## 5. Cloudflare Pages Deployment & Verification Plan

### Verified Build Wiring
- Cloudflare Pages is confirmed connected to `FubDuck88/csvtestpage` on `main`.
- Each push to `main` automatically triggers a Cloudflare Pages build.
- Build settings: Output directory is `poc-web`.

### Deployment Verification
Immediately following the push:
1. Monitor Cloudflare Pages until deployment completes.
2. Verify deployed file hash using curl / node probe:
   ```bash
   curl.exe -s https://csvtestpage.pages.dev/test-runner.js | node -e "let d=''; process.stdin.on('data', c=>d+=c).on('end', ()=>console.log(require('crypto').createHash('sha256').update(d).digest('hex')));"
   ```
   **Expected SHA256:** `5d8d351037ea21673d130eb4634fa3d88cec776635c36923640a6dfa508b423c`.
3. Run `node docs/evidence/p0-deployment-check.cjs https://csvtestpage.pages.dev/` to confirm security headers (`CSP`, `nosniff`, `no-referrer`, `no-store`).

---

## 6. Controlled P0-4 Retest Protocol (Pending Approval)
## 5. Controlled P0-4 Retest Protocol (Ready for Execution Upon Approval)

Once the updated runner is verified live, the controlled retest will proceed as follows:
Once approved, the controlled retest will be conducted strictly under the following steps:

```mermaid
flowchart TD
    A["1. Record Baseline Counts<br>(UploadLog=2, Private Files=1)"] --> B["2. Open csvtestpage.pages.dev on Phone"]
    B --> C["3. Button 3: Run Unauthorized Checks<br>(Invalid & Missing Tokens)"]
    C --> D{"Zero writes verified?<br>(Counts unchanged)"}
    D -- No --> E["STOP: Unauthorized protection failed"]
    D -- Yes --> F["4. Click: Upload authorized dummy PNG (ONCE)"]
    F --> G{"Result"}
    G -- "Envelope ok: true" --> H["PASS: Record upload_id, completed row, file association"]
    G -- "Envelope ok: false" --> I["SAFE DIAGNOSIS: Runner logs 'Unexpected error envelope: CODE'<br>Preserve log; STOP AND REPORT (Zero retries)"]
    G -- "Network / Timeout" --> J["UNKNOWN OUTCOME: Preserve state; STOP AND REPORT"]
```
1. **Baseline Count Entry:**
   - Operator records in the runner UI:
     - `UploadLog data rows`: `2`
     - `Files in private test receipt folder`: `1`
2. **Execute Button 3 (`P0-4`) Unauthorized Tests:**
   - Client sends invalid token request -> must receive `UNAUTHORIZED`.
   - Client sends missing token request -> must receive `UNAUTHORIZED`.
   - Operator confirms zero writes occurred (counts remain 2 / 1).
3. **Execute Single Authorized Upload:**
   - Click "Verify zero writes and upload authorized dummy PNG" **exactly once**.
   - Client sends 100x100 dummy PNG with 60 s timeout.
4. **Outcome Discrimination & Stop Conditions:**
   - **Case A (Success Envelope):** If `{ ok: true, data: { status: 'received', upload_id } }` is returned:
     - Verify `UploadLog` rows increase to `3` (status `completed`, `file_id` populated).
     - Verify private folder files increase to `2` (dummy PNG intact, restricted sharing).
     - Record P0-4 as PASS.
   - **Case B (Error Envelope):** If `{ ok: false, error: { code } }` is returned:
     - The newly deployed runner immediately logs: `Unexpected error envelope: <CODE>.` (e.g. `CONFIG_ERROR`, `INTERNAL_ERROR`, `INVALID_STATE`).
     - Runner halts execution: `STOP AND REPORT`.
     - **Zero Retries:** No second click or retry under any circumstance.
     - Preserves all browser logs and sheet states for root-cause resolution.
   - **Case C (Unknown Outcome / Network Timeout):**
     - Runner halts with `FAIL: upload outcome is unknown`.
     - Operator stops and inspects `UploadLog` without retrying.

### Strict Test Rules
- **Baseline Counts:** UploadLog data rows = 2; Private folder files = 1.
- **Single Attempt:** The authorized upload button is clicked **exactly once**. No retries under any circumstance.
- **Preserve State:** Do not edit, delete, or reconcile the historical prepared row `5a4fce04...`.
- **Zero Secret Output:** Confirm no token, HMAC secret, or private body appears in logs or UI.

---

## 7. Remaining Acceptance Gates for Phase 0
## 6. Outstanding Decisions & Approvals

Per `handoff-v4.md` Section 9, Phase 0 is complete only when all gates pass with verified evidence from a **signed-out real phone**:
Current status: **Ready for controlled P0-4 retest execution.**

1. **P0-1 (Catalogue Read):** Phone log & screen recording of catalogue load.
2. **P0-2 (Static & Inline Images):** Phone confirmation of same-origin image and inline QR PNG data URL.
3. **P0-2b (Photo Publisher):** Phone confirmation of published dummy photo loading via same-origin path `/photos/1If8ZrRzDNB-V2BZEKhwEhXfDB0gd_mtf-1200.jpg`.
4. **P0-3 (Deterministic Lost Response):** Phone execution of commit before retry and duplicate-free recovery.
5. **P0-4 (Receipt Upload & Association):** Success envelope, completed UploadLog row, and matching private file.
6. **P0-5 (Envelope Resilience):** Cases A (business error), B (`BUSY`), C (non-JSON), D (platform exception), E (physical offline drop).
7. **P0-6 (URL Fragment & Referrer):** Fragment `#o=...&t=...` navigation, no token in query string or `Referer`, refresh recovery with storage disabled.

---

## 8. Specific Decisions Requiring User Approval

Before any mutating action takes place:

1. **Approval of Integration Plan:** Approval to create branch `testpage-main` tracking `origin/main`, commit `poc-web/test-runner.js` and `docs/evidence/p0-v41-runner-check.cjs`, and push to `origin/main`.
2. **Approval of Controlled P0-4 Retest:** Approval of the single-attempt retest protocol above once Cloudflare Pages reflects the new hash.
Awaiting user approval to execute the single authorized upload attempt described in Section 5.
