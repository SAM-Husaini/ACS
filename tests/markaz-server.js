// Serves markaz/ with its backend pointed at Markaz.gs on the in-memory Apps Script stand-in. Emails are captured, never sent.
// Usage: node tests/markaz-server.js [port] [number of invented pledges]
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { createEnv } = require('./gas-mock');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', mp3: 'audio/mpeg' };

function seed(env, n) {   // invented people, always the same ones
  let s = 11; const r = () => (s = s * 16807 % 2147483647) / 2147483647, one = a => a[Math.floor(r() * a.length)], base = new Date().getFullYear() + 1;
  for (let i = 0; i < n; i++) {
    const who = { name: 'Sample Person ' + (i + 1), mobile: String(9100000000 + i), email: `sample${i}@example.com`, age: one(['18 to 29', '30 to 44', '30 to 44', '45 to 59', '45 to 59', '60 and over']), gender: one(['Male', 'Female']), job: one(['Salaried', 'Business owner', 'Homemaker', 'Retired']), passport: r() < .05 ? 'Foreign or OCI' : 'Indian', area: 'Sector ' + (40 + i % 20) };
    const help = r() < .3 ? ['My time'] : r() < .1 ? ['Legal and title work'] : [], srcs = r() < .35 ? [{ who: [one(['A friend', 'Family', 'My employer or business'])], place: [one(['Delhi and NCR', 'Elsewhere in India', 'Elsewhere in India'])], amount: one([50000, 100000, 500000]), by: base + '-09', stage: one(['I have not asked yet', 'I have spoken to them', 'They have agreed']) }] : [];
    const off = Math.floor(r() * r() * 18), k = Math.max(2027 * 12 + 1, new Date().getFullYear() * 12 + new Date().getMonth() + 1) + off;
    const b = { action: 'send', cid: 's' + i, amount: one([10000, 25000, 50000, 50000, 100000, 100000, 200000, 500000, 500000, 1000000, 2500000]), start: `${Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}`, n: one([1, 1, 3, 6, 12, 18].filter(n => off + n <= 18)), sure: one(['certain', 'likely', 'likely', 'hope']), kind: one(['gift', 'gift', 'gift', 'gift', 'khums', 'loan']), help, srcs, who, ok: true, agree: true, link: one(['academy', 'ladies-wing', 'council']) };
    const t = env.post(b); env.post({ action: 'verify', cid: b.cid, token: t.token, code: env.mails.filter(m => /code$/.test(m.subject)).at(-1).subject.slice(0, 6) });
  }
  env.rowsOf('Pledges').forEach((p, i) => { if (i % 12 === 0) env.sheets.Payments.appendRow([new Date(), p.id, Math.round(p.amount / p.n), '', '']); if (p.amount >= 1000000 && i % 3) env.post({ action: 'mark', key: env.props.PRESIDENT_KEY, id: p.id, what: 'confirm', u: p.updatedAt }); });
}
function start(port = 8770, n = 0, props = {}) {
  const env = createEnv({ file: 'Markaz.gs', exports: '{ doGet, doPost, setup, hourly }', mailQuota: 1e6, props: Object.assign({ MODE: 'live', PRESIDENT_KEY: 'names-key-for-tests-000', SECRETARY_KEY: 'secretary-key-for-test-0', COUNCIL_KEY: 'council-key-for-tests-0' }, props) });
  env.api.setup(); seed(env, n); env.down = false; env.delay = 0;
  const root = path.join(__dirname, '..');
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://localhost'), send = (c, b, t) => { res.writeHead(c, { 'content-type': t || 'application/json', 'access-control-allow-origin': '*' }); res.end(b); };
    if (u.pathname === '/exec') { let b = ''; req.on('data', c => b += c); req.on('end', () => setTimeout(() => env.down ? res.destroy() : send(200, (req.method === 'GET' ? env.api.doGet({ parameter: Object.fromEntries(u.searchParams) }) : env.api.doPost({ postData: { contents: b } })).getContent()), env.delay)); return; }
    if (u.pathname === '/markaz/config.js') return send(200, `window.MARKAZ={endpoint:'http://localhost:${port}/exec',url:'http://localhost:${port}/markaz/'};`, TYPES.js);
    const f = path.join(root, path.normalize(u.pathname.replace(/\/$/, '/index.html')));
    if (f.startsWith(root + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile()) {
      const all = fs.readFileSync(f), type = TYPES[f.split('.').pop()] || 'application/octet-stream', r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');   // browsers seek in audio by asking for a part of it
      if (!r) return send(200, all, type);
      const from = +r[1], to = r[2] ? +r[2] : all.length - 1; res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${all.length}` }); return res.end(all.subarray(from, to + 1));
    }
    send(404, 'not found', 'text/plain');
  });
  return new Promise(ok => server.listen(port, () => ok({ server, env, code: () => env.mails.filter(m => /code$/.test(m.subject)).at(-1).subject.slice(0, 6) })));
}
module.exports = { start };
if (require.main === module) start(Number(process.argv[2]) || 8770, Number(process.argv[3]) || 60).then(() => console.log('http://localhost:' + (process.argv[2] || 8770) + '/markaz/'));
