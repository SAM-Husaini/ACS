// End-to-end run in Chromium against the mocked backend: personal link -> OTP on (mocked) WhatsApp -> full survey -> one answer.
// Usage: node tests/e2e.js   (uses the pre-installed Playwright; dummy data only)
'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start } = require('./e2e-server');

async function answerAll(p) {
  for (let step = 0; step < 40; step++) {
    await p.waitForSelector('#qwrap .q.active', { timeout: 5000 });
    const info = await p.evaluate(() => {
      const q = document.querySelector('#qwrap .q.active');
      const opts = [...q.querySelectorAll('.opt')];
      if (q.querySelector('#aboutName')) { const plain = opts.filter(o => !o.dataset.g); if (!plain.some(o => o.classList.contains('sel'))) plain[1].click(); const gn = q.querySelector('.opt[data-g="gender"]'); if (!gn.classList.contains('sel')) gn.click(); return 'about'; }
      if (q.querySelector('textarea')) { const t = q.querySelector('textarea'); t.value = 'Dummy keep'; t.dispatchEvent(new Event('input', { bubbles: true })); return 'open'; }
      const pick3 = /of 3 chosen/.test(document.querySelector('#counter').textContent);
      const need = pick3 ? 3 : 1; let have = opts.filter(o => o.classList.contains('sel')).length;
      for (const o of opts) { if (have >= need) break; if (!o.classList.contains('sel')) { o.click(); have++; } }
      return pick3 ? 'pick3' : 'opt';
    });
    await p.waitForTimeout(700);
    const label = (await p.locator('#qNext').textContent()).trim();
    const stillHere = await p.evaluate(() => document.querySelector('#qwrap .q.active') && document.querySelector('#qNext'));
    if (!stillHere) return { sent: true };
    // a single choice moves on by itself; otherwise press Next / Send
    const moved = await p.evaluate((l) => document.querySelector('#qNext').textContent.trim() !== l, label);
    void moved; void info;
    if (await p.locator('#qNext').isEnabled()) await p.locator('#qNext').click();
    await p.waitForTimeout(600);
    if (/Send/.test(label)) return { sent: true };
  }
  return { timeout: true };
}

(async () => {
  const { server, env, port } = await start(8765);
  const browser = await chromium.launch();
  const errors = [];
  try {
    const member = env.rowsOf('Codes').find(r => r.name === 'Test Member One');
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message));
    await p.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    await p.goto(`http://localhost:${port}/?m=${member.code}`);
    await p.waitForTimeout(800);
    await p.click('#gateBtn'); await p.waitForTimeout(400);
    await p.click('#btnSkip');
    await p.waitForSelector('.resume.otp', { timeout: 5000 });
    const otpText = await p.locator('.resume.otp .box').innerText();
    assert.match(otpText, /ending 00 01/); assert.ok(!otpText.includes('9000000001'));
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/otp-1.png' });
    await p.click('#otpGo');
    await p.waitForSelector('#otpIn:visible');
    const { otp, to } = await (await fetch(`http://localhost:${port}/__otp`)).json();
    assert.equal(to, '919000000001'); assert.match(otp, /^\d{6}$/);
    // a wrong code first
    await p.fill('#otpIn', otp === '000000' ? '111111' : '000000');
    await p.waitForTimeout(400);
    assert.match(await p.locator('#otpMsg').innerText(), /does not match/);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/otp-2.png' });
    await p.fill('#otpIn', otp); // six digits: verifies on its own
    await p.waitForSelector('.resume.otp', { state: 'detached', timeout: 5000 });
    const sess = await p.evaluate((c) => localStorage.getItem('acs_sess_' + c), member.code);
    assert.match(sess, /^[0-9a-f]{32}$/);
    const r = await answerAll(p);
    assert.ok(r.sent, 'survey should reach the send step: ' + JSON.stringify(r));
    await p.waitForTimeout(1200);
    const receipt = await p.locator('#receipt').innerText();
    assert.match(receipt, /Received in the Council/);
    const reg = await (await fetch(`http://localhost:${port}/__responses`)).json();
    assert.equal(reg.ACS.length, 1); assert.equal(reg.ACS[0].code, '');
    const codes = await (await fetch(`http://localhost:${port}/__codes`)).json();
    const row = codes.find(c => c.code === member.code); assert.ok(row.usedAt && row.verifiedAt);
    // the same link on a second phone: refused as used
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p2 = await ctx2.newPage(); p2.on('pageerror', e => errors.push(e.message));
    await p2.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    await p2.goto(`http://localhost:${port}/?m=${member.code}`); await p2.waitForTimeout(1200);
    assert.match(await p2.locator('.resume.ntc').innerText(), /already been used/);
    // a community link on a phone that never verifies cannot start the questions
    const sg = env.rowsOf('Codes').find(r => r.name === 'Test Community One');
    const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p3 = await ctx3.newPage(); p3.on('pageerror', e => errors.push(e.message));
    await p3.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    await p3.goto(`http://localhost:${port}/?m=${sg.code}`); await p3.waitForTimeout(800);
    await p3.click('#gateBtn'); await p3.waitForTimeout(400); await p3.click('#btnSkip');
    await p3.waitForSelector('.resume.otp'); assert.match(await p3.locator('.resume.otp').innerText(), /ending 00 03/);
    await p3.click('#otpLater');
    assert.equal(await p3.locator('#survey').evaluate(e => e.classList.contains('on') || e.classList.contains('cur')), false);
    // Council dashboard shows the launch status
    const ctx4 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p4 = await ctx4.newPage(); p4.on('pageerror', e => errors.push(e.message));
    await p4.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    await p4.goto(`http://localhost:${port}/?council=council-test#admin`); await p4.waitForTimeout(800);
    await p4.click('#gateBtn'); await p4.waitForTimeout(400);
    await p4.evaluate(() => { const b = document.querySelector('[data-go="council"]'); if (b) { b.hidden = false; b.click(); } });
    await p4.waitForSelector('text=Launch status', { timeout: 5000 });
    const launch = await p4.locator('.chart:has-text("Launch status")').innerText();
    assert.match(launch, /Confirmed by OTP\s*1/); assert.match(launch, /Answered\s*1/);
    if (process.env.SHOTS) await p4.locator('.chart:has-text("Launch status")').screenshot({ path: process.env.SHOTS + '/launch.png' });
    assert.deepEqual(errors, []);
    console.log('E2E OK: link -> OTP -> survey -> one answer; reuse refused; launch status shown');
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error('E2E FAILED', e); process.exit(1); });
