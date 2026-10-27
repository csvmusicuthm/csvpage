# AGENTS.md — CSV Music Club Store

## 1. Project Ground Rules & Authority
- **Authoritative Specification:** `handoff-v4.md` is the sole source of truth for functional, technical, and business rules.
- **Rule Integrity:** Cite rules by section number (e.g. `Section 5.1`, `Section 5.5`). Never paraphrase or invent alternative rules.
- **Escalation Boundary:** You may choose reversible technical implementation details (code structure, helper names, test harnesses). You **MUST stop and escalate** any decision that affects business policy, money handling, the data model, or Section 5 rules.
- **Frontend Boundary:** Frontend design is handled by a separate session based on `frontend-handoff.md`. **Do NOT touch, design, or scaffold the production frontend.** Phase 0 uses only an unstyled test harness in `poc-web/`.
- **Data & Credentials Safety:** Never use real customer data, real bank credentials, or production accounts in automated tests or early phases. Test and live data are strictly separated.
- **Codex Trial Access:** Codex trial access ends **15 November 2026**. Keep tasks focused, self-contained, and driven strictly by clear test gates.

---

## 2. Architecture & Transport Contract
```
Phone / Browser ──► Cloudflare Pages (Static Origin)
                          │ POST / GET (JSON body; credentials NEVER in query strings)
                          ▼
                    Google Apps Script Web App (API & Business Logic)
                          ├─► Google Sheet (Database & Ledgers)
                          ├─► Google Drive (Receipts & Staging)
                          └─► Gmail (Email Queue)
```
- **Apps Script Transport:** `ContentService` cannot emit non-200 HTTP statuses or custom response headers.
- **Standard Envelope:** ALL API responses must return HTTP 200 with JSON:
  - Success: `{ "ok": true, "data": { ... } }`
  - Business Error: `{ "ok": false, "error": { "code": "STRING_CODE", "message": "Human readable", "detail": { ... } } }`
- **Unknown Outcome / Network Retry:** Any non-JSON response (timeout, HTML platform error, 4xx/5xx from Google gateway) or network break is treated by the client as **"unknown outcome → safe idempotent retry"**.
- **Credentials & Fragments:** The order access credential lives strictly in the URL fragment (`/order#o=<order_id>&t=<token>`), which is never sent across the network or in `Referer`. Client requests send credentials strictly in the POST body.

---

## 3. Directory Layout
- `handoff-v4.md` — Authoritative product and system requirements specification.
- `handoff-v4-freeze-review.md` — Independent review confirming scope freeze and Phase 0 approval.
- `docs/`
  - `docs/phases/` — Phase tickets and implementation specifications.
  - `docs/evidence/` — Gate evidence artifacts (git SHAs, deployment IDs, logs, phone recording links).
- `apps-script/` — Google Apps Script backend source code (deployable via Clasp or script editor).
- `poc-web/` — Phase 0 unstyled transport test harness (deployed to Cloudflare Pages for PoC validation).
- `frontend/` — **RESERVED** for Claude 2 design delivery. Untouched during Phases 0–2.

---

## 4. Phase Gates & Gate Evidence
Work proceeds strictly phase-by-phase. No subsequent phase may be started until the preceding phase gate has been independently verified with required evidence:
1. Cloudflare Pages Git commit SHA and live `pages.dev` URL.
2. Apps Script Git commit SHA, Script ID, Version number, and Deployment ID.
3. Test Google Sheet ID and Test Google Drive folder IDs.
4. Complete test execution log.
5. Video recording of real phone execution from a signed-out device.
