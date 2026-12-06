// Serves the app with its backend URL pointed at Code.gs running on the in-memory Apps Script mock.
// AiSensy is mocked: OTP messages are captured, never sent. Dummy names and numbers only.
// Usage: node tests/e2e-server.js [port]   then open http://localhost:PORT/?m=<code printed below>
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createEnv } = require('./gas-mock');

function start(port = 8765, extraProps = {}) {
  const env = createEnv({ props: Object.assign({ COUNCIL_KEY: 'council-test', APP_URL: `http://localhost:${port}/`, WA_KEY: 'dummy-key', WA_OTP: 'acs_otp', WA_INVITE_ACS: 'acs_invite_members', WA_INVITE_SG: 'acs_invite_community', VIDEO_URL: 'https://youtu.be/DUMMY', CLOSE_AT: '2099-01-01T00:00:00Z' }, extraProps) });
  env.api.importRoster_();
  [['Test Member One', '9000000001', 'ACS'], ['Test Member Two', '9000000002', 'ACS'], ['Test Community One', '9000000003', 'SG'], ['Test Community Two', '9000000004', 'SG']]
    .forEach(r => env.sheets.Import.data.push([r[0], r[1], r[2], '', '']));
  env.api.importRoster_();
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/const ENDPOINT = "[^"]*"/, `const ENDPOINT = "http://localhost:${port}/exec"`);
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, `http://localhost:${port}`);
    const send = (code, body, type) => { res.writeHead(code, { 'content-type': type || 'application/json', 'access-control-allow-origin': '*' }); res.end(body); };
    if (u.pathname === '/exec') {
      if (req.method === 'GET') return send(200, env.api.doGet({ parameter: Object.fromEntries(u.searchParams) }).getContent());
      let b = ''; req.on('data', c => b += c); req.on('end', () => send(200, env.api.doPost({ postData: { contents: b } }).getContent()));
      return;
    }
    if (u.pathname === '/__otp') { const f = env.fetches.filter(x => x.body.campaignName === 'acs_otp').at(-1); return send(200, JSON.stringify({ otp: f ? f.body.templateParams[0] : null, to: f ? f.body.destination : null })); }
    if (u.pathname === '/__codes') return send(200, JSON.stringify(env.rowsOf('Codes')));
    if (u.pathname === '/__responses') { env.api.flushAnswers(true); return send(200, JSON.stringify({ ACS: env.rowsOf('Responses'), SG: env.rowsOf('Responses_SG') })); }
    if (u.pathname === '/' || u.pathname === '/index.html') return send(200, html, 'text/html; charset=utf-8');
    const f = path.join(root, path.normalize(u.pathname).replace(/^(\.\.[/\\])+/, ''));
    if (f.startsWith(root) && fs.existsSync(f) && fs.statSync(f).isFile()) return send(200, fs.readFileSync(f), /\.png$/.test(f) ? 'image/png' : 'application/octet-stream');
    send(404, 'not found', 'text/plain');
  });
  return new Promise(r => server.listen(port, () => r({ server, env, port })));
}
module.exports = { start };
if (require.main === module) start(Number(process.argv[2]) || 8765).then(({ env, port }) => {
  console.log(`http://localhost:${port}/`);
  env.rowsOf('Codes').forEach(r => console.log(r.group, r.name, `http://localhost:${port}/?m=${r.code}`));
});
