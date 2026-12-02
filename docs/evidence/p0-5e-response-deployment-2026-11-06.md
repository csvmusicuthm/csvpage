# Case E response diagnostic deployment

Deployment completed on 6 November 2026. P0-6 remains paused.

- Google confirmed the existing disposable web app was updated to Version 4 at 03:20 Malaysia time. Deployment ID remains `AKfycbzaKq7jvXkKwk60a0nH9G9amTQTnHPaoXlMrbMVGC4w9-3KPqfXEEc9XsgAcRhJumQMHQ`.
- Immutable Version 4 checkout source was read back and matched the locally tested server-v2 candidate. Its publisher matched Version 3. Its manifest and Testhook source matched Version 3. The newer editor-only publisher was restored and verified before saving.
- Source commit `00ed73ab4cfa13388bbb8c593c46d2ef97ec512a` was committed and pushed from the clean isolated worktree after the server deployment.
- Live Pages runner at `https://csvtestpage.pages.dev/test-runner.js` matched local SHA-256 `3806f7f2e5005292832a6a1cbcbe23ceebfe8c5ba481192785af81bd7c104da6`.
- Checkout differential, runner simulation, and existing runner regression passed before publication. No phone checkout, offline request, receipt upload, or reconnect was initiated.
- Screenshot `p0-5e-version4.png` records the immutable Version 4 view.

## Credential containment prerequisite

The browser tab was on Project Settings when reconnected. Its automatic accessibility snapshot included the disposable project's GitHub token and server secret. Values were not copied into repository artifacts. Owner must privately revoke the exposed GitHub test token, remove it or replace it only if still needed, and replace the test server secret before a fresh phone attempt. Never send the replacement values to chat. The snapshot also showed `ENABLE_TEST_HOOKS=false` and no diagnostic expiry property. Properties were not edited by the agent.

Fresh phone baseline, diagnostic activation, recorded attempt, response evidence, and hook shutdown verification remain pending. Preserve all historical test rows and files.

On 8 November 2026 the operator confirmed completing the requested GitHub token revocation/removal and test server secret replacement. This is operator attestation. Replacement values were not requested or read. Future tests require a fresh order because old order access tokens were derived using the prior secret.
