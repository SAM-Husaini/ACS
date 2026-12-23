'use strict';
/* What a touch feels like: quiet synthesised sounds of stone, wood and paper, a small vibration, and things that move when they come into view.
   There are no audio files and no tune. Sound can be turned off under More. Movement follows the phone's own "reduce motion" setting. */
const Feel = (() => {
  let ctx = null, on = store.get('markaz-sound') !== 'off', noise = null, sw = null;
  const wake = () => { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return ctx; } catch (e) { return null; } };
  const shape = (c, t, dur, peak, rise) => { const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + rise); g.gain.exponentialRampToValueAtTime(.0001, t + dur); g.connect(c.destination); return g; };
  function tone(f, dur, peak, at = 0, slide = 0, rise = .005) { const c = on && wake(); if (!c) return; const t = c.currentTime + at, o = c.createOscillator(); o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur); o.connect(shape(c, t, dur, peak, rise)); o.start(t); o.stop(t + dur + .02); }
  function brush(type, f, dur, peak, at = 0, slide = 0, rise = .003) { const c = on && wake(); if (!c) return; const t = c.currentTime + at, s = c.createBufferSource(), q = c.createBiquadFilter(); s.buffer = noise; q.type = type; q.Q.value = 1.4; q.frequency.setValueAtTime(f, t); if (slide) q.frequency.exponentialRampToValueAtTime(slide, t + dur); s.connect(q); q.connect(shape(c, t, dur, peak, rise)); s.start(t, Math.random() * .2); s.stop(t + dur + .02); }
  /** Android vibrates. Some iPhones give a tick when a hidden switch is flipped; the rest stay still. */
  function buzz(p) { if (!on) return; try { if (navigator.vibrate) return void navigator.vibrate(p); if (!sw) { sw = document.createElement('label'); sw.setAttribute('aria-hidden', 'true'); sw.className = 'hp'; sw.innerHTML = '<input type="checkbox" switch tabindex="-1">'; sw.addEventListener('click', e => e.stopPropagation()); document.body.append(sw); } sw.click(); } catch (e) {} }
  const stone = (at, v = 1) => { brush('bandpass', 1500 + Math.random() * 900, .05, .2 * v, at); tone(190 + Math.random() * 40, .09, .13 * v, at, 95); };
  const api = {
    tap() { brush('bandpass', 2600, .03, .09); tone(720, .04, .035, 0, 480); buzz(6); },
    pick() { tone(330, .12, .09, 0, 300); brush('bandpass', 1200, .035, .1); buzz(10); },
    page() { brush('lowpass', 900, .24, .13, 0, 3200, .07); buzz(7); },
    room() { tone(150, .2, .12, 0, 105); brush('lowpass', 500, .3, .1, .03, 1500, .1); buzz(12); },
    lay(n) { const k = Math.max(1, Math.min(9, n)); for (let i = 0; i < k; i++) stone(.14 + i * .075, 1 - i * .06); buzz(Array.from({ length: k * 2 - 1 }, (_, i) => i % 2 ? 62 : 9)); },
    wrong() { tone(160, .1, .12, 0, 130); tone(140, .13, .12, .13, 110); buzz([18, 60, 18]); },
    seal() { tone(95, .34, .28, 0, 52); brush('lowpass', 420, .16, .2); for (const [f, v, d] of [[523, .07, 2.2], [1046, .03, 1.5], [1569, .014, 1]]) tone(f, d, v, .16, 0, .02); buzz([26, 70, 40]); },
    get on() { return on; }, toggle() { on = !on; store.set('markaz-sound', on ? null : 'off'); if (on) api.pick(); return on; } };

  /* ---------- numbers that climb, and things that wait to be seen ---------- */
  const last = {};
  /** <span data-n="300" data-k="sq"> climbs from what it showed before. data-rs writes it as money. */
  const count = root => root.querySelectorAll('[data-n]').forEach(e => { const n = +e.dataset.n, k = e.dataset.k, a = last[k] || 0, say = v => { e.textContent = 'rs' in e.dataset ? rs(n >= L ? Math.round(v / 1e4) * 1e4 : Math.round(v)) : Math.round(v).toLocaleString('en-IN') + (e.dataset.u || ''); }, end = () => { e.textContent = e.dataset.end || e.textContent; last[k] = n; }; e.dataset.end = e.textContent; if (calm() || a === n) return end(); const t0 = performance.now(), run = () => { if (!e.isConnected) return; const p = Math.min(1, (performance.now() - t0) / 1300); if (p === 1) return end(); say(a + (n - a) * (1 - Math.pow(1 - p, 4))); requestAnimationFrame(run); }; run(); });
  const eye = new IntersectionObserver(l => l.forEach(x => { if (!x.isIntersecting) return; eye.unobserve(x.target); x.target.classList.add('seen'); if (x.target.matches('.pct')) count(x.target); }), { threshold: .18 });
  /** Starts the movement of a page that has just been drawn. */
  api.enliven = root => { root.querySelectorAll('.path,.vow,.who,.tiles,.pct,.courts,.half,.bubble').forEach(e => { [...e.children].forEach((c, i) => c.style.setProperty('--i', i)); eye.observe(e); }); };
  api.count = count;
  /** A star of light opens once, when a pledge is recorded. */
  api.bloom = el => { if (calm()) return; const d = document.createElement('div'); d.className = 'bloom'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = `<svg viewBox="-100 -100 200 200">${[0, 1, 2].map(k => `<g style="--i:${k}"><rect x="-46" y="-46" width="92" height="92"/><rect x="-46" y="-46" width="92" height="92" transform="rotate(45)"/></g>`).join('')}</svg>${'<i></i>'.repeat(16)}`; [...d.querySelectorAll('i')].forEach((e, i) => e.style.setProperty('--a', i * 22.5 + 'deg')); el.append(d); setTimeout(() => d.remove(), 2600); };
  if (!calm()) document.documentElement.classList.add('moves');

  // one place decides which sound belongs to which button; the story's own voice is never talked over
  document.addEventListener('click', e => { const b = e.target.closest('button,summary,a.btn,[data-room]'); if (!b || b.disabled || !e.isTrusted || Opening.on && !b.closest('.then,.alt')) return; const d = b.dataset, has = k => k in d;
    if (has('sound') || has('story') || has('play') || has('amt')) return; if (has('room') || has('moment')) return api.room(); if (has('n') || has('set') || has('help') || has('add')) return api.pick(); if (has('tab') || has('part') || has('back') || has('to') || has('open') || has('from') || has('close')) return api.page(); if (has('next')) return; api.tap(); }, true);
  return api;
})();
