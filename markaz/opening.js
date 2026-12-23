'use strict';
/* The opening. The voice needs one tap on every phone, so the first screen asks for it. Then each line brings its caption and moves the floor. */
const Opening = (() => {
  // seconds into story.mp3, Roman Urdu, English. Times are the starts of the spoken lines.
  const LINES = [
    [0, 'Assalamu Alaikum.', 'Peace be upon you.'],
    [1.25, 'Hum ne Gurgaon mein apne ghar bana liye.', 'We have built our homes in Gurgaon.'],
    [3.75, 'Magar apne gham ke liye, aaj bhi kisi aur ka darwaza dhoondte hain.', 'Yet for our grief, we still look for someone else’s door.'],
    [7.85, 'Hamare bachche jaante hain, school kahan hai, mall kahan hai.', 'Our children know where the school is, and the mall.'],
    [11.6, 'Kal woh poochhein, hamara Markaz kahan hai? To hum kya kahenge?', 'If tomorrow they ask, where is our Markaz? What will we say?'],
    [15.15, 'Hamein hazaar gaz zameen chahiye.', 'We need a thousand square yards of land.'],
    [17.3, 'Zameen aur taameer mila kar, ek gaz, taqreeban ek lakh rupaye.', 'Land and building together, one square yard is about ₹1 lakh.'],
    [21.6, 'Hum jaante hain, har ghar ki apni zimmedariyan hain.', 'We know every home has its own responsibilities.'],
    [24.8, 'Isliye raqam bhi aap tay karein, aur waqt bhi.', 'So the amount is yours to decide, and the time too.'],
    [27.85, 'Koi das gaz dega, koi ek kona.', 'Some will give ten square yards, some a corner of one.'],
    [30.4, 'Namaz mein koi nahin poochhega, kaun sa kona kis ka hai.', 'In prayer, no one will ask whose corner is whose.'],
    [33.9, 'Abhi koi raqam nahin deni. Sirf apna irada likhiye.', 'There is nothing to pay now. Only write what you intend.'],
    [37.35, 'Aap ka naam, sirf ACS ki Governing Council dekhegi.', 'Only the ACS Governing Council will see your name.'],
    [40.95, 'Magar poori community ka irada, sab live dekh sakenge, badhta hua.', 'But everyone will see the whole community’s commitment, live, as it grows.'],
    [45.45, 'Taake jab koi bachcha poochhe, hamara Markaz kahan hai?', 'So that when a child asks, where is our Markaz?'],
    [48.7, 'To hum uska haath pakdein, aur kahein: chalo, dikhate hain.', 'We take their hand and say: come, we’ll show you.']];
  // what the picture does, at the word that calls for it
  const all = 1000 * YARD, ACTS = [
    [0, () => scene('homes')], [3.75, () => scene('doors')], [7.85, () => scene('map')], [11.6, () => scene('map ask')],
    [15.15, () => { scene(''); floor({}); count(1000, ' square yards'); }], [17.3, () => sum('')],
    [19.1, () => floor({ mine: YARD, at: 499, close: true, room: 1.2 })], [20.4, () => sum('About ₹1 lakh')],
    [21.6, () => { sum(''); scene('load'); }], [24.8, () => scene('choose')],
    [27.85, () => { scene(''); floor({ mine: 10 * YARD, at: 495, close: true, room: 1.7 }); }], [29.2, () => floor({ mine: YARD / 4, at: 499, close: true, room: 1.4 })],
    [30.4, () => scene('pray')], [33.9, () => scene('write')], [37.35, () => scene('seal')],
    [40.95, () => { scene(''); floor({ theirs: 180 * YARD, over: 700, fresh: true }); sum('Live', true); }], [42.3, () => floor({ theirs: all, over: 2600 })],
    [45.45, () => { sum(''); scene('map ask'); }], [48.7, () => scene('map found')], [50.75, () => home(true)]];
  const box = $('#open'), PLAY = '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M3 1.5v15l13-7.5z"/></svg>', PAUSE = '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>';
  let au = null, plot = null, line = -1, act = -1, raf = 0;
  /** Stands in for the audio when someone wants the story without sound. */
  function Clock(len) { let t = 0, from = 0, end = 0; const c = { duration: len, paused: true, get currentTime() { return c.paused ? t : Math.min(len, t + (performance.now() - from) / 1000); }, set currentTime(v) { t = v; from = performance.now(); },
    play() { from = performance.now(); c.paused = false; end = setTimeout(() => { t = len; c.paused = true; c.onended(); }, (len - t) * 1000); c.onplay(); return Promise.resolve(); }, pause() { if (c.paused) return; t = c.currentTime; c.paused = true; clearTimeout(end); c.onpause(); } }; return c; }
  let sound = null, still = null;
  const floor = n => plot.set(n), home = v => box.classList.toggle('home', v), sum = (t, live) => { const e = $('#sum'); if (t) { e.textContent = t; e.classList.toggle('live', !!live); } e.classList.toggle('on', !!t); };
  /** Shows a drawn scene in place of the floor. An empty name brings the floor back. */
  let drawn = '';
  const scene = n => { box.classList.toggle('drawn', !!n); $('#scn').classList.toggle('on', !!n); const w = n.split(' ')[0]; if (n) { if (w !== drawn) $('#scn').innerHTML = Scenes.draw(w); $('#scn').dataset.on = n; } drawn = w; };
  const count = (n, unit) => { const t0 = performance.now(), me = act, step = () => { const k = calm() ? 1 : Math.min(1, (performance.now() - t0) / 1300); if (act !== me) return; sum(Math.round(n * (1 - Math.pow(1 - k, 3))).toLocaleString('en-IN') + unit); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); };
  const at = (list, t) => { let i = -1; while (i + 1 < list.length && list[i + 1][0] <= t) i++; return i; };
  function frame() {
    const t = au.currentTime, i = at(LINES, t), a = at(ACTS, t);
    if (i !== line) { line = i; $('#cap').innerHTML = `<b lang="ur-Latn">${LINES[i][1]}</b><span>${LINES[i][2]}</span>`; }
    while (act < a) ACTS[++act][1]();
    $('#prog').style.setProperty('--p', au.duration ? t / au.duration : 0);
    raf = au.paused ? 0 : requestAnimationFrame(frame);
  }
  const face = () => { const p = au.paused; box.classList.toggle('hold', p && !box.classList.contains('end')); $('#pp').innerHTML = p ? PLAY : PAUSE; $('#pp').setAttribute('aria-label', p ? 'Play' : 'Pause'); if (!p && !raf) raf = requestAnimationFrame(frame); };
  function reset() { line = act = -1; box.classList.remove('told', 'home', 'end', 'out', 'hold'); sum(''); scene(''); $('#cap').innerHTML = ''; }
  const api = {
    on: false,
    show() {
      if (!sound) { sound = new Audio('story.mp3'); sound.preload = 'auto'; still = Clock(LINES[LINES.length - 1][0] + 5); for (const x of [sound, still]) { x.onplay = x.onpause = face; x.onended = () => { box.classList.add('end'); store.set('markaz-heard', 1); $('[data-from]').focus({ preventScroll: true }); }; } plot = Plot($('#oplot')); }
      au = sound; reset(); api.on = true; box.hidden = false; $('#site').inert = true; document.body.style.overflow = 'hidden'; $('[data-play]').focus({ preventScroll: true });
    },
    play(silent) { au = silent ? still : sound; au.currentTime = 0; au.play().then(() => { box.classList.add('told'); $('#pp').focus({ preventScroll: true }); }, () => { $('#gm').textContent = 'The sound did not start. Please check your connection and tap again, or read the story without sound.'; }); },
    toggle() { au.paused ? au.play() : au.pause(); },
    shut() { if (!api.on) return; api.on = false; au.pause(); store.set('markaz-heard', 1); box.classList.add('out'); $('#site').inert = false; document.body.style.overflow = ''; setTimeout(() => { if (!api.on) box.hidden = true; }, 600); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && api.on && au && !au.paused) au.pause(); });
  return api;
})();
