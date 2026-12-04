/**
 * ACS Surveys 2026: Apps Script backend, v3.0 (9 Nov 2026).
 * Two audiences, two registers: ACS Members (ACS) and Shia Community, Gurgaon (SG).
 *
 * Deploy as Web app: Execute as "Me" (the ACS Google account), Who has access: "Anyone". After pasting this file, Deploy > Manage deployments > edit > New version.
 * Script properties (Project Settings > Script properties):
 *   COUNCIL_KEY   private passcode for the Council view (unchanged from v2)
 *   APP_URL       the live app, e.g. https://sam-husaini.github.io/ACS/   (used to build personal links)
 *   WA_KEY        AiSensy API key (optional until the WhatsApp Business API account is live; sends are skipped without it)
 *   WA_INVITE, WA_REMIND, WA_THANKS, WA_DIGEST   AiSensy campaign names for the four approved templates
 *   DIGEST_TO     SAM's WhatsApp number in international format without +, e.g. 918448705866
 *
 * Sheets (created on first use):
 *   Responses     ACS answers: submittedAt | durationSec | q01 … q18 | q19_keep | q19_change | age | gender | name | cid | code | ua   (code is left blank from v3: the register never carries the link)
 *   Responses_SG  SG answers:  submittedAt | durationSec | s01 … s14 | s15_keep | s15_start | age | gender | years | name | cid | code | ua
 *   Events        at | cid | event | idx | g                                   (open, start, q, sent: anonymous drop-off tracking)
 *   Codes         code | name | phone | note | group | sentAt | boundCid | boundAt | usedAt | remindedAt | reminded2At | thankedAt
 *                 One row per personal link. Names and phones live here only. boundCid pins the link to the first phone that opens it; usedAt marks the answer.
 *   Dashboard     written by the menu > Refresh dashboard
 *
 * Rules: the public summary serves counts only, per group. Names and comments go only to the Council view with the key.
 *        A link works once (usedAt) and on one phone (boundCid). The same phone resending the same link gets an idempotent receipt.
 *        The survey closes at CLOSE_AT; later answers are refused with closed:true (admin test rows are always accepted and never stored).
 */
const CLOSE_AT = '2026-11-25T18:30:00Z'; // midnight IST at the end of 25 November 2026
const EVENTS = 'Events', CODES = 'Codes';
const GROUPS = {
  ACS: { sheet: 'Responses', qids: ['q01','q02','q03','q04','q05','q06','q06b','q07','q08','q09','q10','q11','q12','q13','q14','q15','q16','q17','q18'], multi: { q04:1, q15:1, q16:1, q17:1 }, open: 'q19', openCols: ['q19_keep','q19_change'], tail: ['age','gender','name','cid','code','ua'], years: false, label: 'ACS Members' },
  SG:  { sheet: 'Responses_SG', qids: ['s01','s02','s03','s04','s05','s06','s07','s08','s09','s10','s11','s12','s13','s14'], multi: { s02:1, s08:1, s10:1, s11:1, s12:1, s13:1, s14:1 }, open: 's15', openCols: ['s15_keep','s15_start'], tail: ['age','gender','years','name','cid','code','ua'], years: true, label: 'Shia Community, Gurgaon' }
};
const EHEADER = ['at','cid','event','idx','g'];
const CHEADER = ['code','name','phone','note','group','sentAt','boundCid','boundAt','usedAt','remindedAt','reminded2At','thankedAt'];

function header_(G){ return ['submittedAt','durationSec'].concat(G.qids).concat(G.openCols).concat(G.tail); }
function grp_(g){ return GROUPS[String(g||'').toUpperCase()] ? String(g).toUpperCase() : 'ACS'; }
function groupOfCode_(code, fallback){ if (/^SG/i.test(code||'')) return 'SG'; if (/^ACS/i.test(code||'')) return 'ACS'; return grp_(fallback); }
function closed_(){ return Date.now() > Date.parse(CLOSE_AT); }
function out_(obj){ return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function sheet_(name, header){
  const ss = SpreadsheetApp.getActiveSpreadsheet(); let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); if (header) { sh.appendRow(header); sh.setFrozenRows(1); } }
  else if (header && sh.getLastColumn() < header.length) { sh.getRange(1,1,1,header.length).setValues([header]); } // extend an older header in place
  return sh;
}
function colIndex_(sh){ const h = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0]; const c = {}; h.forEach((x,i)=>c[x]=i); return c; }
function prop_(k){ return PropertiesService.getScriptProperties().getProperty(k) || ''; }

/* ---------- Codes: one row per personal link ---------- */
function codesIndex_(){ // { code: {row, data} }
  const sh = sheet_(CODES, CHEADER); const col = colIndex_(sh); const last = sh.getLastRow(); const idx = {};
  if (last < 2) return { sh, col, idx, rows: [] };
  const rows = sh.getRange(2,1,last-1,sh.getLastColumn()).getValues();
  rows.forEach((r,i) => { const c = String(r[col.code]||'').trim().toUpperCase(); if (c) idx[c] = { row: i+2, r }; });
  return { sh, col, idx, rows };
}
function setCell_(sh, col, row, name, value){ if (col[name] == null) return; sh.getRange(row, col[name]+1).setValue(value); }

/* ---------- HTTP ---------- */
function doPost(e) {
  try {
    const p = JSON.parse(e.postData.contents || '{}');
    if (p.action === 'ping') return ping_(p);
    return submit_(p);
  } catch (err) { return out_({ ok:false, error:String(err) }); }
}
function doGet(e) {
  const q = (e && e.parameter) || {}; const action = q.action || 'summary'; const g = grp_(q.g);
  if (action === 'summary') {
    const cache = CacheService.getScriptCache(); const key = 'summary:' + g; let s = cache.get(key);
    if (!s) { s = JSON.stringify(summary_(g)); cache.put(key, s, 15); }
    return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'council') {
    const key = prop_('COUNCIL_KEY');
    if (!key || q.key !== key) return out_({ ok:false, error:'key' });
    return out_(council_(g));
  }
  if (action === 'open') return open_(q);
  return out_({ error:'unknown action' });
}

function ping_(p){
  if (p.test) return out_({ ok:true, test:true });
  const ev = String(p.event || '').slice(0,20); if (!ev) return out_({ ok:false });
  sheet_(EVENTS, EHEADER).appendRow([new Date().toISOString(), String(p.cid||'').slice(0,40), ev, p.idx == null ? '' : Number(p.idx), grp_(p.g)]);
  return out_({ ok:true });
}

/** The app calls this on every open of a personal link: binds the link to the first phone, refuses others. */
function open_(q){
  const code = String(q.code||'').trim().toUpperCase(), cid = String(q.cid||'').slice(0,40);
  if (!code || !cid) return out_({ ok:false, error:'unknown' });
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const C = codesIndex_(); const hit = C.idx[code]; if (!hit) return out_({ ok:false, error:'unknown', closed: closed_() });
    const bound = String(hit.r[C.col.boundCid]||''), used = String(hit.r[C.col.usedAt]||'');
    if (used) return bound === cid ? out_({ ok:true, used:true, closed: closed_() }) : out_({ ok:false, error:'used', closed: closed_() });
    if (!bound) { setCell_(C.sh, C.col, hit.row, 'boundCid', cid); setCell_(C.sh, C.col, hit.row, 'boundAt', new Date().toISOString()); return out_({ ok:true, bound:true, closed: closed_() }); }
    if (bound === cid) return out_({ ok:true, closed: closed_() });
    return out_({ ok:false, error:'device', closed: closed_() });
  } finally { lock.releaseLock(); }
}

function submit_(p){
  if (p.test) return out_({ ok:true, test:true });            // admin test devices never count
  if (closed_()) return out_({ ok:false, closed:true });
  const cid = String(p.cid || '').slice(0,40), code = String(p.code || '').trim().toUpperCase();
  const g = groupOfCode_(code, p.g); const G = GROUPS[g];
  const sh = sheet_(G.sheet, header_(G)); const col = colIndex_(sh);
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  let phone = '';
  try {
    // the personal link: must exist, must be unused, must be this phone's
    if (!code) return out_({ ok:false, error:'code' });
    const C = codesIndex_(); const hit = C.idx[code]; if (!hit) return out_({ ok:false, error:'code' });
    const bound = String(hit.r[C.col.boundCid]||''), used = String(hit.r[C.col.usedAt]||'');
    if (used) return bound === cid ? out_({ ok:true, dup:'cid' }) : out_({ ok:false, dup:'code' });
    if (bound && bound !== cid) return out_({ ok:false, error:'device' });
    const a = p.answers || {};
    const row = [p.submittedAt || new Date().toISOString(), p.durationSec || ''];
    G.qids.forEach(id => { const v = a[id]; row.push(Array.isArray(v) ? v.join(' | ') : (v || '')); });
    const op = a[G.open] || {}; row.push(op.keep || '', op.change || '');
    const ab = a.about || {}; row.push(ab.age || '', ab.gender || ''); if (G.years) row.push(ab.years || '');
    row.push(ab.name || '', cid, '', String(p.ua||'').slice(0,80));   // code column stays blank: the register never carries the link
    sh.appendRow(row);
    const now = new Date().toISOString();
    setCell_(C.sh, C.col, hit.row, 'usedAt', now); if (!bound) { setCell_(C.sh, C.col, hit.row, 'boundCid', cid); setCell_(C.sh, C.col, hit.row, 'boundAt', now); }
    phone = String(hit.r[C.col.phone]||'');
    sheet_(EVENTS, EHEADER).appendRow([now, cid, 'sent', '', g]);
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().remove('summary:' + g);
  // thank-you on WhatsApp, if the Business API is connected (never blocks the receipt)
  try { if (phone) { const C2 = codesIndex_(); const h2 = C2.idx[code]; if (h2 && !String(h2.r[C2.col.thankedAt]||'')) { if (sendWA_(phone, prop_('WA_THANKS'), [])) setCell_(C2.sh, C2.col, h2.row, 'thankedAt', new Date().toISOString()); } } } catch (e) {}
  return out_({ ok:true, receipt: Utilities.getUuid().slice(0,8) });
}

/* ---------- reading the registers ---------- */
function rows_(G){ const sh = sheet_(G.sheet, header_(G)); const col = colIndex_(sh); const rows = sh.getLastRow() > 1 ? sh.getRange(2,1,sh.getLastRow()-1,sh.getLastColumn()).getValues() : []; return { sh, col, rows }; }
function codeStats_(g){ const C = codesIndex_(); let total = 0, used = 0; const pending = [];
  C.rows.forEach(r => { if (grp_(r[C.col.group]) !== g || !r[C.col.code]) return; total++; if (String(r[C.col.usedAt]||'')) used++; else pending.push(String(r[C.col.name] || r[C.col.code])); });
  return { total, used, pending }; }

function summary_(g) {
  g = grp_(g); const G = GROUPS[g]; const { col, rows } = rows_(G);
  const counts = {}; G.qids.forEach(id => counts[id] = {});
  const age = {}, gender = {}, years = {}, dayMap = {}; let comments = 0;
  rows.forEach(r => {
    G.qids.forEach(id => { const v = String(r[col[id]] || ''); if (!v) return; (G.multi[id] ? v.split(' | ') : [v]).forEach(o => { counts[id][o] = (counts[id][o] || 0) + 1; }); });
    const ag = String(r[col.age] || ''); if (ag) age[ag] = (age[ag] || 0) + 1;
    const gd = String(r[col.gender] || ''); if (gd) gender[gd] = (gender[gd] || 0) + 1;
    if (G.years) { const y = String(r[col.years] || ''); if (y) years[y] = (years[y] || 0) + 1; }
    if (String(r[col[G.openCols[0]]] || '') || String(r[col[G.openCols[1]]] || '')) comments++;
    const d = String(r[col.submittedAt] || '').slice(0,10); if (d) dayMap[d] = (dayMap[d] || 0) + 1;
  });
  const dayLabels = Object.keys(dayMap).sort(); const days = dayLabels.map(k => dayMap[k]);
  const ev = sheet_(EVENTS, EHEADER); const erows = ev.getLastRow() > 1 ? ev.getRange(2,1,ev.getLastRow()-1,5).getValues().filter(r => grp_(r[4]) === g) : [];
  const startedSet = {}, sentSet = {}; erows.forEach(r => { if (r[2] === 'start') startedSet[r[1]] = 1; if (r[2] === 'sent') sentSet[r[1]] = 1; });
  const started = Object.keys(startedSet).filter(c => !sentSet[c]).length;
  const stage = { open:{}, start:{}, q5:{}, q10:{}, q15:{}, sent:{} };
  erows.forEach(r => { const e = String(r[2]), cid = String(r[1] || ''); if (!cid) return;
    if (e === 'open') stage.open[cid] = 1; else if (e === 'start') stage.start[cid] = 1; else if (e === 'sent') stage.sent[cid] = 1;
    else if (e === 'q') { const i = Number(r[3]); if (i >= 5) stage.q5[cid] = 1; if (i >= 10) stage.q10[cid] = 1; if (i >= 15) stage.q15[cid] = 1; } });
  const funnel = {}; Object.keys(stage).forEach(k => funnel[k] = Object.keys(stage[k]).length);
  ['open','start','q5','q10','q15'].forEach(k => { funnel[k] = Math.max(funnel[k], funnel.sent); });
  const cs = codeStats_(g);
  return { g, n: rows.length, counts, age, gender, years, days, dayLabels, comments, started, funnel, memberTotal: cs.total, closed: closed_(), closeAt: CLOSE_AT, updated: new Date().toISOString() };
}

function council_(g) {
  g = grp_(g); const G = GROUPS[g]; const base = summary_(g); const { col, rows } = rows_(G);
  const comments = [], commitments = [], out = [];
  rows.forEach(r => {
    const a = {}; G.qids.forEach(id => { const v = String(r[col[id]] || ''); if (!v) return; a[id] = G.multi[id] ? v.split(' | ') : v; });
    if (out.length < 2000) out.push({ at: String(r[col.submittedAt]), dur: Number(r[col.durationSec]) || 0, age: String(r[col.age] || ''), gender: String(r[col.gender] || ''), years: G.years ? String(r[col.years] || '') : '', a });
    const keep = String(r[col[G.openCols[0]]] || ''), change = String(r[col[G.openCols[1]]] || '');
    if (keep || change) comments.push({ at: String(r[col.submittedAt]).slice(0,10), keep, change });
    const name = String(r[col.name] || '');
    if (name) commitments.push(g === 'SG'
      ? { name, families: '', help: String(r[col.s13] || ''), contribute: String(r[col.s11] || '') }
      : { name, families: String(r[col.q18] || ''), help: String(r[col.q16] || ''), contribute: String(r[col.q17] || '') });
  });
  const cs = codeStats_(g);
  return Object.assign(base, { ok:true, comments, commitments, pending: cs.pending, rows: out });
}

/* ---------- WhatsApp Business API via AiSensy (optional; every send is skipped without WA_KEY) ---------- */
function sendWA_(phone, campaign, params, media){
  const key = prop_('WA_KEY'); if (!key || !campaign || !phone) return false;
  const dest = String(phone).replace(/\D/g,''); if (dest.length < 10) return false;
  const body = { apiKey: key, campaignName: campaign, destination: dest, userName: 'ACS Gurgaon', templateParams: params || [] };
  if (media) body.media = media;
  try {
    const r = UrlFetchApp.fetch('https://backend.aisensy.com/campaign/t1/api/v2', { method:'post', contentType:'application/json', payload: JSON.stringify(body), muteHttpExceptions:true });
    return r.getResponseCode() < 300;
  } catch (e) { return false; }
}
function link_(code){ const base = prop_('APP_URL') || 'https://sam-husaini.github.io/ACS/'; return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'm=' + encodeURIComponent(code); }

/** Daily at 10:00 IST (installTriggers): day-3 reminder to unused links, and a last call the day before closing. */
function dailyReminders(){
  if (closed_()) return;
  const C = codesIndex_(); const now = Date.now(); const lastCall = now > Date.parse(CLOSE_AT) - 36*3600*1000; // from 06:30 IST on 24 Nov
  C.rows.forEach((r,i) => {
    const code = String(r[C.col.code]||''), phone = String(r[C.col.phone]||''), sent = String(r[C.col.sentAt]||''); if (!code || !phone || !sent) return;
    if (String(r[C.col.usedAt]||'')) return;
    const name = String(r[C.col.name]||'').split(' ')[0] || 'Salaam';
    if (!String(r[C.col.remindedAt]||'') && now - Date.parse(sent) >= 3*86400*1000) { if (sendWA_(phone, prop_('WA_REMIND'), [name, link_(code)])) setCell_(C.sh, C.col, i+2, 'remindedAt', new Date().toISOString()); }
    else if (lastCall && String(r[C.col.remindedAt]||'') && !String(r[C.col.reminded2At]||'')) { if (sendWA_(phone, prop_('WA_REMIND'), [name, link_(code)])) setCell_(C.sh, C.col, i+2, 'reminded2At', new Date().toISOString()); }
  });
}
/** Nightly at 21:00 IST: a one-line digest to SAM. */
function nightlyDigest(){
  const to = prop_('DIGEST_TO'); if (!to) return;
  const a = summary_('ACS'), s = summary_('SG'); const ca = codeStats_('ACS'), cs = codeStats_('SG');
  const today = new Date().toISOString().slice(0,10); const ta = a.dayLabels.indexOf(today) >= 0 ? a.days[a.dayLabels.indexOf(today)] : 0, ts = s.dayLabels.indexOf(today) >= 0 ? s.days[s.dayLabels.indexOf(today)] : 0;
  sendWA_(to, prop_('WA_DIGEST'), [String(a.n) + ' of ' + ca.total + ' (+' + ta + ' today)', String(s.n) + ' of ' + cs.total + ' (+' + ts + ' today)']);
}
function installTriggers(){
  ScriptApp.getProjectTriggers().forEach(t => { if (['dailyReminders','nightlyDigest'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyReminders').timeBased().everyDays(1).atHour(10).inTimezone('Asia/Kolkata').create();
  ScriptApp.newTrigger('nightlyDigest').timeBased().everyDays(1).atHour(21).inTimezone('Asia/Kolkata').create();
}

/* ---------- Codes: make, mark sent, export links ---------- */
function newCode_(g){ const al = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += al[Math.floor(Math.random()*al.length)]; return (g === 'SG' ? 'SG-' : 'ACS-') + s; }
/** Fills blank codes on the Codes sheet. Group column decides the prefix (blank = ACS). */
function makeCodes() {
  const C = codesIndex_(); const sh = C.sh, col = C.col; const seen = {}; Object.keys(C.idx).forEach(k => seen[k] = 1);
  C.rows.forEach((r,i) => { if (r[col.code] || !(r[col.name] || r[col.phone])) return; let c; do { c = newCode_(grp_(r[col.group])); } while (seen[c]); seen[c] = 1; sh.getRange(i+2, col.code+1).setValue(c); });
}
/** Stamps sentAt now on every row that has a code and no sentAt: run it right after the invitations go out. */
function markSentNow(){ const C = codesIndex_(); const now = new Date().toISOString(); C.rows.forEach((r,i) => { if (r[C.col.code] && !String(r[C.col.sentAt]||'')) setCell_(C.sh, C.col, i+2, 'sentAt', now); }); }
/** Writes a Links sheet: name, phone, group, personal link, click-to-chat URL (for manual sending if ever needed). */
function writeLinks(){
  const C = codesIndex_(); const ss = SpreadsheetApp.getActiveSpreadsheet(); let d = ss.getSheetByName('Links'); if (!d) d = ss.insertSheet('Links'); d.clear();
  const out = [['name','phone','group','link','whatsapp']];
  C.rows.forEach(r => { const code = String(r[C.col.code]||''); if (!code) return; const ph = String(r[C.col.phone]||'').replace(/\D/g,''); const link = link_(code);
    out.push([r[C.col.name], ph, grp_(r[C.col.group]), link, ph ? 'https://wa.me/' + ph + '?text=' + encodeURIComponent(link) : '']); });
  d.getRange(1,1,out.length,5).setValues(out); d.setFrozenRows(1);
}

/** Menu in the spreadsheet. */
function onOpen() { SpreadsheetApp.getUi().createMenu('ACS Survey').addItem('Refresh dashboard', 'refreshDashboard').addItem('Make codes for new rows', 'makeCodes').addItem('Write Links sheet', 'writeLinks').addItem('Mark invitations as sent now', 'markSentNow').addItem('Install daily reminders and digest', 'installTriggers').addToUi(); }

/** Writes the Dashboard sheet: both groups, counts and shares per question. */
function refreshDashboard() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(); let d = ss.getSheetByName('Dashboard'); if (!d) d = ss.insertSheet('Dashboard'); d.clear();
  const out = [['ACS Surveys 2026: Council dashboard', '', '', ''], ['Refreshed', new Date().toLocaleString('en-GB'), '', ''], ['', '', '', '']];
  ['ACS','SG'].forEach(g => {
    const G = GROUPS[g]; const { col, rows } = rows_(G); const cs = codeStats_(g);
    out.push([G.label, '', '', '']);
    out.push(['Responses', rows.length, cs.total ? 'of ' + cs.total + ' invited' : '', cs.total ? Math.round(rows.length/cs.total*100) + '%' : '']);
    const satKey = g === 'SG' ? 's03' : 'q01'; const SATW = {'Very satisfied':100,'Satisfied':75,'Neither':50,'Dissatisfied':25,'Very dissatisfied':0};
    let sat = 0, satN = 0; rows.forEach(r => { const w = SATW[String(r[col[satKey]])]; if (w != null) { sat += w; satN++; } });
    out.push(['Satisfaction index (0 to 100)', satN ? Math.round(sat/satN) : '', '', '']);
    out.push(['', '', '', '']);
    G.qids.forEach(id => {
      const counts = {}; let answered = 0;
      rows.forEach(r => { const v = String(r[col[id]] || ''); if (!v) return; answered++; (G.multi[id] ? v.split(' | ') : [v]).forEach(o => counts[o] = (counts[o] || 0) + 1); });
      out.push([id, 'Count', G.multi[id] ? 'Share of all responses' : 'Share of those who answered', '']);
      const denom = G.multi[id] ? Math.max(1, rows.length) : Math.max(1, answered);
      Object.keys(counts).sort((a,b) => counts[b] - counts[a]).forEach(o => out.push([o, counts[o], Math.round(counts[o]/denom*100) + '%', '']));
      out.push(['', '', '', '']);
    });
    out.push(['', '', '', '']);
  });
  d.getRange(1,1,out.length,4).setValues(out);
  d.getRange(1,1).setFontSize(14).setFontWeight('bold'); d.setColumnWidth(1, 320); d.setFrozenRows(1);
}
