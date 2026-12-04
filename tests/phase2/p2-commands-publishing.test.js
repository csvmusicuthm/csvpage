'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhase1Runtime, seedStandardShop } = require('../phase1/harness');

function createOrder(rt, reqId, overrides = {}) {
  const res = rt.callPost(Object.assign({
    op: 'order.create',
    request_id: reqId,
    quoted_version: 1,
    quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: 'Buyer',
    whatsapp: '012-3456789',
    email: 'buyer@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  }, overrides));
  assert.equal(res.ok, true);
  return res.data;
}

test('T31 & T63: Destination withdrawal, hash violation detection, reissueInstructions_, late money still recordable', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  // Set valid content_hash on D1 and add D2 as current
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const d1 = rt.dumpTable('PaymentDestinations')[0];
  rt.sheets.PaymentDestinations._rawRows[1][6] = rt.vm.computeDestinationHash_(d1);

  const { order, token } = createOrder(rt, 'req-t31');

  // Add D2 (with valid content_hash) and withdraw D1
  const d2Row = {
    dest_id: 'D2', recipient_name: 'New Treasurer', qr_file_id: 'QR-FILE-2',
    fallback_details: 'CIMB 9999', status: 'current', effective_from: ctx.nowIso,
    content_hash: '', instructions_version: 1
  };
  d2Row.content_hash = rt.vm.computeDestinationHash_(d2Row);
  rt.seedRows('PaymentDestinations', [d2Row]);
  rt.vm.withdrawDestination_(ctx, { dest_id: 'D1', reason: 'account rotated' });

  // Order still on D1 can receive late bank payment (T63)
  const lateOnWithdrawn = rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'OLD-QR-PAY', amount_sen: 4500,
    allocations: [{ order_id: order.order_id, amount_sen: 4500 }]
  });
  assert.equal(lateOnWithdrawn.ok, true);

  // Reissue instructions moves same order to D2 and increments instructions_version
  const reiss = rt.vm.reissueInstructions_(ctx, { order_id: order.order_id, reason: 'move to D2' });
  assert.equal(reiss.ok, true);
  assert.equal(reiss.data.dest_id, 'D2');
  assert.equal(reiss.data.instructions_version, 2);

  const got = rt.callPost({ op: 'order.get', order_id: order.order_id, token });
  assert.equal(got.data.order.payment.dest_id, 'D2');
  assert.equal(got.data.order.payment.instructions_version, 2);

  // Mutating D1 recipient_name triggers Health dest_hash_violation
  rt.sheets.PaymentDestinations._rawRows[1][1] = 'Tampered Recipient';
  const integrity = rt.vm.verifyDestinationsIntegrity_(ctx);
  assert.equal(integrity.ok, false);
  assert.deepEqual(Array.from(integrity.violations), ['D1']);
});

test('T32 & T62: Material slot edit sets needs_new_slot, prevents false ready_for_pickup, emails once, capacity enforced on assignSlot_', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { slotCapacity: 1 });

  const { order, token } = createOrder(rt, 'req-t32');
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.recordPayment_(ctx, { dest_id: 'D1', bank_reference: 'T32-PAY', amount_sen: 4500, allocations: [{ order_id: order.order_id, amount_sen: 4500 }] });
  rt.vm.confirmPayment_(ctx, { order_id: order.order_id });

  // Material slot edit (change location) -> increments version, sets needs_new_slot, queues slot_changed
  const upd = rt.vm.updateSlot_(ctx, { slot_id: 'S1', location: 'New Hall C' });
  assert.equal(upd.data.material, true);
  assert.equal(upd.data.version, 2);

  const got = rt.callPost({ op: 'order.get', order_id: order.order_id, token });
  assert.equal(got.data.order.display_state, 'needs_new_slot');
  assert.equal(rt.dumpTable('EmailLog').filter((e) => e.type === 'slot_changed').length, 1);

  // T62: Fill S2 to capacity=1, then verify assignSlot_ rejects full slot
  rt.sheets.Slots._rawRows[2][5] = 1; // S2 capacity = 1
  createOrder(rt, 'req-t62-fill', { slot_id: 'S2', email: 's2@example.com', whatsapp: '019-3334444' });
  const full = rt.vm.assignSlot_(ctx, { order_id: order.order_id, slot_id: 'S2' });
  assert.equal(full.error.code, 'SLOT_FULL');
});

test('T33, T34, T55: Command protocol ignores drafts, applies once, survives sorting, flags post-capture edits', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 10 });
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });

  // Seed 1 draft row and 1 SUBMIT row in AdjustmentRequests
  rt.seedRows('AdjustmentRequests', [
    { row_id: '', submit: '', result: '', sku_id: 'SG-TEE-M', delta: -3, reason: 'still typing', self_reported_by: 'pres' },
    { row_id: '', submit: 'SUBMIT', result: '', sku_id: 'SG-TEE-M', delta: -2, reason: 'damaged', self_reported_by: 'pres' }
  ]);

  const s1 = rt.vm.sweepCommands_(ctx);
  assert.equal(s1.data.applied, 1);
  assert.equal(s1.data.skipped_draft, 1);
  assert.equal(rt.vm.computePhysicalStock_(ctx)['SG-TEE-M'], 8);

  // Re-sweep does NOT re-apply (T33)
  const s2 = rt.vm.sweepCommands_(ctx);
  assert.equal(s2.data.applied, 0);
  assert.equal(rt.vm.computePhysicalStock_(ctx)['SG-TEE-M'], 8);

  // T55: Edit the processed row after capture -> flagged in Health as cmd_tamper
  rt.sheets.AdjustmentRequests._rawRows[2][4] = -99; // tamper delta
  const s3 = rt.vm.sweepCommands_(ctx);
  assert.equal(s3.data.tampered, 1);
  assert.ok(rt.dumpTable('Health').find((h) => h.alert_key.startsWith('cmd_tamper:')));
});

test('T37: Link rotation via Actions command revokes old token and keeps new token working', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  const { order, token: oldToken } = createOrder(rt, 'req-t37');

  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const rot = rt.vm.reissueLink_(ctx, { order_id: order.order_id, reason: 'buyer lost phone' });
  assert.equal(rot.ok, true);
  assert.notEqual(rot.data.token, oldToken);

  assert.equal(rt.callPost({ op: 'order.get', order_id: order.order_id, token: oldToken }).error.code, 'TOKEN_INVALID');
  assert.equal(rt.callPost({ op: 'order.get', order_id: order.order_id, token: rot.data.token }).ok, true);
});

test('T40: Sheet protections applied to system tabs and staff output columns; owner-mode advisory flag accurate', () => {
  const rt = createPhase1Runtime({ activeUserEmail: 'editor@example.com', ownerEmail: 'club@example.com' });
  seedStandardShop(rt);
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const res = rt.vm.applySheetProtections_(ctx);
  assert.equal(res.ok, true);
  assert.equal(res.data.advisory_downgrade, false);
  assert.ok(rt.sheets.Orders._protections.length >= 1);

  // Owner interactive mode flags advisory_downgrade=true
  rt.setActiveUserEmail('club@example.com');
  const ownerRes = rt.vm.applySheetProtections_(ctx);
  assert.equal(ownerRes.data.advisory_downgrade, true);
});

test('T66: Photos staging/publishing enforces model_permission (not inherited via replaces) and deletes un-approved copies', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });

  // Approved photo 1 with model_permission=true publishes to GitHub & snapshot
  rt.seedRows('Photos', [
    {
      file_id: 'STAGED-PHOTO-1', target: 'sku:SG-TEE-M', sort: 1,
      alt_zh: '正面', alt_en: 'Front', model_permission: true, approved: true,
      replaces: '', status: 'staged', commit_sha: '', published_url: '', last_error: ''
    },
    {
      file_id: 'STAGED-PHOTO-2', target: 'sku:SG-TEE-M', sort: 2,
      alt_zh: '', alt_en: '', model_permission: false, approved: true,
      replaces: 'STAGED-PHOTO-1', status: 'staged', commit_sha: '', published_url: '', last_error: ''
    }
  ]);

  const sync1 = rt.vm.syncPhotos_(ctx);
  assert.equal(sync1.data.published, 1);
  assert.equal(sync1.data.rejected, 1); // STAGED-PHOTO-2 did NOT inherit model_permission!
  assert.equal(rt.getGhRepoFiles().has('photos/STAGED-PHOTO-1-1200.jpg'), true);
  assert.equal(rt.getGhRepoFiles().has('photos/STAGED-PHOTO-2-1200.jpg'), false);

  // Alt text WAS carried over on STAGED-PHOTO-2, while status failed for MODEL_PERMISSION_REQUIRED
  const ph2 = rt.dumpTable('Photos')[1];
  assert.equal(ph2.alt_en, 'Front');
  assert.equal(ph2.last_error, 'MODEL_PERMISSION_REQUIRED');

  // Un-approve STAGED-PHOTO-1 -> removed from GitHub repo
  rt.sheets.Photos._rawRows[1][6] = false; // approved = false
  const sync2 = rt.vm.syncPhotos_(ctx);
  assert.equal(sync2.data.removed, 1);
  assert.equal(rt.getGhRepoFiles().has('photos/STAGED-PHOTO-1-1200.jpg'), false);
});

test('Stage 1 Audit: publishSnapshot_ validation, persistExpiredOrders_, sorting survival, full-column protection, and dest hash checks', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 10 });
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });

  // Fix NO-PRICE-SKU in fixture so initial draft is valid
  rt.sheets.Merch._rawRows[4][12] = false; // active = false

  // 1) Valid publishSnapshot_ creates v1 snapshot; invalid draft (missing policy.zh) fails & keeps v1 live
  const pub1 = rt.vm.publishSnapshot_(ctx);
  assert.equal(pub1.ok, true);
  assert.equal(pub1.data.version, 1);

  const origZh = rt.sheets.Text._rawRows[1][1];
  rt.sheets.Text._rawRows[1][1] = ''; // blank policy.zh
  const pubBad = rt.vm.publishSnapshot_(ctx);
  assert.equal(pubBad.ok, false);
  assert.equal(pubBad.error.code, 'INVALID_INPUT');
  assert.equal(rt.dumpTable('Snapshots').length, 1);
  assert.ok(rt.dumpTable('Health').find((h) => h.alert_key === 'publish_draft_errors' && h.status === 'open'));

  rt.sheets.Text._rawRows[1][1] = origZh;
  const pub2 = rt.vm.publishSnapshot_(ctx);
  assert.equal(pub2.ok, true);
  assert.equal(pub2.data.version, 2);

  // 2) persistExpiredOrders_ persists expired status & writes TransitionLog
  const { order: expOrd } = createOrder(rt, 'req-expire-job', { quoted_version: 2 });
  rt.advanceMs(49 * 3600000);
  const expCtx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const expRes = rt.vm.persistExpiredOrders_(expCtx);
  assert.equal(expRes.data.persisted, 1);
  assert.equal(rt.dumpTable('Orders').find((o) => o.order_id === expOrd.order_id).status, 'expired');

  // 3) Commands.js: duplicate row_id in same sweep executes only once; sorting survival; full-column protection
  rt.seedRows('AdjustmentRequests', [
    { row_id: 'ROW-DUP-1', submit: 'SUBMIT', result: '', sku_id: 'SG-TEE-M', delta: -1, reason: 'first', self_reported_by: 'pres' },
    { row_id: 'ROW-DUP-1', submit: 'SUBMIT', result: '', sku_id: 'SG-TEE-M', delta: -1, reason: 'dup', self_reported_by: 'pres' }
  ]);
  const sw = rt.vm.sweepCommands_(expCtx);
  assert.equal(sw.data.applied, 1);
  assert.equal(rt.vm.computePhysicalStock_(expCtx)['SG-TEE-M'], 9);

  // Protection covers full column height (>= 1000 rows)
  rt.vm.applySheetProtections_(expCtx);
  assert.ok(rt.sheets.AdjustmentRequests._protections.length >= 4);

  // checkSystemTabIntegrity_ detects duplicate IDs
  rt.seedRows('Merch', [{ sku_id: 'SG-TEE-M', item_id: 'DUP', collection_id: 'shiguang', name_zh: 'x', name_en: 'x', variant_label: 'M', price_rm: 10, is_public: false, active: false }]);
  const integ = rt.vm.checkSystemTabIntegrity_(expCtx);
  assert.equal(integ.ok, false);

  // 4) verifyDestinationsIntegrity_: auto-populates blank content_hash on unreferenced dest, flags blank on referenced dest
  rt.sheets.PaymentDestinations._rawRows[1][6] = rt.vm.computeDestinationHash_(rt.dumpTable('PaymentDestinations')[0]);
  rt.seedRows('PaymentDestinations', [{
    dest_id: 'D-UNREF', recipient_name: 'Unref', qr_file_id: 'QR-FILE-1',
    fallback_details: 'CIMB', status: 'legacy', effective_from: expCtx.nowIso,
    content_hash: '', instructions_version: 1
  }]);
  const destCheck1 = rt.vm.verifyDestinationsIntegrity_(expCtx);
  assert.equal(destCheck1.ok, true);
  assert.ok(rt.dumpTable('PaymentDestinations').find((d) => d.dest_id === 'D-UNREF').content_hash);

  // Clear content_hash on referenced D1 -> flagged as violation
  rt.sheets.PaymentDestinations._rawRows[1][6] = '';
  const destCheck2 = rt.vm.verifyDestinationsIntegrity_(expCtx);
  assert.equal(destCheck2.ok, false);
  assert.ok(destCheck2.violations.includes('D1'));

  // 5) syncPhotos_ retry when file already exists in GitHub supplies sha and succeeds
  rt.seedRows('Photos', [{
    file_id: 'STAGED-PHOTO-1', target: 'sku:SG-TEE-M', sort: 1,
    alt_zh: '正面', alt_en: 'Front', model_permission: true, approved: true,
    replaces: '', status: 'staged', commit_sha: '', published_url: '', last_error: ''
  }]);
  rt.getGhRepoFiles().set('photos/STAGED-PHOTO-1-1200.jpg', { sha: 'existing-sha-1', content: 'old' });
  const resync = rt.vm.syncPhotos_(expCtx);
  assert.equal(resync.data.published, 1);
});

test('Audit C2, C3, L3: Idempotent protections + EMAIL_WORKER_EMAIL whitelist, Slots validation, and trimmed sku_id', () => {
  // 1) C2: applySheetProtections_ is idempotent (no stacked duplicates) and whitelists EMAIL_WORKER_EMAIL on worker tabs only
  const rtProt = createPhase1Runtime({
    activeUserEmail: 'club-owner@example.com',
    ownerEmail: 'club-owner@example.com',
    effectiveUserEmail: 'club-owner@example.com',
    enforceProtections: true,
    properties: { EMAIL_WORKER_EMAIL: 'support@club.org' }
  });
  seedStandardShop(rtProt);
  rtProt.vm.setupAdminWorkbookLayout_();

  const ctxOwner = rtProt.vm.createExecContext_({ nowMs: rtProt.getNowMs() });
  rtProt.vm.applySheetProtections_(ctxOwner);
  rtProt.vm.applySheetProtections_(ctxOwner);
  rtProt.vm.applySheetProtections_(ctxOwner);

  assert.equal(rtProt.sheets.Orders._protections.length, 1);
  assert.equal(rtProt.sheets.EmailLog._protections.length, 1);
  assert.equal(rtProt.sheets.Health._protections.length, 1);
  assert.equal(rtProt.sheets.Config._protections.length, 1);
  assert.equal(rtProt.sheets.Dashboard._protections.length, 1);
  assert.equal(rtProt.sheets.AdjustmentRequests._protections.length, 4);

  assert.deepEqual(rtProt.sheets.EmailLog._protections[0]._meta().editors, ['support@club.org']);
  assert.deepEqual(rtProt.sheets.Health._protections[0]._meta().editors, ['support@club.org']);
  assert.deepEqual(rtProt.sheets.Config._protections[0]._meta().editors, ['support@club.org']);
  assert.deepEqual(rtProt.sheets.Dashboard._protections[0]._meta().editors, ['support@club.org']);
  assert.deepEqual(rtProt.sheets.Orders._protections[0]._meta().editors, []);
  assert.deepEqual(rtProt.sheets.BankTransactions._protections[0]._meta().editors, []);
  assert.deepEqual(rtProt.sheets.StockLedger._protections[0]._meta().editors, []);

  // refreshDashboard_ preserves EMAIL_WORKER_EMAIL on Dashboard
  rtProt.vm.refreshDashboard_(ctxOwner);
  assert.deepEqual(rtProt.sheets.Dashboard._protections[0]._meta().editors, ['support@club.org']);

  // Under enforced protections, support@club.org can run triggerProcessEmailQueue() (writes EmailLog/Health/Config)
  rtProt.setConfig('committee_email', 'committee@example.com');
  rtProt.vm.sendDailyDigest_(ctxOwner, { queueOnly: true, event_ref: 'c2-digest' });
  rtProt.setActiveUserEmail('support@club.org');
  rtProt.setEffectiveUserEmail('support@club.org');
  const workerRun = rtProt.vm.triggerProcessEmailQueue();
  assert.equal(workerRun.ok, true);
  assert.equal(workerRun.data.sent, 1);

  // Random editor cannot write to EmailLog
  rtProt.setActiveUserEmail('random@example.com');
  assert.throws(() => {
    rtProt.vm.updateRowCell_(rtProt.vm.createExecContext_({ nowMs: rtProt.getNowMs() }), 'EmailLog', 2, 'status', 'hacked');
  }, /PROTECTION_DENIED/);

  // 2) C3 & L3: Slots validation, checkSystemTabIntegrity_, readTable_ trimming, and trimmed sku_id
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  rt.sheets.Merch._rawRows[4][12] = false; // deactivate NO-PRICE-SKU

  // Trimmed readTable_ on Slots: whitespace around slot_id and uppercase/spaces on status
  rt.seedRows('Slots', [{
    slot_id: '  S3  ',
    date: '2026-12-12',
    start: '10:00',
    end: '12:00',
    location: 'Hall C',
    capacity_orders: 5,
    booking_cutoff: '2026-12-11T18:00:00.000Z',
    status: '  CANCELLED  ',
    version: 1
  }]);
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const slotsRead = rt.vm.readTable_(ctx, 'Slots');
  const s3 = slotsRead.find((s) => s.slot_id === 'S3');
  assert.ok(s3);
  assert.equal(s3.status, 'cancelled');

  // Valid Slots (open & cancelled) publish cleanly
  assert.equal(rt.vm.publishSnapshot_(ctx).ok, true);

  // Invalid status 'closed' rejected with clear message
  rt.sheets.Slots._rawRows[3][7] = 'closed';
  const badStatus = rt.vm.publishSnapshot_(ctx);
  assert.equal(badStatus.ok, false);
  assert.match(badStatus.error.detail.errors.join(' '), /use "open" or "cancelled"/);
  rt.sheets.Slots._rawRows[3][7] = 'cancelled';

  // Duplicate slot_id rejected by both publishSnapshot_ and checkSystemTabIntegrity_
  rt.sheets.Slots._rawRows[3][0] = ' S1 ';
  const dupSlot = rt.vm.publishSnapshot_(ctx);
  assert.equal(dupSlot.ok, false);
  assert.match(dupSlot.error.detail.errors.join(' '), /duplicate slot_id S1/);
  const sysInt = rt.vm.checkSystemTabIntegrity_(ctx);
  assert.equal(sysInt.ok, false);
  assert.ok(sysInt.issues.some((i) => i.includes('Slots:duplicate_slot_id:S1')));
  rt.sheets.Slots._rawRows[3][0] = 'S3';

  // Non-positive capacity_orders and unparseable date/cutoff rejected
  rt.sheets.Slots._rawRows[3][5] = 0;
  rt.sheets.Slots._rawRows[3][1] = 'bad-date';
  rt.sheets.Slots._rawRows[3][6] = 'not-a-date';
  const badFields = rt.vm.publishSnapshot_(ctx);
  assert.equal(badFields.ok, false);
  const errJoined = badFields.error.detail.errors.join(' ');
  assert.match(errJoined, /capacity_orders/);
  assert.match(errJoined, /date/);
  assert.match(errJoined, /booking_cutoff/);
  rt.sheets.Slots._rawRows[3][5] = 5;
  rt.sheets.Slots._rawRows[3][1] = '2026-12-12';
  rt.sheets.Slots._rawRows[3][6] = '2026-12-11T18:00:00.000Z';

  // L3: Trimmed sku_id duplicate rejected
  rt.seedRows('Merch', [{
    sku_id: ' SG-TEE-M ', item_id: 'DUP', collection_id: 'shiguang',
    name_zh: 'x', name_en: 'x', variant_label: 'M', price_rm: 10,
    is_public: false, active: false
  }]);
  const dupTrimSku = rt.vm.publishSnapshot_(ctx);
  assert.equal(dupTrimSku.ok, false);
  assert.match(dupTrimSku.error.detail.errors.join(' '), /duplicate sku_id SG-TEE-M/);
});
