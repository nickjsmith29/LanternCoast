// The mid-wave tide test page (tools/mt-pack.mjs): its banner, and every message up with it, stay off both roads, the counters,
// the fog chips, the buttons and each other, in every state, and stay put while a state lasts. Measured on the real page.
//   node tools/critic/midtide-layout.mjs [page.html] [--sizes 640x360,852x393+59] [--nights 5,7,10,17,24] [--shots DIR]
//   node tools/critic/midtide-layout.mjs --selftest OLD.html     passes only if the check fails the old layout (build LC-mt0.1)
// With no page it packs one. WxH+N is a phone with an N px notch. Exit 1 on any problem.
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf('--' + n); if (i < 0) return null; return argv.splice(i, 2)[1]; };
const old = flag('selftest'), shots = flag('shots');
const SIZES = (flag('sizes') || (old ? '640x360,992x551' : '640x360,667x375,750x342,852x393,852x393+59,860x400,960x540,992x551,1280x800,1920x1080')).split(',');
const NIGHTS = (flag('nights') || (old ? '5' : '5,7,10,17,24')).split(',').map(Number);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
let file = old || argv[0];
if (!file) { file = path.join(os.tmpdir(), 'lc-midtide-check.html'); execFileSync('node', [path.join(root, 'tools/mt-pack.mjs'), file], { stdio: 'ignore' }); }
file = path.resolve(file);
if (shots) fs.mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// runs in the page: what is up now, and what each piece lies on
function measure(notch) {
  const W = innerWidth, H = innerHeight, st = document.getElementById('stage').getBoundingClientRect(), T = LCR.L.T, cy = LCR.L.cy || 0;
  const seen = (el) => { if (!el) return null; const q = el.getBoundingClientRect(), s = getComputedStyle(el); return q.width && q.height && s.visibility !== 'hidden' && +s.opacity > 0.05 ? q : null; };
  const ov = (a, b) => { const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); return x > 0.75 && y > 0.75 ? Math.round(x) + 'x' + Math.round(y) : null; };
  const roads = [];
  for (const n of ['low', 'high']) {
    const p = LC.ROUTE[n].pts;
    for (let i = 1; i < p.length; i++) {
      const q = { left: Math.max(st.left, st.left + (Math.min(p[i - 1].x, p[i].x) - 0.5) * T), right: Math.min(st.right, st.left + (Math.max(p[i - 1].x, p[i].x) + 0.5) * T),
        top: Math.max(st.top, st.top - cy + (Math.min(p[i - 1].y, p[i].y) - 0.5) * T), bottom: Math.min(st.bottom, st.top - cy + (Math.max(p[i - 1].y, p[i].y) + 0.5) * T) };
      if (q.right > q.left && q.bottom > q.top) roads.push([n + ' road, stretch ' + i, q]);
    }
  }
  const hud = [];
  for (const el of document.querySelectorAll('#app button, #stats, #pvc, #pvd, #pvg, #held, #bossbar, #rules, #bonus, #tp, #lp')) {
    if (el.id === 'bubble' || el.closest('#overlay')) continue;
    const q = seen(el); if (q) hud.push([el.id || el.getAttribute('aria-label') || el.className, q]);
  }
  // the chips count even when the game fades them out under a message: a message over them is what fades them
  for (const id of ['pvc', 'pvd']) { const el = document.getElementById(id), q = el.getBoundingClientRect(); if (q.width && !hud.some((h) => h[0] === id)) hud.push([id + ' (faded)', q]); }
  const items = [['banner', document.getElementById('mtb')], ...[...document.querySelectorAll('#tops .pill')].map((e) => ['toast', e]), ['tip', document.getElementById('bubble')], ['cleared chip', document.getElementById('cleared')]]
    .map(([k, el]) => [k, el, seen(el)]).filter((x) => x[2]);
  const bad = [], at = {};
  items.forEach(([k, el, q], i) => {
    const name = k + ' "' + el.textContent.replace(/Tap to dismiss/, '').slice(0, 44) + '"';
    at[k] = { x: Math.round((q.left + q.right) / 2), y: Math.round((q.top + q.bottom) / 2), text: el.textContent, box: [q.left, q.top, q.right, q.bottom].map(Math.round), tight: el.classList.contains('tight') };
    for (const [n, r] of roads) { const o = ov(q, r); if (o) { bad.push(name + ' on the ' + n + ' (' + o + ' px)'); break; } }
    for (const [n, r] of hud) { const o = ov(q, r); if (o) bad.push(name + ' on ' + n + ' (' + o + ' px)'); }
    for (const [k2, , r] of items.slice(i + 1)) { const o = ov(q, r); if (o) bad.push(name + ' on the ' + k2 + ' (' + o + ' px)'); }
    if (q.left < 0 || q.top < 0 || q.right > W + 0.5 || q.bottom > H + 0.5) bad.push(name + ' runs off the screen');
    if (notch && (q.left < notch - 4 || q.right > W - notch + 4) && q.top < H / 2 + 63 && q.bottom > H / 2 - 63) bad.push(name + ' is under the notch');
    for (const t of el.querySelectorAll('b, span, p, small').length ? el.querySelectorAll('b, span, p, small') : [el]) if (seen(t) && t.textContent && parseFloat(getComputedStyle(t).fontSize) < 12) bad.push(name + ' has text under 12 px');
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) bad.push(name + ' is cut off');
  });
  // while a tower is in hand: the spots it can go to whose middle lies under a message
  let hidden = 0;
  const G = App.G;
  if (App.ui.hauling) for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) {
    if (!LC.canMove(G, App.ui.hauling, c, r)) continue;
    const q = { left: st.left + (c + 0.2) * T, right: st.left + (c + 0.8) * T, top: st.top - cy + (r + 0.2) * T, bottom: st.top - cy + (r + 0.8) * T };
    if (items.some(([, , m]) => ov(m, q))) hidden++;
  }
  if (hidden) bad.push('messages hide ' + hidden + ' spots the tower can move to');
  return { bad, at };
}

// runs in the page: the sim alone, as fast as it goes, to the moment wanted
const forward = (until) => {
  const G = App.G; let n = 0;
  const done = { prep: () => G.phase === 'prep' && LC.turnDue(G), wave: () => G.enemies.some((e) => !e.dead), warn: () => G.midTurn && G.midTurn.at !== null }[until];
  while (!done() && n++ < 100000) {
    G.lives = 9999; G.countdown = 999;
    if (G.phase === 'prep') { G.offer = null; LC.startWave(G); }
    LC.step(G, 1 / 60); G.ev.length = 0;
  }
  if (G.phase === 'prep') G.tideAnim = G.tide === 'high' ? 1 : 0;
  return done() ? true : false;
};

const browser = await playwright.chromium.launch();
const problems = [], tight = [], moves = {};
let states = 0;
async function one(size, night) {
  const [W, H] = size.split('+')[0].split('x').map(Number), notch = +size.split('+')[1] || 0;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: W < 1000, isMobile: W < 1000, serviceWorkers: 'block' });
  if (notch) await ctx.addInitScript((n) => { window.__lcInsets = { t: 0, r: n, b: 21, l: n }; }, notch);
  const page = await ctx.newPage(); page.setDefaultTimeout(15000);
  const where = size + ' night ' + night;
  page.on('pageerror', (e) => problems.push(where + ': page error: ' + e.message));
  let seat = null;
  const look = async (state, want, settle = 450, mayHide = false) => { // want null: there must be no banner; mayHide: it may step aside
    await sleep(settle);
    const a = await page.evaluate(measure, notch); await sleep(350); const b = await page.evaluate(measure, notch);
    states++;
    const bad = new Set([...a.bad, ...b.bad]);
    const ban = b.at.banner;
    if (!want) { if (ban) bad.add('the banner is still up: "' + ban.text + '"'); }
    else if (!ban) { if (!mayHide) bad.add('no banner'); }
    else for (const w of want) if (!w.test(ban.text)) bad.add('banner does not say ' + w + ': "' + ban.text + '"');
    if (ban) { // a change of place: more than the few pixels a change of words makes
      if (seat && Math.hypot(ban.x - seat.x, ban.y - seat.y) > 24) {
        (moves[size] = moves[size] || []).push('night ' + night + ' at ' + state + ' (' + seat.x + ',' + seat.y + ' to ' + ban.x + ',' + ban.y + ')');
        if (state === 'prep, tower panel') bad.add('opening the tower panel moved the banner');
      }
      seat = ban;
    }
    for (const k in a.at) if (b.at[k] && a.at[k].text === b.at[k].text && Math.hypot(a.at[k].x - b.at[k].x, a.at[k].y - b.at[k].y) > 3) bad.add(k + ' moved within the state, ' + a.at[k].x + ',' + a.at[k].y + ' to ' + b.at[k].x + ',' + b.at[k].y);
    for (const m of bad) problems.push(where + ', ' + state + ': ' + m);
    for (const k in b.at) if (b.at[k].tight) tight.push(where + ', ' + state + ': ' + k + ' at ' + b.at[k].box.join(','));
    if (shots) await page.screenshot({ path: shots + '/' + size + '-n' + night + '-' + state.replace(/[^a-z]+/g, '-') + '.png' });
  };
  try {
    await page.goto('file://' + file + '?midtide=1&night=' + night);
    await page.waitForFunction(() => window.App && App.G && App.G.night && (!document.getElementById('boot') || getComputedStyle(document.getElementById('boot')).display === 'none'), null, { timeout: 30000 });
    await sleep(300);
    await page.evaluate(() => { const b = document.getElementById('lo-go'); if (b) b.click(); });
    await sleep(300);
    // a few towers, so that the free move is on offer
    await page.evaluate(() => { const G = App.G; G.shells = 999; let n = 0; for (let r = LC.ROWS - 1; r >= 0 && n < 3; r--) for (let c = 6; c < LC.COLS && n < 3; c += 2) if (!G.grid[r][c] && LC.cellAllows(G, 'harpoon', c, r) && LC.place(G, 'harpoon', c, r)) n++; });
    if (!await page.evaluate(forward, 'prep')) throw new Error('no turning wave found');
    await page.evaluate(() => { LCUI.messagesReset(); LCUI.hideBubble(); App.G.countdown = 999; if (App.G.offer) LCUI.showOffer(); });
    if (await page.$('.brb.pick')) { await sleep(600); await page.click('.brb.pick >> nth=0'); }
    const coming = (/^(High|Low) tide/), arrows = /(Blue|Gold) arrows/;
    await look('prep, card toast', [coming, arrows, /Free move/]);
    await page.evaluate(() => {
      LCUI.messagesReset(); LCUI.hideBubble();
      const long = Object.values(LC.FLOTSAM).map((d) => d.name + ': ' + d.desc).sort((a, b) => b.length - a.length)[0];
      LCUI.toast(long, 'tide', 6000); App.G.ev.push({ k: 'clear', w: App.G.wave, bonus: 20 }); App.G.countdown = 999;
    });
    await look('prep, longest card toast', [coming, arrows]);
    await page.evaluate(() => { LCUI.messagesReset(); LCUI.showBubble('Tap a tower, then Move, to shift it for free. You get 2 moves each time the tide turns.', 'tide'); App.G.countdown = 999; });
    await look('prep, tip', [coming, arrows]);
    // a real tap on a tower, Move, and a tap on the same tower to leave it there
    await page.evaluate(() => { LCUI.messagesReset(); LCUI.hideBubble(); App.G.countdown = 999; });
    const tower = await page.evaluate(() => { const t = App.G.towers[0], q = document.getElementById('stage').getBoundingClientRect(), T = LCR.L.T; return [q.left + (t.c + 0.5) * T, q.top + (t.r + 0.5) * T - (LCR.L.cy || 0)]; });
    await sleep(500); await page.mouse.click(...tower);
    await look('prep, tower panel', [coming, arrows], 450, true);
    await page.click('#b-haul');
    await look('moving a tower', null);
    if (!await page.$('#tops .pill.mv')) problems.push(where + ', moving a tower: no line says how to move');
    await sleep(400); await page.mouse.click(...tower);
    await sleep(300); await page.keyboard.press('Escape');
    await page.evaluate(() => { App.ui.selected = null; if (document.querySelector('#overlay .modal')) LCUI.closeOverlay(); LCUI.messagesReset(); App.G.countdown = 999; });
    await look('after the move', [coming, arrows]);
    if (!await page.evaluate(forward, 'wave')) throw new Error('no fog came');
    await page.evaluate(() => { LCUI.messagesReset(); LCUI.hideBubble(); LCUI.toast('A Snuffer put out a tower! Use a Burst or ring the bell to relight it', 'warn', 6000); });
    await look('wave', [coming, arrows], 300);
    if (!await page.evaluate(forward, 'warn')) throw new Error('no warning came');
    await page.evaluate(() => { LCUI.messagesReset(); LCUI.toast('Not enough shells for a Harpoon yet', 'warn', 6000); });
    await look('warn', [coming, arrows], 300);
    await page.waitForFunction(() => !App.G.midTurn);
    await page.evaluate(() => { LCUI.toast('Not enough shells for a Harpoon yet', 'warn', 6000); });
    await look('just turned', [/(High|Low) tide!/], 500);
  } catch (e) { problems.push(where + ': could not check: ' + e.message.split('\n')[0]); }
  await ctx.close();
}
const queue = [];
for (const s of SIZES) for (const n of NIGHTS) queue.push([s, n]);
await Promise.all([0, 1].map(async () => { while (queue.length) await one(...queue.shift()); }));
await browser.close();
for (const p of problems.slice(0, old ? 12 : 200)) console.log('FAIL ' + p);
for (const t of tight) console.log('see-through, no clear place: ' + t);
for (const s of SIZES) console.log('banner changes of place, ' + s + ': ' + (moves[s] || []).length + ' over ' + NIGHTS.length + ' nights' + (moves[s] ? ': ' + moves[s].join('; ') : ''));
const sum = problems.length + ' problems in ' + states + ' states (' + SIZES.join(' ') + '; nights ' + NIGHTS.join(' ') + ')';
if (old) {
  const ok = problems.some((p) => / on the (low|high) road/.test(p));
  console.log(sum + '\nself-test ' + (ok ? 'passed: the check fails the old layout' : 'FAILED: the old layout got through'));
  process.exit(ok ? 0 : 1);
}
console.log(problems.length ? sum : 'midtide layout: clean, ' + states + ' states');
process.exit(problems.length ? 1 : 0);
