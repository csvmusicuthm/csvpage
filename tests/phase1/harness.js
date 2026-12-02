'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const APPS_SCRIPT_DIR = path.resolve(__dirname, '../../apps-script');

/**
 * Verify all apps-script/*.js files obey Apps Script V8 flat global namespace
 * (zero import, export, or require statements).
 */
function assertFlatGlobalNamespace(files) {
  const forbidden = /(^|\s)(import\s|export\s|require\s*\()/m;
  for (const file of files) {
    const src = fs.readFileSync(path.join(APPS_SCRIPT_DIR, file), 'utf8');
    if (forbidden.test(src)) {
      throw new Error(`Forbidden module syntax (import/export/require) found in apps-script/${file}`);
    }
  }
}

/**
 * Verify zero duplicate top-level function/var/const/let declarations across apps-script/*.js.
 */
function assertUniqueGlobals(files) {
  const seen = new Map();
  const topDecl = /^(?:function\s+([A-Za-z0-9_]+)\s*\(|(?:var|let|const)\s+([A-Za-z0-9_]+)\s*=)/gm;
  for (const file of files) {
    const src = fs.readFileSync(path.join(APPS_SCRIPT_DIR, file), 'utf8');
    let m;
    while ((m = topDecl.exec(src)) !== null) {
      const name = m[1] || m[2];
      if (seen.has(name)) {
        throw new Error(`Duplicate global identifier '${name}' in apps-script/${file} (already in ${seen.get(name)})`);
      }
      seen.set(name, file);
    }
  }
  return seen.size;
}

/**
 * Minimal faithful Sheet mock supporting getLastRow, getLastColumn, getRange,
 * getValues, setValues, setValue, deleteRow.
 */
function createMockSheet(name, initialRows = []) {
  const rows = initialRows.map((r) => r.slice());
  const protections = [];

  function ensureCell(rIdx, cIdx) {
    while (rows.length <= rIdx) rows.push([]);
    while (rows[rIdx].length <= cIdx) rows[rIdx].push('');
  }

  function makeProtectionMock(desc = '') {
    let editors = ['editor@example.com'];
    let warningOnly = false;
    let description = desc;
    const p = {
      setDescription: (d) => { description = d; return p; },
      setWarningOnly: (w) => { warningOnly = w; return p; },
      getEditors: () => editors.slice(),
      removeEditors: (list) => { editors = editors.filter((e) => !list.includes(e)); return p; },
      _meta: () => ({ description, editors, warningOnly })
    };
    protections.push(p);
    return p;
  }

  return {
    getName: () => name,
    getLastRow: () => rows.length,
    getMaxRows: () => Math.max(rows.length, 1000),
    getLastColumn: () => rows.reduce((max, r) => Math.max(max, r.length), 0),
    protect: () => makeProtectionMock(name),
    _protections: protections,
    deleteRow: (row1Based) => {
      if (row1Based >= 1 && row1Based <= rows.length) {
        rows.splice(row1Based - 1, 1);
      }
    },
    getRange: (row, col, numRows = 1, numCols = 1) => ({
      protect: () => makeProtectionMock(`${name}:C${col}`),
      getValues: () => {
        const out = [];
        for (let r = 0; r < numRows; r++) {
          const src = rows[row - 1 + r] || [];
          const line = [];
          for (let c = 0; c < numCols; c++) {
            const v = src[col - 1 + c];
            line.push(v === undefined || v === null ? '' : v);
          }
          out.push(line);
        }
        return out;
      },
      setValues: (matrix) => {
        for (let r = 0; r < matrix.length; r++) {
          for (let c = 0; c < matrix[r].length; c++) {
            ensureCell(row - 1 + r, col - 1 + c);
            rows[row - 1 + r][col - 1 + c] = matrix[r][c];
          }
        }
      },
      setValue: (val) => {
        ensureCell(row - 1, col - 1);
        rows[row - 1][col - 1] = val;
      }
    }),
    _rawRows: rows
  };
}

/**
 * Create a full Apps Script V8 flat-global VM runtime with in-memory mocks.
 */
function createPhase1Runtime(opts = {}) {
  const jsFiles = fs.readdirSync(APPS_SCRIPT_DIR)
    .filter((f) => f.endsWith('.js'))
    .sort();

  assertFlatGlobalNamespace(jsFiles);
  assertUniqueGlobals(jsFiles);

  const sheetsMap = {};
  const stats = {
    openByIdCalls: 0,
    getPropertiesCalls: 0,
    getSheetByNameCalls: 0,
    getValuesCalls: 0,
    setValuesCalls: 0,
    lockAttempts: 0,
    lockHeldNow: false,
    driveReadsInsideLock: 0,
    driveWritesInsideLock: 0,
    flushCalls: 0
  };

  let fakeNowMs = typeof opts.nowMs === 'number' ? opts.nowMs : Date.parse('2026-12-02T08:00:00.000Z');
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(fakeNowMs);
      else super(...args);
    }
    static now() { return fakeNowMs; }
    static parse(s) { return RealDate.parse(s); }
    static UTC(...args) { return RealDate.UTC(...args); }
  }

  const scriptProperties = Object.assign({
    server_secret: 'test-phase1-server-secret-do-not-use-in-prod',
    SPREADSHEET_ID: 'TEST_SHEET_ID',
    RECEIPT_FOLDER_ID: 'TEST_RECEIPT_FOLDER_ID',
    PHOTO_STAGING_FOLDER_ID: 'TEST_PHOTO_STAGING_FOLDER_ID',
    GITHUB_REPO: 'FubDuck88/csvtestpage',
    GITHUB_TOKEN: 'ghp_test_token_never_used_in_prod',
    SITE_ORIGIN: 'https://csvtestpage.pages.dev'
  }, opts.properties || {});

  const driveFiles = new Map();
  const driveFolders = new Map([
    ['TEST_RECEIPT_FOLDER_ID', []],
    ['TEST_PHOTO_STAGING_FOLDER_ID', []]
  ]);
  const sentEmails = [];
  let mailQuota = opts.mailQuota !== undefined ? opts.mailQuota : 90;
  let ownerEmail = opts.ownerEmail || 'club-owner@example.com';
  let activeUserEmail = opts.activeUserEmail || 'editor@example.com';
  const ghRepoFiles = new Map();
  let driveWriteFail = false;

  function makeDriveFileMock(id, name, bytes, mime) {
    let trashed = false;
    let sharing = 'PRIVATE';
    const createdAtMs = fakeNowMs;
    const f = {
      getId: () => id,
      getName: () => name,
      getDateCreated: () => new FakeDate(createdAtMs),
      setSharing: (acc) => { sharing = acc; },
      getSharingAccess: () => sharing,
      setTrashed: (t) => { trashed = Boolean(t); },
      isTrashed: () => trashed,
      getMimeType: () => mime,
      getBlob: () => ({
        getContentType: () => mime,
        getBytes: () => bytes.slice()
      })
    };
    driveFiles.set(id, f);
    return f;
  }
  makeDriveFileMock('QR-FILE-1', 'qr.png', [137, 80, 78, 71], 'image/png');
  makeDriveFileMock('STAGED-PHOTO-1', 'tee.jpg', [255, 216, 255, 224], 'image/jpeg');
  makeDriveFileMock('STAGED-PHOTO-2', 'tee-v2.jpg', [255, 216, 255, 224], 'image/jpeg');

  const cacheStore = new Map();
  let lockBusy = Boolean(opts.lockBusy);
  let lockFailCount = Number(opts.lockFailCount || 0);
  let flushShouldThrow = false;

  const spreadsheetMock = {
    getOwner: () => ({ getEmail: () => ownerEmail }),
    getSheetByName: (name) => {
      stats.getSheetByNameCalls++;
      const s = sheetsMap[name] || null;
      if (!s) return null;
      if (!s._wrapped) {
        const origGetRange = s.getRange;
        s.getRange = (r, c, nr, nc) => {
          const range = origGetRange(r, c, nr, nc);
          const origGetValues = range.getValues;
          range.getValues = () => {
            stats.getValuesCalls++;
            return origGetValues();
          };
          const origSetValues = range.setValues;
          range.setValues = (m) => {
            stats.setValuesCalls++;
            return origSetValues(m);
          };
          return range;
        };
        s._wrapped = true;
      }
      return s;
    }
  };

  const sandbox = {
    console,
    Date: FakeDate,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    Intl,
    __P1_CRASH_HOOK__: null,
    SpreadsheetApp: {
      openById: () => {
        stats.openByIdCalls++;
        return spreadsheetMock;
      },
      getActiveSpreadsheet: () => spreadsheetMock,
      flush: () => {
        stats.flushCalls++;
        if (flushShouldThrow) throw new Error('FLUSH_FAILED');
      }
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperties: () => {
          stats.getPropertiesCalls++;
          return Object.assign({}, scriptProperties);
        },
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(scriptProperties, k) ? scriptProperties[k] : null)
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          stats.lockAttempts++;
          if (lockBusy) return false;
          if (lockFailCount > 0) {
            lockFailCount--;
            return false;
          }
          stats.lockHeldNow = true;
          return true;
        },
        releaseLock: () => { stats.lockHeldNow = false; }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => {
          const entry = cacheStore.get(k);
          if (!entry) return null;
          if (entry.expiresAtMs !== null && fakeNowMs >= entry.expiresAtMs) {
            cacheStore.delete(k);
            return null;
          }
          return entry.value;
        },
        put: (k, v, ttlSec) => {
          const expiresAtMs = (typeof ttlSec === 'number' && ttlSec > 0) ? (fakeNowMs + ttlSec * 1000) : null;
          cacheStore.set(k, { value: String(v), expiresAtMs });
        },
        remove: (k) => { cacheStore.delete(k); }
      })
    },
    Utilities: {
      Charset: { UTF_8: 'UTF_8' },
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (msg, secret) => {
        const buf = crypto.createHmac('sha256', secret).update(String(msg), 'utf8').digest();
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      computeDigest: (_alg, msg) => {
        const buf = Buffer.isBuffer(msg)
          ? crypto.createHash('sha256').update(msg).digest()
          : Array.isArray(msg)
            ? crypto.createHash('sha256').update(Uint8Array.from(msg, (b) => (b < 0 ? b + 256 : b))).digest()
            : crypto.createHash('sha256').update(String(msg), 'utf8').digest();
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      base64EncodeWebSafe: (bytes) => {
        const u8 = Uint8Array.from(bytes, (b) => (b < 0 ? b + 256 : b));
        return Buffer.from(u8).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
      },
      base64Encode: (bytes) => {
        const u8 = Uint8Array.from(bytes, (b) => (b < 0 ? b + 256 : b));
        return Buffer.from(u8).toString('base64');
      },
      base64Decode: (str) => {
        const buf = Buffer.from(String(str), 'base64');
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      newBlob: (bytes, mime = 'application/octet-stream', name = 'blob') => ({
        getBytes: () => bytes.slice(),
        getContentType: () => mime,
        getName: () => name
      })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({
        _text: text,
        setMimeType: function () { return this; },
        getContent: function () { return this._text; }
      })
    },
    DriveApp: {
      Access: { PRIVATE: 'PRIVATE' },
      Permission: { NONE: 'NONE' },
      getFileById: (id) => {
        if (stats.lockHeldNow) stats.driveReadsInsideLock++;
        return driveFiles.get(id) || makeDriveFileMock(id, id, [137, 80, 78, 71], 'image/png');
      },
      getFolderById: (folderId) => ({
        createFile: (nameOrBlob, bytes, mime) => {
          if (stats.lockHeldNow) stats.driveWritesInsideLock++;
          if (driveWriteFail) throw new Error('DRIVE_WRITE_ERR');
          let name = nameOrBlob;
          let contentBytes = bytes;
          let contentMime = mime;
          if (nameOrBlob && typeof nameOrBlob === 'object' && typeof nameOrBlob.getBytes === 'function') {
            name = nameOrBlob.getName();
            contentBytes = nameOrBlob.getBytes();
            contentMime = nameOrBlob.getContentType();
          }
          const id = 'DRV-' + crypto.randomUUID().slice(0, 8);
          const f = makeDriveFileMock(id, name, contentBytes, contentMime);
          if (!driveFolders.has(folderId)) driveFolders.set(folderId, []);
          driveFolders.get(folderId).push(f);
          return f;
        },
        getFiles: () => {
          const list = (driveFolders.get(folderId) || []).slice();
          let idx = 0;
          return {
            hasNext: () => idx < list.length,
            next: () => list[idx++]
          };
        }
      })
    },
    MailApp: {
      getRemainingDailyQuota: () => mailQuota,
      sendEmail: (msg) => {
        if (mailQuota <= 0) throw new Error('QUOTA_EXCEEDED');
        mailQuota--;
        sentEmails.push(msg);
      }
    },
    UrlFetchApp: {
      fetch: (url, fetchOpts = {}) => {
        const method = String(fetchOpts.method || 'get').toLowerCase();
        if (url.startsWith('https://api.github.com/repos/')) {
          const pathPart = url.split('/contents/')[1];
          if (method === 'put') {
            const sha = crypto.createHash('sha1').update(pathPart + Date.now()).digest('hex');
            ghRepoFiles.set(pathPart, { sha, content: JSON.parse(fetchOpts.payload).content });
            return { getResponseCode: () => 201, getContentText: () => JSON.stringify({ commit: { sha } }) };
          }
          if (method === 'get') {
            const entry = ghRepoFiles.get(pathPart);
            if (!entry) return { getResponseCode: () => 404, getContentText: () => '{}' };
            return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ sha: entry.sha }) };
          }
          if (method === 'delete') {
            ghRepoFiles.delete(pathPart);
            return { getResponseCode: () => 200, getContentText: () => '{}' };
          }
        }
        if (url.startsWith('https://csvtestpage.pages.dev/')) {
          const p = url.replace('https://csvtestpage.pages.dev/', '');
          return { getResponseCode: () => (ghRepoFiles.has(p) ? 200 : 404), getContentText: () => '' };
        }
        return { getResponseCode: () => 404, getContentText: () => '{}' };
      }
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeUserEmail })
    }
  };

  vm.createContext(sandbox);
  for (const file of jsFiles) {
    const code = fs.readFileSync(path.join(APPS_SCRIPT_DIR, file), 'utf8');
    vm.runInContext(code, sandbox, { filename: `apps-script/${file}` });
  }

  const schemas = sandbox.TAB_SCHEMAS_;
  for (const [tabName, headers] of Object.entries(schemas)) {
    sheetsMap[tabName] = createMockSheet(tabName, [headers.slice()]);
  }

  return {
    vm: sandbox,
    sheets: sheetsMap,
    stats,
    getNowMs: () => fakeNowMs,
    setNowMs: (ms) => { fakeNowMs = ms; },
    advanceMs: (delta) => { fakeNowMs += delta; },
    setCrashHook: (fn) => { sandbox.__P1_CRASH_HOOK__ = fn; },
    clearCrashHook: () => { sandbox.__P1_CRASH_HOOK__ = null; },
    setLockBusy: (v) => { lockBusy = Boolean(v); },
    setLockFailCount: (n) => { lockFailCount = Number(n); },
    setFlushThrow: (v) => { flushShouldThrow = Boolean(v); },
    setDriveWriteFail: (v) => { driveWriteFail = Boolean(v); },
    setMailQuota: (n) => { mailQuota = Number(n); },
    setActiveUserEmail: (e) => { activeUserEmail = e; },
    getSentEmails: () => sentEmails.slice(),
    getDriveFolderFiles: (fid = 'TEST_RECEIPT_FOLDER_ID') => (driveFolders.get(fid) || []).slice(),
    getGhRepoFiles: () => ghRepoFiles,
    clearCache: () => { cacheStore.clear(); },
    callGet: (op) => {
      const out = sandbox.doGet({ parameter: { op } });
      return JSON.parse(out.getContent());
    },
    callPost: (body) => {
      const raw = typeof body === 'string' ? body : JSON.stringify(body);
      const out = sandbox.doPost({ postData: { contents: raw } });
      return JSON.parse(out.getContent());
    },
    seedRows: (tabName, rowObjects) => {
      const headers = schemas[tabName];
      const sheet = sheetsMap[tabName];
      for (const obj of rowObjects) {
        const arr = headers.map((h) => (obj[h] === undefined || obj[h] === null ? '' : obj[h]));
        sheet._rawRows.push(arr);
      }
    },
    setConfig: (key, value) => {
      const rows = sheetsMap.Config._rawRows;
      for (let i = 1; i < rows.length; i++) {
        if (rows[i][0] === key) {
          rows[i][1] = value;
          return;
        }
      }
      rows.push([key, value]);
    },
    dumpTable: (tabName) => {
      const headers = schemas[tabName];
      const raw = sheetsMap[tabName]._rawRows.slice(1);
      return raw.map((r) => {
        const obj = {};
        headers.forEach((h, idx) => {
          obj[h] = r[idx] === undefined || r[idx] === null ? '' : r[idx];
        });
        return obj;
      });
    }
  };
}

/**
 * Seed a complete standard shop fixture for Phase 1 tests.
 */
function seedStandardShop(rt, opts = {}) {
  const nowIso = new Date(rt.getNowMs()).toISOString();
  rt.seedRows('Config', [
    { key: 'shop_open', value: opts.shop_open !== undefined ? String(opts.shop_open) : 'true' },
    { key: 'policy_version', value: '2026-10-a' },
    { key: 'hold_hours', value: 48 },
    { key: 'reject_hold_hours', value: 24 },
    { key: 'late_evidence_days', value: 14 },
    { key: 'max_pending_per_contact', value: 2 },
    { key: 'max_submitted_per_contact', value: 1 },
    { key: 'max_units_per_order', value: 20 },
    { key: 'max_orders_per_hour', value: 60 }
  ]);
  rt.seedRows('Collections', [
    { collection_id: 'shiguang', title_zh: '时光', title_en: 'Time', sort_order: 1, active: true },
    { collection_id: 'archived', title_zh: '旧系列', title_en: 'Old', sort_order: 2, active: false }
  ]);
  rt.seedRows('Merch', [
    {
      sku_id: 'SG-TEE-M', item_id: 'SG-TEE', collection_id: 'shiguang',
      name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'M',
      price_rm: 45, description_zh: '棉质', description_en: 'Cotton',
      materials: '100% Cotton', size_guide_key: 'tee', is_public: true, active: true
    },
    {
      sku_id: 'SG-BAG', item_id: 'SG-BAG', collection_id: 'shiguang',
      name_zh: '帆布袋', name_en: 'Tote Bag', variant_label: 'Std',
      price_rm: 30, description_zh: '帆布', description_en: 'Canvas',
      materials: 'Canvas', size_guide_key: '', is_public: true, active: true
    },
    {
      sku_id: 'LISHIFU-M', item_id: 'LISHIFU', collection_id: 'shiguang',
      name_zh: '理事服', name_en: 'Committee Shirt', variant_label: 'M',
      price_rm: 50, description_zh: '内部', description_en: 'Internal',
      materials: 'Cotton', size_guide_key: '', is_public: false, active: true
    },
    {
      sku_id: 'NO-PRICE-SKU', item_id: 'NP', collection_id: 'shiguang',
      name_zh: '无价', name_en: 'No Price', variant_label: 'S',
      price_rm: '', description_zh: '', description_en: '',
      materials: '', size_guide_key: '', is_public: true, active: true
    },
    {
      sku_id: 'ARCH-ITEM', item_id: 'ARCH', collection_id: 'archived',
      name_zh: '下架品', name_en: 'Archived', variant_label: 'S',
      price_rm: 20, description_zh: '', description_en: '',
      materials: '', size_guide_key: '', is_public: true, active: true
    }
  ]);
  rt.seedRows('Operations', [
    { op_id: 'OP-OPEN-1', type: 'opening', ref: 'OPEN', status: 'committed', expected_lines: 4, created_at: nowIso, committed_at: nowIso }
  ]);
  rt.seedRows('StockLedger', [
    { entry_id: 'SL-O1', op_id: 'OP-OPEN-1', time: nowIso, sku_id: 'SG-TEE-M', delta: opts.teeStock !== undefined ? opts.teeStock : 10, reason: 'opening' },
    { entry_id: 'SL-O2', op_id: 'OP-OPEN-1', time: nowIso, sku_id: 'SG-BAG', delta: opts.bagStock !== undefined ? opts.bagStock : 5, reason: 'opening' },
    { entry_id: 'SL-O3', op_id: 'OP-OPEN-1', time: nowIso, sku_id: 'LISHIFU-M', delta: 5, reason: 'opening' },
    { entry_id: 'SL-O4', op_id: 'OP-OPEN-1', time: nowIso, sku_id: 'ARCH-ITEM', delta: 5, reason: 'opening' }
  ]);
  rt.seedRows('Slots', [
    {
      slot_id: 'S1', date: '2026-12-10', start: '18:00', end: '20:00',
      location: 'Block A', capacity_orders: opts.slotCapacity !== undefined ? opts.slotCapacity : 10,
      booking_cutoff: '2026-12-09T18:00:00.000Z', status: 'open', version: 1
    },
    {
      slot_id: 'S2', date: '2026-12-11', start: '18:00', end: '20:00',
      location: 'Block B', capacity_orders: 10,
      booking_cutoff: '2026-12-10T18:00:00.000Z', status: 'open', version: 1
    }
  ]);
  rt.seedRows('PaymentDestinations', [
    {
      dest_id: 'D1', recipient_name: 'Club Treasurer', qr_file_id: 'QR-FILE-1',
      fallback_details: 'Maybank 1234567890', status: 'current',
      effective_from: nowIso, content_hash: 'h1', instructions_version: 1
    }
  ]);
  rt.seedRows('Text', [
    { key: 'policy', zh: '政策', en: 'Policy', ms: 'Dasar' },
    { key: 'privacy_notice', zh: '隐私', en: 'Privacy', ms: 'Privasi' }
  ]);
}

module.exports = { createPhase1Runtime, assertFlatGlobalNamespace, assertUniqueGlobals, seedStandardShop };
