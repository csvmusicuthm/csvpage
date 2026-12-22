# W0 Test GAS Setup & Paste Instructions (Test Project ONLY)

> **Never paste this into the production Apps Script project.** Target only your copied v4 test Apps Script project and test Sheet.

## 1. Add `W0AdminTest.js`
1. Open your **test** Apps Script project (`[PASTE_TEST_SCRIPT_ID]`).
2. Click **+** next to Files -> **Script** -> name it `W0AdminTest`.
3. Paste the entire contents of `w0-harness/gas/W0AdminTest.js` and save.

## 2. Wire the 4 `w0.*` cases in the test project's `Router.js`
Inside `doPost(e)`'s `switch (op)` in the **test** `Router.js`, add these 4 cases right before `default:`:

```javascript
      case 'w0.ping':
        return resultToEnvelope_(handleW0Ping_(ctx, body));
      case 'w0.receiptFetch':
        return resultToEnvelope_(handleW0ReceiptFetch_(ctx, body));
      case 'w0.adminCommand':
        return resultToEnvelope_(handleW0AdminCommand_(ctx, body));
      case 'w0.uploadBench':
        return resultToEnvelope_(handleW0UploadBench_(ctx, body));
```

## 3. Set Script Properties (Test Project Settings -> Script Properties)
Add or verify these properties:
- `SPREADSHEET_ID`: your v4-schema **Test Sheet ID**
- `W0_TEST_RECEIPT_FOLDER_ID`: your **Test Private Receipt Folder ID** (confirm link sharing is **Restricted**)
- `W0_TEST_STAGING_FOLDER_ID` *(optional)*: your **Test Private Photos Staging Folder ID** for `w0.uploadBench` transient write+trash (falls back to `W0_TEST_RECEIPT_FOLDER_ID` if unset)
- `W0_PROXY_SECRET`: the disposable test secret provided by the agent in chat (never commit to git)

Also confirm in your test Sheet's `Config` tab:
- `max_upload_bytes` = `2500000`

## 4. Deploy a New Web App Version
1. Click **Deploy -> Manage deployments -> Edit (pencil) -> Version: New version**.
2. Confirm **Execute as: Me** and **Who has access: Anyone**.
3. Click **Deploy** and authorize Drive/Sheets scopes if prompted.

## 5. Seed the W0.4 Synthetic Test Receipts
1. In the test Apps Script editor, select function **`w0SeedTestReceipts`** and click **Run**.
2. Open **Execution log** and copy the JSON manifest (`{ "folder_id": "...", "files": [...] }`).
3. Reply in chat with:
   - **Test GAS Script ID**
   - **Test GAS `/exec` Deployment URL**
   - **Test Sheet ID**
   - **Test Private Receipt Folder ID**
   - **One test `sku_id`** from your test Sheet's `Merch` tab (for W0.6 `adjust_stock`)
   - The **`w0SeedTestReceipts()` JSON manifest**
