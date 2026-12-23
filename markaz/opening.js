'use strict';
/* The opening. The voice needs one tap on every phone, so the first screen asks for it. Then each line brings its caption and moves the floor. */
const Opening = (() => {
  // seconds into story.mp3, Roman Urdu, English. Times are the starts of the spoken lines.
  const LINES = [
    [0, 'Assalamu Alaikum.', 'Peace be upon you.'],
    [3.7, 'Har Muharram, hum farsh-e-aza bichhate hain.', 'Every Muharram, we lay the floor of mourning.'],
    [9.3, 'Majlis barpa hoti hai. Aansu bahte hain.', 'The majlis is held. Tears flow.'],
    [15.7, 'Aur phir, farsh lapet diya jaata hai.', 'And then the floor is rolled up.'],
    [20.9, 'Kyunke hamare paas apni koi mustaqil jagah nahin.', 'Because we have no permanent place of our own.'],
    [27.5, 'Humne poocha: sab se pehli zaroorat kya hai?', 'We asked: what is the first need?'],
    [32.6, 'Sab se oopar aaya: ek mustaqil Markaz. Apna Markaz.', 'One answer came first: a permanent Markaz. Our own.'],
    [39.3, 'Jahan majlis ke liye jagah dhoondni na pade.', 'Where no one has to search for a place to hold a majlis.'],
    [42.9, 'Bachche seekhein, buzurg baithein, gham ki ghadi mein darwaza khula mile.', 'Where children learn, elders gather, and the door is open in grief.'],
    [51.3, 'Is Markaz aur Imambargah ke liye, hazaar gaz zameen chahiye.', 'This Markaz and Imambargah needs a thousand square yards of land.'],
    [57.2, 'Zameen aur taameer mila kar, ek gaz, taqreeban ek lakh rupaye.', 'Land and building together, one square yard is about ₹1 lakh.'],
    [62.9, 'Koi das gaz bichhayega, koi ek kona.', 'Some will lay ten square yards, some a corner of one.'],
    [67.2, 'Magar farsh sab ka hoga.', "The floor will be everyone's."],
    [70.6, 'Abhi koi raqam nahin deni. Sirf apna irada likhiye.', 'There is nothing to pay now. Only write what you intend.'],
    [75.3, 'Aap ka naam sirf ACS ki Governing Council dekhegi.', 'Only the ACS Governing Council will see your name.'],
    [80.3, 'Aaiye, woh farsh bichhayein, jise phir kabhi lapetna na pade.', 'Come, let us lay the floor that never has to be rolled up again.']];
  // what the picture does, at the word that calls for it
  const all = 1000 * YARD, ACTS = [
    [0, () => floor({})], [7.2, () => floor({ theirs: all, over: 2600 })], [17.4, () => floor({ over: 1700 })],
    [35.4, () => home(true)], [51.3, () => { home(false); floor({}); }], [54.3, () => sum('1,000 square yards')], [57.2, () => sum('')],
    [59.3, () => floor({ mine: YARD, at: 499, close: true, room: 1.2 })], [61.1, () => sum('About ₹1 lakh')], [62.9, () => { sum(''); floor({ mine: 10 * YARD, at: 495, close: true, room: 1.7 }); }], [67.2, () => floor({ theirs: all, over: 2600, fresh: true })],
    [80.3, () => home(true)]];
  const box = $('#open'), PLAY = '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M3 1.5v15l13-7.5z"/></svg>', PAUSE = '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>';
  let au = null, plot = null, line = -1, act = -1, raf = 0;
  /** Stands in for the audio when someone wants the story without sound. */
  function Clock(len) { let t = 0, from = 0, end = 0; const c = { duration: len, paused: true, get currentTime() { return c.paused ? t : Math.min(len, t + (performance.now() - from) / 1000); }, set currentTime(v) { t = v; from = performance.now(); },
    play() { from = performance.now(); c.paused = false; end = setTimeout(() => { t = len; c.paused = true; c.onended(); }, (len - t) * 1000); c.onplay(); return Promise.resolve(); }, pause() { if (c.paused) return; t = c.currentTime; c.paused = true; clearTimeout(end); c.onpause(); } }; return c; }
  let sound = null, still = null;
  const floor = n => plot.set(n), home = v => box.classList.toggle('home', v), sum = t => { if (t) $('#sum').textContent = t; $('#sum').classList.toggle('on', !!t); };
  const at = (list, t) => { let i = -1; while (i + 1 < list.length && list[i + 1][0] <= t) i++; return i; };
  function frame() {
    const t = au.currentTime, i = at(LINES, t), a = at(ACTS, t);
    if (i !== line) { line = i; $('#cap').innerHTML = `<b lang="ur-Latn">${LINES[i][1]}</b><span>${LINES[i][2]}</span>`; }
    while (act < a) ACTS[++act][1]();
    $('#prog').style.setProperty('--p', au.duration ? t / au.duration : 0);
    raf = au.paused ? 0 : requestAnimationFrame(frame);
  }
  const face = () => { const p = au.paused; $('#pp').innerHTML = p ? PLAY : PAUSE; $('#pp').setAttribute('aria-label', p ? 'Play' : 'Pause'); if (!p && !raf) raf = requestAnimationFrame(frame); };
  function reset() { line = act = -1; box.classList.remove('told', 'home', 'end', 'out'); sum(''); $('#cap').innerHTML = ''; }
  const api = {
    on: false,
    show() {
      if (!sound) { sound = new Audio('story.mp3'); sound.preload = 'auto'; still = Clock(LINES[LINES.length - 1][0] + 8); for (const x of [sound, still]) { x.onplay = x.onpause = face; x.onended = () => { box.classList.add('end'); store.set('markaz-heard', 1); $('[data-from]').focus({ preventScroll: true }); }; } plot = Plot($('#oplot')); }
      au = sound; reset(); api.on = true; box.hidden = false; $('#site').inert = true; document.body.style.overflow = 'hidden'; $('[data-play]').focus({ preventScroll: true });
    },
    play(silent) { au = silent ? still : sound; au.currentTime = 0; au.play().then(() => { box.classList.add('told'); $('#pp').focus({ preventScroll: true }); }, () => { $('#gm').textContent = 'The sound did not start. Please check your connection and tap again, or read the story without sound.'; }); },
    toggle() { au.paused ? au.play() : au.pause(); },
    shut() { if (!api.on) return; api.on = false; au.pause(); store.set('markaz-heard', 1); box.classList.add('out'); $('#site').inert = false; document.body.style.overflow = ''; setTimeout(() => { if (!api.on) box.hidden = true; }, 600); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && api.on && au && !au.paused) au.pause(); });
  return api;
})();
