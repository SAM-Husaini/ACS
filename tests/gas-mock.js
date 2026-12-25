// A small in-memory stand-in for the Apps Script services Code.gs uses, so the backend can be tested with Node.
// Only dummy data is ever used with it. Nothing here talks to Google or AiSensy.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function makeSheet(name, strict) {
  const data = []; // array of rows (arrays)
  const grid = strict ? { rows: 1000, cols: 26 } : { rows: Infinity, cols: Infinity }; // a real new sheet has edges, and getRange beyond them throws
  const width = () => data.reduce((m, r) => Math.max(m, r.length), 0);
  const sheet = {
    name, data,
    getName: () => name,
    getLastRow: () => { for (let i = data.length - 1; i >= 0; i--) if (data[i].some(v => v !== '' && v != null)) return i + 1; return 0; },
    getLastColumn: () => width(),
    appendRow: (row) => { data.splice(sheet.getLastRow(), 0, row.slice()); return sheet; },
    insertRowBefore: (r) => { data.splice(r - 1, 0, []); return sheet; },
    deleteRow: (r) => { data.splice(r - 1, 1); grid.rows--; return sheet; },
    setFrozenRows: () => sheet, setColumnWidth: () => sheet,
    clear: () => { data.length = 0; return sheet; },
    getMaxRows: () => grid.rows, getMaxColumns: () => grid.cols, insertRowsAfter: (r, n) => { grid.rows += n; return sheet; }, insertColumnsAfter: (c, n) => { grid.cols += n; return sheet; },
    getRange: (r, c, nr = 1, nc = 1) => { if (r + nr - 1 > grid.rows || c + nc - 1 > grid.cols) throw new Error('The coordinates of the range are outside the dimensions of the sheet.'); return makeRange(data, r, c, nr, nc); },
    getDataRange: () => makeRange(data, 1, 1, Math.max(1, data.length), Math.max(1, width())),
  };
  return sheet;
}
function makeRange(data, r, c, nr, nc) {
  const ensure = (i) => { while (data.length < i) data.push([]); };
  const norm = v => (typeof v === 'string' && v.startsWith("'")) ? v.slice(1) : v; // Sheets drops the text-forcing apostrophe
  const range = {
    getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = data[r - 1 + i] || []; const o = []; for (let j = 0; j < nc; j++) { const v = row[c - 1 + j]; o.push(v == null ? '' : v); } out.push(o); } return out; },
    getValue: () => range.getValues()[0][0],
    setValues: (vals) => { ensure(r - 1 + vals.length); vals.forEach((row, i) => { const t = data[r - 1 + i]; row.forEach((v, j) => { while (t.length < c - 1 + j) t.push(''); t[c - 1 + j] = norm(v); }); }); return range; },
    setValue: (v) => range.setValues([[v]]),
    setNumberFormat: () => range, setFontSize: () => range, setFontWeight: () => range,
  };
  return range;
}

function createEnv(opts = {}) {
  const sheets = {};
  const props = Object.assign({}, opts.props || {});
  const cache = {}; // key -> {v, exp}
  const fetches = [];
  const triggers = [];
  const flushes = { n: 0 };
  const mails = []; const mailQuota = { left: opts.mailQuota == null ? 1500 : opts.mailQuota };
  let fetchResponder = opts.fetchResponder || (() => 200);
  let now = opts.now || null;
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => { const sh = makeSheet(n, !!opts.file); sh.setName = (to) => { delete sheets[sh.name]; sh.name = to; sheets[to] = sh; return sh; }; sh.getName = () => sh.name; return (sheets[n] = sh); },
  };
  const RealDate = Date;
  class FakeDate extends RealDate {
    static [Symbol.hasInstance](v) { return Object.prototype.toString.call(v) === '[object Date]'; }
    constructor(...a) { if (a.length === 0 && now != null) super(now); else super(...a); }
    static now() { return now != null ? now : RealDate.now(); }
  }
  const ctx = {
    console, JSON, Math, Number, String, Object, Array, isNaN, parseInt, encodeURIComponent, RegExp, Error,
    Date: FakeDate,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush: () => { flushes.n++; }, getUi: () => { throw new Error('no UI in tests'); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; },
      getProperties: () => Object.assign({}, props), setProperties: (kv) => { Object.assign(props, kv); }, deleteProperty: k => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({
      get: k => { const e = cache[k]; if (!e) return null; if (e.exp < FakeDate.now()) { delete cache[k]; return null; } return e.v; },
      put: (k, v, ttl) => { cache[k] = { v: String(v), exp: FakeDate.now() + (ttl || 600) * 1000 }; },
      remove: k => { delete cache[k]; },
    }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    UrlFetchApp: { fetch: (url, o) => { const body = JSON.parse(o.payload); fetches.push({ url, body }); const code = fetchResponder(body); return { getResponseCode: () => code, getContentText: () => '{}' }; } },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, f) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value])); if (f === 'd MMMM') return new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'long' }).format(d); return f === 'H' ? String(Number(p.hour)) : p.year + '-' + p.month + '-' + p.day; },
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(String(s), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ content: s, setMimeType() { return this; }, getContent() { return this.content; } }) },
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => { const i = triggers.indexOf(t); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: (fn) => { const t = { fn, spec: {}, getHandlerFunction: () => fn }; const b = {
        timeBased: () => b, everyDays: (n) => { t.spec.everyDays = n; return b; }, everyHours: (n) => { t.spec.everyHours = n; return b; }, atHour: (h) => { t.spec.atHour = h; return b; },
        inTimezone: (z) => { t.spec.tz = z; return b; }, after: (ms) => { t.spec.after = ms; return b; }, create: () => { triggers.push(t); return t; } }; return b; },
    },
    Logger: { log: () => {} }, Set,
    MailApp: { getRemainingDailyQuota: () => mailQuota.left, sendEmail: m => { if (mailQuota.left < 1) throw new Error('quota'); mailQuota.left--; mails.push(m); } },
  };
  vm.createContext(ctx);
  const src = fs.readFileSync(path.join(__dirname, '..', 'backend', opts.file || 'Code.gs'), 'utf8');
  vm.runInContext(src + '\n;this.__api = ' + (opts.exports || '{ doGet, doPost, importRoster_, sendInvites_, launch_, normPhone_, normGroup_, refreshStatus, dailyReminders, dailyRemindersMore, installTriggers, summary_, council_, archiveCodes_, flushAnswers, scrubAnswers_, pendingAnswers_ }') + ';', ctx);
  const api = ctx.__api;
  return {
    api, sheets, props, cache, fetches, mails, mailQuota,
    setFetch: f => { fetchResponder = f; },
    setNow: t => { now = t; if (!opts.file) vm.runInContext('T0 = Date.now()', ctx); }, // a jump in time is a new execution
    newRun: () => vm.runInContext('T0 = Date.now()', ctx),
    advance: ms => { now = (now != null ? now : RealDate.now()) + ms; }, // time passing inside one execution
    triggers, flushes,
    get: (q) => JSON.parse(api.doGet({ parameter: q }).getContent()),
    post: (b) => JSON.parse(api.doPost({ postData: { contents: JSON.stringify(b) } }).getContent()),
    sheet: (n) => sheets[n],
    rowsOf: (n) => { const s = sheets[n]; if (!s) return []; const [h, ...rest] = s.data; return rest.filter(r => r.some(v => v !== '')).map(r => Object.fromEntries(h.map((k, i) => [k, r[i] == null ? '' : r[i]]))); },
  };
}
module.exports = { createEnv };
