'use strict';
/* The drawn scenes of the opening, one for each thought that the floor cannot show. Line art in the floor's own colours.
   Every shape's plain style is its finished state, and the animations only lead up to it, so someone who has asked for less motion sees the finished drawing. */
const Scenes = (() => {
  const g = (c, d, body, tag = 'g') => `<${tag} class="${c}" style="--d:${d}s">${body}</${tag}>`;
  const line = (d, p, c = '') => `<path class="dr ${c}" pathLength="1" style="--d:${d}s" d="${p}"/>`;
  const label = (d, x, y, t) => `<text class="fd" style="--d:${d}s" x="${x}" y="${y}">${t}</text>`;
  const arch = (x, y, w, h) => `M${x} ${y}V${y - h * .55}Q${x} ${y - h * .86} ${x + w / 2} ${y - h}Q${x + w} ${y - h * .86} ${x + w} ${y - h * .55}V${y}`;

  // homes: a skyline goes up, and the windows light one by one
  const towers = [[24, 58, 118], [90, 46, 168], [144, 66, 96], [218, 50, 190], [276, 60, 136]];
  const homes = line(0, 'M4 262H356', 'dim') + towers.map(([x, w, h], i) => line(.15 + i * .22, `M${x} 262V${262 - h}H${x + w}V262`) + Array.from({ length: Math.floor((h - 24) / 26) * 2 }, (_, k) =>
    `<rect class="lit" style="--d:${(1.1 + ((k * 7 + i * 5) % 13) * .15).toFixed(2)}s" x="${x + w * .2 + (k % 2) * w * .36}" y="${262 - h + 16 + Math.floor(k / 2) * 26}" width="${w * .24}" height="12" rx="1.5"/>`).join('')).join('');

  // doors: one small light goes from door to door; each opens for a while and closes again
  const doors = [38, 138, 238].map((x, i) => g('door', .75 + i * 1.05, `<path class="glow" d="${arch(x, 232, 84, 150)}Z"/><path class="leaf" d="${arch(x, 232, 84, 150)}Z"/>`) + line(.1 + i * .12, arch(x, 232, 84, 150))).join('')
    + line(0, 'M4 232H356', 'dim') + '<g class="seek"><circle r="17" class="halo"/><circle r="6" class="spark"/></g>';

  // the map: school, mall, and the pin that is missing
  const pin = (x, y, icon) => `<path class="pinb" d="M${x} ${y}C${x - 26} ${y - 28} ${x - 24} ${y - 62} ${x} ${y - 62}S${x + 26} ${y - 28} ${x} ${y}Z"/>${icon}`;
  const map = line(0, 'M-20 214C70 196 120 236 206 212S330 176 384 190', 'road') + line(.2, 'M74 330C92 240 60 160 98 70S120 10 118 -20', 'road') + line(.35, 'M262 330C246 250 286 190 262 110S282 20 290 -20', 'road') + line(.5, 'M-20 104C60 92 150 124 230 100S330 82 384 92', 'road')
    + g('drop', 1.5, pin(84, 148, '<path class="ic" d="M72 104l12-6 12 6-12 6zM76 107v8c5 4 11 4 16 0v-8"/>')) + label(1.8, 84, 170, 'School') + g('drop', 2.75, pin(276, 128, '<path class="ic" d="M267 83h18l2 17h-22zM271 83c0-9 10-9 10 0"/>')) + label(3.05, 276, 150, 'Mall')
    + '<path class="route dr" pathLength="1" style="--d:0s" d="M40 268C90 262 120 282 180 246"/><circle class="route start" cx="40" cy="268" r="6"/><g class="miss"><ellipse class="ring" cx="180" cy="246" rx="30" ry="11"/>'
    + '<path class="pinq" d="M180 246C150 214 152 174 180 174S210 214 180 246Z"/><text class="qm" x="180" y="215">?</text><path class="ic kn" d="' + arch(170, 214, 20, 26) + 'Z"/></g><text class="miss" x="180" y="280">Markaz</text>';

  // the load each home already carries
  const four = [['M-13 -8Q-6 -13 0 -8Q6 -13 13 -8V10Q6 5 0 10Q-6 5 -13 10ZM0 -8V10', 'School fees'], ['M-4 -13H4V-4H13V4H4V13H-4V4H-13V-4H-4Z', 'Health'], ['M-13 2L0 -11L13 2M-9 -1V12H9V-1M-3 12V4H3V12', 'Rent or EMI'], ['M-6 -9A5 5 0 1 0 4 -9A5 5 0 1 0 -6 -9M-9 13V4Q-9 -1 -1 -1T7 4V13M12 13V0Q12 -4 8 -4', 'Parents']];
  const load = line(0, 'M132 206V136L180 98L228 136V206ZM166 206V172Q166 158 180 154Q194 158 194 172V206') + '<path class="lit" style="--d:.7s" d="M166 206V172Q166 158 180 154Q194 158 194 172V206Z"/>'
    + four.map(([d, t], i) => { const x = [62, 298, 62, 298][i], y = [84, 84, 196, 196][i], k = .5 + i * .38; return line(k, `M${i % 2 ? 268 : 92} ${y}Q${i % 2 ? 246 : 114} ${y} ${i % 2 ? 236 : 124} ${i > 1 ? 178 : 132}`, 'dim') + g('pop', k, `<g transform="translate(${x} ${y})"><circle r="27" class="disc"/><path class="ic" d="${d}"/></g>`) + label(k + .2, x, y + 46, t); }).join('');

  // the two choices that stay with the giver
  const choose = label(.1, 180, 74, 'How much') + '<path class="track" d="M50 104H310"/><path class="fillt" d="M50 104H310"/><circle class="knob" cx="50" cy="104" r="13"/>' + label(1.3, 180, 176, 'By when')
    + Array.from({ length: 12 }, (_, i) => `<rect class="${i < 8 ? 'mon' : 'off'}" style="--d:${(1.45 + i * .1).toFixed(2)}s" x="${50 + i * 22}" y="194" width="18" height="30" rx="4"/>`).join('');

  // prayer: separate squares close up into one carpet, and the rows appear
  const pray = Array.from({ length: 28 }, (_, k) => { const x = 40 + (k % 7) * 40, y = 62 + Math.floor(k / 7) * 48; return `<rect class="own o${(k * 5 + Math.floor(k / 7)) % 3}" style="--d:${(.9 + (k % 7) * .06).toFixed(2)}s" x="${x}" y="${y}" width="40.4" height="48.4"/>`; }).join('')
    + Array.from({ length: 28 }, (_, k) => line(1.5 + Math.floor(k / 7) * .3 + (k % 7) * .05, arch(47 + (k % 7) * 40, 105 + Math.floor(k / 7) * 48, 26, 36), 'mat')).join('');

  // an intention is written; then it is closed, and only the Council can open it
  const paper = h => `<rect class="paper" x="96" y="46" width="168" height="${h}" rx="12"/><text class="pt" x="118" y="82">Mera pledge</text>`;
  const write = g('rise', 0, paper(196) + line(.7, 'M118 116c10-14 16-14 18-2s10 8 16-2 10-8 14 2 14 6 20-2 12-6 18 2 12 4 20-4', 'pen') + line(1.35, 'M118 146c8-12 14-10 18 0s14 6 20-4 12-4 16 4 12 4 18-2', 'pen') + line(1.8, 'M118 176c10-12 16-8 20 0s12 6 18-2 14-6 20 2', 'pen'))
    + '<g class="coin"><circle cx="300" cy="96" r="24"/><text x="300" y="104">₹</text></g>' + g('pop', 2.3, '<g transform="translate(236 214)"><circle r="19" class="ok"/><path class="okt" d="M-8 0l6 6 11-12"/></g>');
  const seal = g('tuck', 0, paper(160) + '<path class="pen" d="M118 116c10-14 16-14 18-2s10 8 16-2 10-8 14 2 14 6 20-2 12-6 18 2 12 4 20-4"/>') + '<path class="env" d="M66 134L180 204L294 134V252Q294 262 284 262H76Q66 262 66 252Z"/><path class="envl" d="M66 134L180 204L294 134"/>'
    + g('pop', 1, '<g transform="translate(180 208)"><circle r="27" class="lockd"/><path class="shk" d="M-8 -3V-9A8 8 0 0 1 8 -9V-3"/><rect x="-12" y="-3" width="24" height="17" rx="4" class="lockb"/></g>') + label(1.5, 180, 288, 'ACS Governing Council only');

  // the headers of the pages behind More: a road, a guarded trust, a letter still to be answered, one home lighting the next, a question answered
  const ROAD = 'M22 158C92 160 84 98 150 102S232 142 262 104 282 84 300 82', star = (x, y, r) => `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}"/><rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" transform="rotate(45 ${x} ${y})"/>`;
  const home = (d, x, y) => line(d, `M${x} ${y}V${y - 40}L${x + 28} ${y - 64}L${x + 56} ${y - 40}V${y}Z`) + `<path class="lit" style="--d:${d + .5}s" d="M${x + 19} ${y}V${y - 18}Q${x + 19} ${y - 28} ${x + 28} ${y - 32}Q${x + 37} ${y - 28} ${x + 37} ${y - 18}V${y}Z"/>`;
  const road = line(0, ROAD, 'dim') + [[84, 128], [150, 102], [214, 124], [262, 104]].map(([x, y], i) => g('pop', .5 + i * .18, `<circle class="disc" cx="${x}" cy="${y}" r="8"/>`)).join('') + line(.9, 'M282 82V48Q282 26 310 14Q338 26 338 48V82Z') + `<path class="lit" style="--d:1.5s" d="M300 82V58Q300 46 310 42Q320 46 320 58V82Z"/>` + `<circle class="walker" r="8"/>` + g('pop', 1.7, '<circle class="here" cx="84" cy="128" r="16"/>');
  const trust = `<g class="turn">${star(180, 95, 52)}</g>` + `<g class="turn slow">${star(180, 95, 66)}</g>` + g('pop', .7, '<g transform="translate(180 95)"><circle r="32" class="lockd"/><path class="shk" d="M-10 -4V-11A10 10 0 0 1 10 -11V-4"/><rect x="-15" y="-4" width="30" height="21" rx="5" class="lockb"/></g>');
  const letter = g('rise', 0, '<rect class="paper" x="106" y="20" width="148" height="172" rx="10"/><text class="pt" x="126" y="54">Ijaza</text>' + [80, 98, 116].map((y, i) => line(.7 + i * .35, `M126 ${y}H${[234, 226, 200][i]}`, 'pen')).join('')) + '<circle class="wait" cx="220" cy="150" r="21"/>';
  const family = home(0, 24, 158) + line(.7, 'M66 88Q108 40 150 82', 'dim hop') + home(1, 152, 138) + line(1.7, 'M200 68Q246 30 284 76', 'dim hop') + home(2, 280, 158) + '<circle class="spark s1" r="5"/><circle class="spark s2" r="5"/>';
  const talk = g('pop', .1, '<path class="disc" d="M48 34H196Q212 34 212 50V92Q212 108 196 108H92L68 128V108H48Q32 108 32 92V50Q32 34 48 34Z"/><text class="qm2" x="122" y="87">?</text>') + g('pop', .7, '<path class="reply" d="M178 86H312Q328 86 328 102V140Q328 156 312 156H296V176L272 156H178Q162 156 162 140V102Q162 86 178 86Z"/>') + line(1.1, 'M186 110H300', 'pen') + line(1.35, 'M186 130H262', 'pen');

  // the new story. A part marked b waits for its own words.
  const bism = g('turn', 0, `<rect x="128" y="98" width="104" height="104"/><rect x="128" y="98" width="104" height="104" transform="rotate(45 180 150)"/>`) + '<text class="arb fd" style="--d:.2s" x="180" y="160" direction="rtl">بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِيْمِ</text>';
  const facade = d => line(d, 'M20 262H340', 'dim') + [[0, 'M40 262V176L130 160'], [.15, 'M230 160L320 176V262'], [.3, 'M130 262V112L180 98L230 112V262'], [.55, arch(152, 262, 56, 116)], [.75, arch(52, 262, 28, 56)], [.85, arch(92, 262, 28, 60)], [.75, arch(240, 262, 28, 60)], [.85, arch(280, 262, 28, 56)]].map(([k, p]) => line(d + k, p)).join('')
    + [arch(152, 262, 56, 116), arch(52, 262, 28, 56), arch(92, 262, 28, 60), arch(240, 262, 28, 60), arch(280, 262, 28, 56)].map((p, i) => `<path class="lit warm" style="--d:${(d + 1.3 + i * .14).toFixed(2)}s" d="${p}Z"/>`).join('');
  const nine = Array.from({ length: 8 }, (_, i) => g('pop', .1 + i * .07, `<rect class="disc" x="${54 + i * 33}" y="212" width="25" height="25" rx="5"/>`)).join('')
    + g('b rise', 0, `<rect class="first" x="130" y="62" width="100" height="116" rx="14"/><path class="fline" d="${arch(155, 162, 50, 78)}"/><text class="fnum" x="180" y="144">1</text>`) + g('b', 0, label(.35, 180, 204, 'First of nine priorities').replace('y="204"', 'y="268"'));
  const spot = (n, r, d) => Array.from({ length: n }, (_, k) => { const a = k * 2.39996, q = r * Math.sqrt((k + .5) / n); return `<circle class="who pop" style="--d:${(d + k * .025).toFixed(2)}s" cx="${(180 + q * Math.cos(a)).toFixed(1)}" cy="${(150 + q * Math.sin(a) * .92).toFixed(1)}" r="4.600"/>`; }).join('');
  const grow = '<rect class="small" x="138" y="108" width="84" height="84" rx="4"/>' + spot(64, 104, 0) + line(1.75, 'M62 32H298V268H62Z', 'big');
  const crore = g('rise', 0, '<path class="lot" d="M34 214L94 182L166 206L104 242Z"/><path class="dim" d="M54 203L124 229M74 193L145 218M64 230L130 194"/>') + label(.35, 100, 122, 'Land') + '<text class="cr fd" style="--d:.5s" x="100" y="152">₹5 crore</text>'
    + g('b', 0, line(0, 'M204 240V186L270 168L336 186V240ZM204 240H336') + line(.3, arch(250, 240, 40, 58)) + `<path class="lit warm" style="--d:.9s" d="${arch(250, 240, 40, 58)}Z"/>` + label(.35, 270, 122, 'Construction') + '<text class="cr fd" style="--d:.5s" x="270" y="152">₹5 crore</text>');
  const ask2 = (y, n, t, u, c) => g(c, 0, `<rect class="disc" x="40" y="${y}" width="280" height="86" rx="16"/><circle class="num" cx="84" cy="${y + 43}" r="22"/><text class="nn" x="84" y="${y + 51}">${n}</text><text class="lt" x="122" y="${y + 38}">${t}</text><text class="ls" x="122" y="${y + 60}">${u}</text>`);
  const asks = ask2(50, 1, 'I contribute', 'My own money', 'rise') + ask2(158, 2, 'I bring in', 'From outside Gurgaon', 'rise late');
  const reach = [[44, 70, 'UK, Europe'], [150, 34, 'The Gulf'], [312, 62, 'US, Canada'], [38, 190, 'Delhi NCR'], [322, 190, 'Rest of India']].map(([x, y, t], i) => line(.25 + i * .22, `M${x} ${y}Q${(x + 180) / 2} ${Math.min(y, 236) - 46} 180 226`, 'arc') + g('pop', .1 + i * .22, `<circle class="num" cx="${x}" cy="${y}" r="7"/>`) + label(.2 + i * .22, x < 60 ? x + 14 : x > 300 ? x - 18 : 106, y === 34 ? 38 : y + 26, t)).join('')
    + line(0, 'M146 270V236L180 218L214 236V270ZM168 270V252Q168 242 180 238Q192 242 192 252V270') + '<path class="lit warm" style="--d:1.5s" d="M168 270V252Q168 242 180 238Q192 242 192 252V270Z"/>' + label(.3, 180, 292, 'Gurgaon');
  const lot = line(.1, 'M36 196L160 128L324 178L198 256Z', 'edge') + [[36, 196], [160, 128], [324, 178], [198, 256]].map(([x, y], i) => g('drop', .4 + i * .15, `<path d="M${x} ${y}V${y - 26}"/><path class="flag" d="M${x} ${y - 26}l16 6-16 6Z"/>`)).join('') + '<text class="qm fd" style="--d:1.1s" x="180" y="206">?</text>';
  const love = '<g class="heart"><circle class="aura" cx="180" cy="122" r="66"/><path class="lit" style="--d:.1s" d="M180 74C164 98 158 108 158 122A22 22 0 0 0 202 122C202 108 196 98 180 74Z"/><path class="dr" pathLength="1" style="--d:0s" d="M164 204V150Q180 142 196 150V204M146 204H214"/></g>' + '<path class="tear" d="M180 40C168 60 164 68 164 76A16 16 0 0 0 196 76C196 68 192 60 180 40Z"/><ellipse class="rip" cx="180" cy="262" rx="60" ry="9"/>' + g('b', 0, facade(0));
  const dua = '<path class="moon fd" d="M196 34a26 26 0 1 0 22 40a21 21 0 1 1-22-40Z"/>' + [[34, 250], [102, 258], [170, 250], [238, 258], [296, 250]].map(([x, y], i) => line(i * .1, `M${x - 14} ${y + 20}V${y - 14}L${x + 10} ${y - 34}L${x + 34} ${y - 14}V${y + 20}Z`) + `<rect class="lit" style="--d:${.5 + i * .12}s" x="${x + 4}" y="${y - 6}" width="12" height="16" rx="2"/><circle class="up" style="--d:${.7 + i * .45}s" cx="${x + 10}" cy="${y - 40}" r="3.500"/>`).join('');

  const all = { bism, nine, grow, crore, asks, reach, lot, love, dua, homes, doors, map, load, choose, pray, write, seal, road, trust, letter, family, talk }, low = ['road', 'trust', 'letter', 'family', 'talk'];
  return { draw: name => `<svg viewBox="0 0 360 ${low.includes(name) ? 196 : 300}" aria-hidden="true">${all[name]}</svg>` };
})();
