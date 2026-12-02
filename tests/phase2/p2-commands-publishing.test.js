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

  // Add D2 and withdraw D1
  rt.seedRows('PaymentDestinations', [{
    dest_id: 'D2', recipient_name: 'New Treasurer', qr_file_id: 'QR-FILE-2',
    fallback_details: 'CIMB 9999', status: 'current', effective_from: ctx.nowIso,
    content_hash: '', instructions_version: 1
  }]);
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
