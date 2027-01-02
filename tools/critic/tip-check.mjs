// Every line that can go in the tip bubble, a message pill, the big words or the third-star pill, shown at every size:
// is the whole text there, on screen, clear of the fog chips, the stats and the buttons? Does the tip leave the fog's way
// in bare? One run of the game shows only a few of these lines, which is how a tip ending in "..." shipped.
//   node tools/critic/tip-check.mjs URL [OUTDIR] [--sizes 640x360,...]
// The lines are listed below. A string in a message call of src that no listed line contains fails too, so a new or
// reworded line has to be added here. Exit 1 on any finding.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf('--' + n); if (i < 0) return null; return argv.splice(i, 2)[1]; };
// a size ending in d is a computer window (the itch.io embed is one): words measure a little differently there, and a tip
// that fits a phone by a hair has wrapped onto one line too many in a window
const SIZES = (flag('sizes') || '640x360d,640x360,640x360+47,667x375+59,852x393+59,960x540d,1280x800d').split(',');
const [URL_, OUT] = argv;
if (!URL_) { console.log('usage: node tools/critic/tip-check.mjs URL [OUTDIR] [--sizes ...]'); process.exit(2); }
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const SRC = process.env.LC_SRC ? path.resolve(process.env.LC_SRC) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');

// ---------- the lines: [where, text, key or class]. Runs in the page, so numbers and names come from the game ----------
function corpus() {
  const L = [], LC = window.LC, S = window.LCStory;
  const bub = (t, key = 'hint') => L.push(['bubble', t, key]);
  const pill = (t, cls = 'tide') => L.push(['pill', t, cls]);
  const big = (t) => L.push(['big', t]);
  // tips
  bub('Fog is coming for your lighthouse. Tap the ring under the arrow to build a Harpoon.', 'build');
  bub('Tap your tower to upgrade it.', 'upgrade');
  bub('Tap the fog to hit it with a Lantern Burst. You have two, and they recharge.', 'beam');
  bub('Tap the fog to hit it with a burst of light.', 'beam');
  bub('High tide! Fog comes by sea, and towers on the sand fire slower.', 'tide');
  bub('Snuffers hide in the dark. A Burst or the bell lights them up.', 'snuffer');
  bub('An upgrade costs 150 shells. You\'ll have enough soon.', 'upwait');
  bub('Nice! Your 150 shells left are enough for 2 more. Build them, then tap Start.', 'play');
  bub('Nice! Your 100 shells left are enough for one more Harpoon. Build it, then tap Start.', 'play');
  bub('Ready? Tap Start and the fog will come.', 'play');
  const NEW = {
    net: 'It slows a group, and helps Harpoons bite on Puffs.',
    mortar: 'Big blasts hit crowds and split armor for good.',
    bell: 'It floats, hits fog nearby and finds Snuffers.',
    lamppost: 'It boosts towers nearby and reveals Snuffers.',
    foghorn: 'It pushes fog back, so your towers get more time.',
    tidemill: 'It earns shells each wave, less when flooded.',
    kelp: 'Put it on the path to hold fog in place.',
    crabpot: 'It crushes fog in water, mostly at high tide.'
  };
  Object.keys(NEW).forEach((t) => bub('Your new ' + LC.TOWER_DEFS[t].name + ' is ready to build. ' + NEW[t]));
  bub('Your Storm Bell is ready. Tap it to stun the fog and relight dark towers.');
  bub('The tide washed in shells! The fog comes a new way now, so build by the lights.', 'tidespot');
  bub('The tide washed in shells! The fog comes a new way now. A tower costs 120 shells.', 'tide');
  bub('Tap a tower, then Move, to shift it free. You get a move each time the tide turns.', 'movetip');
  bub('Tap a tower, then Move, to shift it free. You get 2 moves each time the tide turns.', 'movetip');
  bub('Towers on wet sand fire slower until the water goes out. Grass stays dry.', 'tide');
  bub('The water dropped. Tap the marked tower, then Move, to bring it back free.', 'moveback');
  bub('The Lamp Post is yours to use out here. The towers right beside it fire faster.');
  bub('The Bell Buoy is yours out here. It shows nearby Snuffers and relights dark towers.');
  bub('Snuffers are coming. A Bell Buoy shows any nearby and relights towers they put out.');
  bub('Your Storm Bell is on the left. It stuns every fog at once, so save it for a crowd.');
  // messages
  for (let n = 1; n < LC.NIGHTS.length; n++) { pill(S.before(n), 'tide hold'); pill('Night ' + n + ' \u00B7 ' + LC.NIGHTS[n].name); }
  ['High tide! Your tower on wet sand fires slower until the water goes out.', 'High tide! Your 19 towers on wet sand fire slower until the water goes out.',
    'High tide! Your Tide Mill is flooded and earns less until the water goes out.', 'High tide! Your Tide Mills are flooded and earn less until the water goes out.',
    'High tide! The fog is coming in by sea.', 'Low tide! The fog is back on the beach.', 'Low tide! The fog is back on its low-tide path.'].forEach((t) => pill(t, 'tide bywave'));
  pill('The tide comes in after the next wave. Blue arrows show the fog\'s new way.', 'tide bywave');
  pill('The tide goes out after the next wave. Gold arrows show the fog\'s new way.', 'tide bywave');
  ['The Old Fog is pulling the tide in! The sand floods in a moment.', 'The Old Fog is pushing the tide out! The sand dries in a moment.'].forEach((t) => pill(t, 'tide bywave'));
  pill('Tap a free spot to move this tower free, or tap the tower again to leave it there.', 'tide mv');
  // advice about each kind of fog, with every tower and with the fewest
  const advice = {
    wisp: ['Harpoons and Nets work best.', 'catch them with a Burst.'],
    puff: ['Harpoons are weak on them, so try Nets, Mortars or a Burst.', 'They\'re tough, so try a Burst.'],
    crawler: ['try Mortars or a Burst.', 'try a Burst.'], // (the lead below)
    snuffer: ['A Burst, Bell Buoy or Lamp Post lights them up.', 'A Burst lights them up.'],
    drifter: ['have Nets or Bell Buoys ready.', 'have a Burst ready.'],
    shellback: ['Mortars and Crab Pots break their shells twice as fast.', 'No slowing them till the shell breaks, so keep hitting.'],
    fogwhale: ['Burst it all you can. Nets, Foghorns and Kelp Snares slow it.', 'Burst it all you can.'],
    oldfog: ['Burst its fog banks. It turns the tide, so build on grass.']
  };
  const lead = { wisp: 'They\'re quick, so ', crawler: 'Small hits bounce off, so ', drifter: 'They split into Wisps, so ' };
  Object.keys(advice).forEach((t) => advice[t].forEach((a) => {
    const name = LC.ENEMY_DEFS[t].name, intro = t === 'oldfog' ? 'This is the Old Fog. ' : t === 'fogwhale' ? 'This is the ' + name + '. ' : 'These are ' + name + 's. ';
    pill(intro + (lead[t] || '') + a, 'warn');
  }));
  ['You need 150 more shells for the Crab Pot.', 'You need 1 more shell for the Harpoon.', 'That spot is underwater right now', 'You can\'t block the fog\'s path', 'This one goes in shallow water', 'You haven\'t unlocked that one yet',
    'You can only build two Tide Mills a night', 'Kelp goes on the fog\'s path', 'Tide Mills go on dry sand', 'There\'s a street lamp here', 'You can\'t build there', 'You can\'t move it there'].forEach((t) => pill(t, 'warn'));
  ['That\'s the fog\'s road.', 'That\'s the fog\'s low-tide road.', 'At high tide, the fog comes this way.'].forEach((t) => { pill(t + ' Tap one of the glowing lights to build.', 'warn'); pill(t + ' A tower costs 120 shells.', 'warn'); });
  ['That spot is taken by a lamp post.', 'The sea covers that spot right now.', 'Towers can\'t stand there.', 'You can\'t build there.'].forEach((t) => { pill(t + ' Tap one of the glowing lights.', 'warn'); pill(t + ' A tower costs 120 shells.', 'warn'); });
  pill('That\'s a lamp post. Tap the ring under the arrow.', 'warn');
  ['Build a tower first. Tap an open spot on the coast.', 'Your Burst is still recharging', 'Tap right on the fog to fire your Burst.', 'There\'s no fog to hit yet, so save your Burst for the wave.', 'Now tap the fog you want to hit.',
    'This tower is already fully upgraded.', 'You need 150 more shells to upgrade it.', 'You need 1 more shell to upgrade it.', 'Your Storm Bell is ready again in 50 seconds.',
    'Here comes the Old Fog!', 'Here comes a Fog Whale!', 'The Old Fog breathed out a fog bank! Clear it with a Burst', 'The Fog Whale breathed out a fog bank! Clear it with a Burst',
    'A Snuffer put out a tower! Use a Burst or ring the bell to relight it', 'A Snuffer put out a tower! Use a Burst to relight it', 'A Snuffer put out a tower! Ring the bell to relight it',
    'A Snuffer put out a tower! It\'ll light up again in a few seconds', 'The village can\'t lose any more lives to this wave. Get ready for the next one!'].forEach((t) => pill(t, 'warn'));
  Object.keys(LC.FLOTSAM).forEach((id) => pill(LC.FLOTSAM[id].name + ': ' + LC.FLOTSAM[id].desc));
  pill('Your next tower is free, whichever one you build.');
  pill('The tide turned back and you got 100 extra shells. Wave 15 waits for you.', 'tide rw');
  pill('Welcome back. Wave 15 is waiting whenever you\'re ready.', 'tide hold');
  pill('The waves never stop. How long can you last?\n' + S.MODES.endless, 'tide two');
  if (LC.UN) {
    Object.keys(LC.UN.CARDS).forEach((id) => pill(LC.UN.CARDS[id].name + ' is yours. ' + LC.UN.CARDS[id].desc));
    LC.UN.TWISTS.forEach((t) => { pill(t.line, 'tide two'); big(t.name + '!'); });
    ['a sandy harbor', 'all kelp shallows', 'a frozen pier'].forEach((look) => pill('You\'ve reached coast WWWWW, ' + look + '. Hold it for 15 waves.', 'tide two'));
  }
  pill('Welcome back. Wave 99 is next on coast WWWWW.', 'tide two');
  pill('Keep going! Spare shells can buy finds, and past wave 15 some finds lose strength.', 'tide two');
  // the third star
  for (let n = 1; n < LC.NIGHTS.length; n++) pill('For your third star: ' + LC.challengeText(n).replace(/^Win/, 'win') + '.', 'gold');
  pill('You\'ve missed the third star tonight. You can try again any time.', 'gold');
  ['Wave 99', 'Only one fog left!', 'The tide is coming in!', 'A fog bank rolls in'].forEach(big);
  const seen = new Set();
  return L.filter((l) => { const k = l.join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
}

// ---------- is every string the game can say in the list? ----------
function literals(src) { // the string literals of a piece of source, comments and regular expressions left out
  const out = [];
  let i = 0, prev = '';
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
    if (c === '\'' || c === '"') {
      let j = i + 1, v = '';
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') { const x = src[j + 1]; if (x === 'u') { v += String.fromCharCode(parseInt(src.slice(j + 2, j + 6), 16)); j += 6; continue; } v += x === 'n' ? '\n' : x; j += 2; } else v += src[j++]; }
      out.push(v); i = j + 1; prev = 'a'; continue;
    }
    if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev))) { let j = i + 1, cls = false; while (j < src.length) { if (src[j] === '\\') j += 2; else { if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; j++; } } i = j + 1; prev = 'a'; continue; }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}
function span(src, from) { // from a "(" or "{" to the one that closes it, quotes skipped
  const open = src[from], close = open === '(' ? ')' : '}';
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '\'' || c === '"') { for (i++; src[i] !== c; i++) if (src[i] === '\\') i++; continue; }
    if (c === open) depth++; else if (c === close && !--depth) return src.slice(from, i + 1);
  }
  return src.slice(from);
}
function said() {
  const out = [];
  for (const file of ['ui.js', 'uncharted-ui.js', 'screens.js']) {
    const src = fs.readFileSync(path.join(SRC, file), 'utf8');
    const parts = [];
    for (const m of src.matchAll(/(?<!function )\b(?:showBubble|UI\.toast|showPill|sayNow|nag|UI\.big|tip)\(/g)) parts.push(span(src, m.index + m[0].length - 1));
    for (const name of ['fogAdvice', 'fogIntro', 'tideBanner', 'reasonMsg', 'douseLine', 'nopeTap', 'tapStar']) { const m = new RegExp('function ' + name + '\\(').exec(src); if (m) parts.push(span(src, src.indexOf('{', m.index))); }
    const back = /var BACK = '([^'\n]*)';/.exec(src); if (back) out.push([file, back[1]]);
    for (const name of ['TUT', 'NEW_TIP']) { const i = src.indexOf('var ' + name + ' = {'); if (i >= 0) parts.push(span(src, src.indexOf('{', i))); }
    // words a player reads: a sentence or a piece of one, not a key or a class name
    for (const p of parts) for (const v of literals(p)) if (/[A-Za-z]{2,}[,.!?:]? [A-Za-z]/.test(v) && !/^(tide|warn|gold)( \w+)*$/.test(v)) out.push([file, v]);
  }
  return out;
}

// ---------- show each one and measure ----------
function measureAll([lines, notch]) {
  const W = innerWidth, H = innerHeight, out = [], UI = window.LCUI, G = window.App.G, LC = window.LC, LCR = window.LCR;
  const box = (e) => e.getBoundingClientRect();
  const hit = (a, b, m = 3) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > m && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > m;
  const seen = (e) => { if (!e) return false; for (let q = e; q && q !== document.body; q = q.parentElement) { const s = getComputedStyle(q); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.15) return false; } const r = box(e); return r.width > 1 && r.height > 1; };
  // where the fog comes onto the screen: the first tile and a half of this tide's road that can be seen
  const wayIn = () => {
    const R = LC.ROUTE[G.tide], st = box(document.getElementById('stage')), T = LCR.L.T, p = {}, pts = [];
    for (let s = 0, got = 0; s < R.len && got < 1.5; s += 0.25) {
      LC.pointAt(R, s, p); const x = st.left + p.x * T, y = st.top + p.y * T - (LCR.L.cy || 0);
      if (x < notch || x > W - notch || y < 0 || y > H) continue;
      got += 0.25; pts.push({ left: x - T * 0.35, right: x + T * 0.35, top: y - T * 0.35, bottom: y + T * 0.35 });
    }
    return pts;
  };
  const hud = () => [['the stats', '#stats'], ['the fog chips', '#pvc'], ['the wave dots', '#pvd'], ['the third-star button', '#pvstar'], ['pause', '#b-pause'], ['the speed button', '#b-fast'], ['the Burst button', '#beamwrap'], ['the bell', '#b-bell'], ['the wave button', '#b-next']]
    .map(([n, q]) => [n, document.querySelector(q)]).filter(([, e]) => seen(e)).map(([n, e]) => [n, box(e)]);
  for (const [where, text, key] of lines) {
    UI.messagesReset(); UI.hideBubble(); document.querySelectorAll('.pill').forEach((e) => e.remove()); document.body.classList.remove('bigon'); document.getElementById('big').textContent = '';
    let el, words;
    if (where === 'bubble') { UI.showBubble(text, key); el = document.getElementById('bubble'); words = document.getElementById('bubble-t'); }
    else if (where === 'pill') { UI.toast(text, key, 60000); el = words = document.querySelector('.pill'); }
    else { UI.big(text); el = words = document.getElementById('big'); el.style.opacity = '1'; } // its fade is switched off here
    const bad = (why) => out.push([why, where, text]);
    if (!el || !seen(el)) { bad('did not show'); continue; }
    if (words.textContent !== text) { bad('shows other words: "' + words.textContent + '"'); continue; }
    const rg = document.createRange(); rg.selectNodeContents(words);
    const ink = rg.getBoundingClientRect(), r = where === 'big' ? ink : box(el);
    let cut = false;
    for (let p = words; p && p.id !== 'app'; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(hidden|clip)/.test(s.overflow + s.overflowY) && (p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1)) cut = true;
    }
    if (cut) bad('is cut short');
    if (ink.left < -1 || ink.right > W + 1 || ink.top < -1 || ink.bottom > H + 1) bad('runs off the screen');
    if (ink.left < r.left - 2 || ink.right > r.right + 2 || ink.bottom > r.bottom + 2) bad('spills out of its box');
    for (const [n, q] of hud()) if (hit(r, q)) bad('lies on ' + n);
    if (where === 'bubble' && wayIn().some((q) => hit(r, q))) bad('covers the fog\'s way in');
  }
  return out;
}

const browser = await playwright.chromium.launch();
const t0 = Date.now(), found = new Map();
const add = (why, where, text, size) => { const k = where + '|' + why + '|' + text; let f = found.get(k); if (!f) found.set(k, (f = { why, where, text, at: [] })); if (!f.at.includes(size)) f.at.push(size); };
// one night on each coast (their fog comes in at different edges) at the wave with the most kinds of fog, and one Uncharted coast
const PLACES = [['night 12', 12], ['night 20', 20], ['night 28', 28], ['uncharted', 0]];
let lines = null;
async function oneSize(size) {
  const [W, H] = size.split('+')[0].split('x').map((v) => parseInt(v, 10)), notch = +size.split('+')[1] || 0, phone = !/d/.test(size);
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: phone, isMobile: phone, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const won = {}; for (let i = 1; i <= 27; i++) won[i] = 3;
  await ctx.addInitScript(([save, notch]) => { if (notch) window.__lcInsets = { t: 0, r: notch, b: 21, l: notch }; localStorage.setItem('lantern-coast-v1', JSON.stringify(save)); localStorage.removeItem('lantern-coast-night-v1'); },
    [{ pearls: 0, tutorialDone: true, seen: { beam1: true, tideSwept: true, tideSpots: true, tidehint: true, haultip: true, bellHint: true, cast: true, 't-lamppost': true, 't-bell': true, 't-stormbell': true }, runs: 27, campaign: { won, log: { enemies: {}, towers: {} }, v: 1 }, v: 2, analyticsOff: true, muted: true, musicOff: true }, notch]);
  const page = await ctx.newPage(); page.setDefaultTimeout(60000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL_); await page.waitForFunction(() => window.App && window.App.G);
  await page.waitForFunction(() => { const b = document.getElementById('boot'); return !b || getComputedStyle(b).display === 'none'; });
  // no animation, and type a hair wider: phones and browsers measure it a little differently, and a line that only just
  // fits here has been seen cut there
  await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; } #bubble-t, .pill, #big { letter-spacing: .25px !important; }' });
  for (const [place, night] of PLACES) {
    await page.evaluate((n) => {
      if (n) LCUI.startRun('night', n, { loadout: LC.NIGHTS[n].towers.slice(0, 6) });
      else LCUI.startRun('uncharted', 0, { seed: 1234, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] });
      LCUI.closeOverlay();
      const G = App.G; G.countdown = 999; G.countdownOn = false; G.shells = 9999; G.lives = 25;
      let best = 0, most = -1; for (let w = 0; w < G.total; w++) { const k = new Set(LC.waveList(G, w + 1).map((g) => g[0])).size; if (k > most) { most = k; best = w; } }
      G.wave = best; G.ab.bellOK = true; LCUI.updateHud(G);
    }, night);
    await page.waitForTimeout(250);
    if (!lines) lines = await page.evaluate(corpus);
    for (const [why, where, text] of await page.evaluate(measureAll, [lines, notch])) add(why, where, text, size + ' ' + place);
    if (OUT && place === 'night 28') {
      await page.evaluate(() => { LCUI.messagesReset(); LCUI.hideBubble(); document.querySelectorAll('.pill').forEach((e) => e.remove()); document.getElementById('big').textContent = ''; LCUI.showBubble('Snuffers are coming. A Bell Buoy shows any nearby and relights towers they put out.', 'hint'); });
      await page.screenshot({ path: OUT + '/tip-' + size + '.png' });
    }
  }
  for (const e of errors) add('page error', 'page', e, size);
  await ctx.close();
}
await oneSize(SIZES[0]); // the first makes the list of lines
await Promise.all(SIZES.slice(1).map(oneSize));
await browser.close();
const all = lines.map((l) => l[1]);
for (const [file, v] of said()) if (!all.some((t) => t.includes(v))) add('is not in the list of lines in tip-check.mjs', file, v, 'src');
const by = new Map(); // one line per line of the game, with what is wrong with it and where
for (const f of found.values()) console.log('FAIL ' + f.where + ' "' + f.text.replace(/\n/g, ' ') + '" ' + f.why + '  [' + f.at.slice(0, 4).join('; ') + (f.at.length > 4 ? '; +' + (f.at.length - 4) : '') + ']');
console.log(lines.length + ' lines at ' + SIZES.length + ' sizes on ' + PLACES.length + ' coasts, ' + found.size + ' findings (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)');
process.exit(found.size ? 1 : 0);
