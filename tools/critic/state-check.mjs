// What happens to the game's STATE when the player does ordinary things: saves, reloads, rewards, settings, pausing,
// tab switching, rotation, double taps, dead buttons, keyboard, reduced motion, offline start, old saves, night balance.
//   LC_OUT=/tmp/b node tools/build.mjs ; serve /tmp/b over http ; node tools/critic/state-check.mjs URL [--only a,b]
//   sections: tips, rewards, reload, kept, held, records, oldsave, settings, sound, double, buttons, pause, tab, rotate, keyboard, motion, offline, capstone, balance, saves
// Every expected value is measured: what the screen said, what the state was before, or what the sim does when run.
// Lines: FAIL (the game did something else than shown), MISLEADING (a normal player would be misled or stuck),
// NOTE (something the check could not read). Exit 1 on any FAIL or MISLEADING.
//   --screens a,b limits the buttons section to those screens. balance only catches nights that are impossible or trivial.
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const URL_ = argv[0];
const oi = argv.indexOf('--only');
const ONLY = oi > 0 ? argv[oi + 1].split(',') : null;
if (!URL_ || URL_.startsWith('--')) { console.log('usage: node tools/critic/state-check.mjs URL [--only a,b]'); process.exit(2); }

const seenLines = new Set(); let fails = 0;
const out = (level, where, what) => { const l = level + ' [' + where + '] ' + what; if (seenLines.has(l)) return; seenLines.add(l); if (level !== 'NOTE') fails++; console.log(l); };
const fail = (w, t) => out('FAIL', w, t), mislead = (w, t) => out('MISLEADING', w, t), note = (w, t) => out('NOTE', w, t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;

const campaign = (upTo, extra) => {
  const won = {}; for (let i = 1; i <= upTo; i++) won[i] = 3;
  const seen = { beam1: true, tideSwept: true, tideSpots: true, tidehint: true, haultip: true, bellHint: true, oldfogPass: true };
  ['wisp', 'puff', 'crawler', 'snuffer', 'fogwhale', 'drifter', 'shellback'].forEach((t) => { seen['pv-' + t] = true; });
  ['net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'].forEach((t) => { seen['t-' + t] = true; });
  return Object.assign({ pearls: 500, upgrades: {}, tutorialDone: true, seen, runs: upTo || 1, campaign: { won, log: { enemies: { wisp: true, puff: true, crawler: true, snuffer: true, fogwhale: true, drifter: true, shellback: true }, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true }, extra || {});
};

// counts every sound that actually starts, and lets a test hide the tab
function probes() {
  window.__snd = 0; window.__vib = 0;
  for (const C of [window.AudioScheduledSourceNode, window.OscillatorNode, window.AudioBufferSourceNode]) {
    if (!C || !Object.prototype.hasOwnProperty.call(C.prototype, 'start')) continue;
    const s = C.prototype.start; C.prototype.start = function (...a) { window.__snd++; return s.apply(this, a); };
  }
  navigator.vibrate = () => { window.__vib++; return true; };
  let hidden = false;
  Object.defineProperty(document, 'hidden', { get: () => hidden, configurable: true });
  Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible'), configurable: true });
  window.__hide = (h) => { hidden = h; document.dispatchEvent(new Event('visibilitychange')); };
}
async function open(save, opt = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 852, height: 393 }, serviceWorkers: 'block' }, opt));
  await ctx.addInitScript(probes);
  if (save) await ctx.addInitScript((s) => { if (!localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(s)); }, save);
  const page = await ctx.newPage();
  page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message));
  page.setDefaultTimeout(5000); page.setDefaultNavigationTimeout(30000); // a busy computer opens the page slowly; that is no fault of the game
  await page.goto(URL_); await ready(page);
  return page;
}
const ready = async (page) => { await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 }); await sleep(700); };
const close = (page) => page.context().close();
const ev = (page, fn, a) => page.evaluate(fn, a);
const start = async (page, night, mode = 'night') => { await ev(page, ([m, n]) => { LCUI.startRun(m, n); const b = document.getElementById('lo-go'); if (b) b.click(); }, [mode, night]); await sleep(500); await ev(page, () => { LCUI.messagesReset(); LCUI.hideBubble(); }); };
// real click on the middle of an element; false when there is nothing to click
async function click(page, sel) {
  const p = await ev(page, (sel) => { const e = document.querySelector(sel); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel);
  if (!p) return null;
  await page.mouse.click(p[0], p[1]); return p;
}
const tileXY = (page, c, r) => ev(page, ([c, r]) => { const q = document.getElementById('cv').getBoundingClientRect(); return [q.left + (c + 0.5) * LCR.L.T, q.top - (LCR.L.cy || 0) + (r + 0.5) * LCR.L.T]; }, [c, r]);
const freeCell = (page, type) => ev(page, (type) => { for (let r = 2; r < LC.ROWS - 1; r++) for (let c = 4; c < LC.COLS - 4; c++) if (LC.cellAllows(App.G, type, c, r) && !App.G.grid[r][c]) return [c, r]; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.cellAllows(App.G, type, c, r) && !App.G.grid[r][c]) return [c, r]; return null; }, type);
const place = (page, n = 1) => ev(page, (n) => { const G = App.G, keep = G.shells; G.shells = 9999; let k = 0; for (let r = 2; r < LC.ROWS && k < n; r++) for (let c = 4; c < LC.COLS && k < n; c++) if (LC.place(G, 'harpoon', c, r)) k++; G.shells = keep; return k; }, n);
// finish the night through the sim's own end-of-wave code
const win = async (page, lost = 0) => { await ev(page, (lost) => { const G = App.G; App.ui.paused = false; G.offer = null; G.wave = G.total; G.phase = 'wave'; G.queue = []; G.spawnQ = []; G.enemies.length = 0; G.lives -= lost; G.lost = lost; }, lost); await page.waitForFunction(() => document.querySelector('#overlay .res, #overlay .beat, #overlay .cine-pass'), null, { timeout: 12000 }); await sleep(500); };
const resText = (page) => ev(page, () => { const m = document.querySelector('#overlay .res'); if (!m) return null; const s = [...m.querySelectorAll('.stats > *')]; const i = s.findIndex((e) => /^Pearls (earned|\()/.test(e.textContent)); return { shown: i >= 0 ? parseInt(s[i + 1].textContent.replace(/[^\d]/g, ''), 10) : null }; });
const data = (page) => ev(page, () => JSON.parse(localStorage.getItem('lantern-coast-v1') || '{}'));

const T = {};

// pearls paid against pearls shown, over first wins and a replay
T.rewards = async () => {
  for (const [night, done] of [[2, 1], [5, 4], [3, 3]]) { // two first wins and one replay
    const page = await open(campaign(done, { pearls: 10 }));
    const first = done < night, before = (await data(page)).pearls;
    await start(page, night); await place(page, 3); await win(page);
    const r = await resText(page), after = await data(page);
    const rw = await ev(page, (n) => LC.NIGHTS[n].reward, night);
    const bonus = first && (rw.kind === 'pearls' || rw.kind === 'village') ? rw.n : 0;
    const where = 'victory card, Night ' + night + (first ? ' first win' : ' replay');
    if (!r || r.shown === null) fail(where, 'no "Pearls earned" line on the result card');
    else {
      if (after.pearls - before !== r.shown + bonus) fail(where, 'says +' + r.shown + ' pearls' + (bonus ? ' and a ' + bonus + ' pearl gift' : '') + ', the save gained ' + (after.pearls - before));
      if (r.shown <= 0) fail(where, 'a won night pays ' + r.shown + ' pearls');
      if (bonus) { // the gift is announced on the next card: what it says must be what was added
        await click(page, '#o-next'); await sleep(1500);
        const said = await ev(page, () => { const t = document.getElementById('overlay').innerText; const m = /(\d+) pearls/i.exec(t); return m ? +m[1] : null; });
        if (said !== null && said !== bonus && said !== r.shown + bonus) fail('reward card, Night ' + night, 'names ' + said + ' pearls, the night\'s gift added was ' + bonus);
      }
    }
    if (first && !after.campaign.won[night]) fail(where, 'the night is not marked as won, so the next one stays locked');
    if (first) { // and the next night can really be started from the map
      await ev(page, () => LCUI.showNights()); await sleep(1200); await ev(page, () => { if (LCUI.mapScene && LCUI.mapScene.skip) LCUI.mapScene.skip(); }); await sleep(1500);
      const locked = await ev(page, (n) => { const b = document.querySelector('.nc[data-n="' + n + '"]'); return !b || /lock/.test(b.className); }, night + 1);
      if (locked) fail('map after winning Night ' + night, 'Night ' + (night + 1) + ' is still locked');
    }
    await close(page);
  }
};

// everything the player earned or chose is still there after a reload
T.reload = async () => {
  const page = await open(campaign(4, { pearls: 200 })); // not Night 4: its ending card saves a second time and would hide a missing save
  await start(page, 5); await place(page, 3); await win(page);
  // at once, before anything else has had a reason to save: what the game holds must already be on disk
  const held = await ev(page, () => [LCS.data.pearls, LCS.data.campaign.won[5] || 0, JSON.parse(localStorage.getItem('lantern-coast-v1'))]);
  if (held[2].pearls !== held[0] || !!held[2].campaign.won[5] !== !!held[1]) fail('closing the game on the victory card', 'the win is not saved yet: the game holds ' + held[0] + ' pearls, the save has ' + held[2].pearls);
  if (await ev(page, () => !document.querySelector('#overlay .res'))) { await ev(page, () => LCUI.showResults()); await sleep(400); }
  await ev(page, () => LCUI.showVillage(() => {})); await sleep(900);
  await click(page, '.vs[data-spot="netloft"]'); await sleep(400);
  const price = await ev(page, () => { const e = document.querySelector('[data-b="netloft"] .vc-cost'); return e ? parseInt(e.textContent, 10) : null; });
  const p0 = (await data(page)).pearls;
  await click(page, '[data-b="netloft"]'); await sleep(2600);
  const d1 = await data(page);
  if (price === null) fail('Village, Net Loft card', 'no price or no rebuild button to tap');
  else if (p0 - d1.pearls !== price) fail('Village, Net Loft card', 'says "Rebuild for ' + price + '", ' + (p0 - d1.pearls) + ' pearls were taken');
  if (!d1.upgrades.netloft) fail('Village, Net Loft', 'tapping rebuild did not rebuild it');
  const counter = await ev(page, () => { const e = document.querySelector('#overlay .vg #pc'); return e && /^\d+$/.test(e.textContent.trim()) ? +e.textContent : null; });
  if (counter === null) fail('Village pearl counter', 'the check finds no number to read');
  else if (counter !== d1.pearls) fail('Village pearl counter after a purchase', 'shows ' + counter + ', the save has ' + d1.pearls);
  const memory = await ev(page, () => JSON.parse(JSON.stringify(LCS.data)));
  await page.reload(); await ready(page);
  const now = await ev(page, () => JSON.parse(JSON.stringify(LCS.data)));
  const has = { pearls: p0 - (price || 0), 'Night 5 win': 1 };
  if (now.pearls !== has.pearls) fail('after a reload', 'had ' + has.pearls + ' pearls, now ' + now.pearls);
  if (!now.campaign.won[5]) fail('after a reload', 'the Night 5 win is gone');
  if (!now.upgrades.netloft) fail('after a reload', 'the rebuilt Net Loft is gone');
  for (const k of ['pearls', 'campaign', 'upgrades', 'perks', 'tree', 'runs', 'stars', 'muted', 'musicOff', 'loadout']) if (JSON.stringify(memory[k]) !== JSON.stringify(now[k])) fail('after a reload', 'saved "' + k + '" differs from what the game held before the reload');
  await close(page);
};

// saves written by earlier versions still open, keep what they had, and the screens work
T.oldsave = async () => {
  const cases = [
    ['old 15-wave save (no campaign)', { pearls: 40, stars: 2, normalWins: 1, upgrades: { netloft: 1 }, muted: true, tutorialDone: true }, (d) => d.pearls === 40 && d.campaign.won[12] >= 1 && d.upgrades.netloft && d.muted],
    ['campaign save without perks, tree or settings', { pearls: 55, upgrades: { seawall: 1 }, tutorialDone: true, seen: {}, campaign: { won: { 1: 3, 2: 2 }, v: 1 } }, (d) => d.pearls === 55 && d.campaign.won[2] === 2 && d.upgrades.seawall]
  ];
  for (const [name, save, kept] of cases) {
    const page = await open(save);
    const d = await ev(page, () => JSON.parse(JSON.stringify(LCS.data)));
    if (!kept(d)) fail('loading an ' + name, 'progress was not kept: ' + JSON.stringify({ pearls: d.pearls, won: d.campaign.won, upgrades: d.upgrades, muted: d.muted }));
    for (const f of ['showNights', 'showVillage', 'showLog']) { await ev(page, (f) => LCUI[f](() => {}), f).catch((e) => fail('loading an ' + name, f + ' threw ' + e.message.split('\n')[0])); await sleep(500); }
    await start(page, 2); await sleep(300);
    if (page.errs.length) fail('loading an ' + name, 'page error: ' + page.errs[0]);
    await close(page);
  }
};

// every switch does something and stays put after a reload
T.settings = async () => {
  const page = await open(campaign(6));
  await start(page, 5);
  const toSettings = async () => { await click(page, '#b-pause'); await sleep(500); await click(page, '#o-set'); await sleep(500); };
  await toSettings();
  const ids = await ev(page, () => [...document.querySelectorAll('.pf-row')].map((b) => [b.id, b.innerText.trim(), b.getAttribute('aria-checked')]));
  const want = {};
  for (const [id, label, was] of ids) {
    if (id === 'o-drw' || id === 'o-fx') continue; // need a GPU
    await click(page, '#' + id); await sleep(150);
    const now = await ev(page, (id) => document.getElementById(id).getAttribute('aria-checked'), id);
    if (now === was) fail('Settings, ' + label, 'tapping the switch does not change it');
    want[id] = [label, now];
  }
  const real = await ev(page, () => ({ 'o-snd': !LCA.muted, 'o-mus': LCA.musicState().timer, 'o-hap': !!LCA.hapticsOn, 'o-keep': !!LCS.data.keeper, 'o-an': !LCS.data.analyticsOff }));
  for (const id in want) if (id in real && String(real[id]) !== want[id][1]) fail('Settings, ' + want[id][0], 'the switch reads ' + (want[id][1] === 'true' ? 'on' : 'off') + ' but the game has it ' + (real[id] ? 'on' : 'off'));
  await page.reload(); await ready(page);
  await start(page, 5); await toSettings();
  // no browser keeps a page in full screen over a reload (it takes a fresh tap), so that one switch is expected to read off
  for (const id in want) { if (id === 'o-fs') continue; const got = await ev(page, (id) => { const e = document.getElementById(id); return e && e.getAttribute('aria-checked'); }, id); if (got !== want[id][1]) fail('Settings, ' + want[id][0], 'set ' + (want[id][1] === 'true' ? 'on' : 'off') + ', after a reload it is ' + (got === 'true' ? 'on' : 'off')); }
  const after = await ev(page, () => ({ 'o-snd': !LCA.muted, 'o-mus': LCA.musicState().timer, 'o-hap': !!LCA.hapticsOn }));
  await click(page, '#o-sback'); await sleep(300);
  for (const id in after) if (want[id] && String(after[id]) !== want[id][1]) fail('Settings, ' + want[id][0], 'after a reload the switch and the game disagree');
  await close(page);
};

// every ordinary action makes a sound, and none does with Sound off
T.sound = async () => {
  for (const muted of [false, true]) {
    const page = await open(campaign(6, { muted, musicOff: true }));
    await start(page, 5);
    await page.mouse.click(5, 5); await sleep(200);
    const heard = async (name, act, wait = 350) => {
      await sleep(250); const a = await ev(page, () => window.__snd); await act(); await sleep(wait); const n = (await ev(page, () => window.__snd)) - a;
      if (!muted && !n) fail('sound: ' + name, 'no sound plays');
      if (muted && n) fail('sound with Sound off: ' + name, n + ' sound(s) still play');
    };
    const cell = await freeCell(page, 'harpoon');
    await ev(page, () => { App.G.shells = 500; });
    await heard('building a tower', async () => { await page.mouse.click(...(await tileXY(page, ...cell))); await sleep(400); await click(page, '#ring .rb[data-type="harpoon"]'); });
    await heard('upgrading', async () => { await page.mouse.click(...(await tileXY(page, ...cell))); await sleep(400); await click(page, '#b-up'); });
    await heard('selling', async () => { if (!(await click(page, '#b-sell'))) throw new Error('no Sell button'); });
    await place(page, 5);
    await heard('starting a wave', () => click(page, '#b-next'));
    await heard('towers firing and fog popping', () => ev(page, () => { App.ui.speed = 4; }), 5000);
    await heard('a leak', () => ev(page, () => { const G = App.G; G.towers.length = 0; G.enemies.forEach((e) => { e.s = e.R.len - 0.05; }); }), 700);
    await heard('winning', () => win(page), 800);
    for (const name of ['lose', 'tide', 'ebb', 'stormbell', 'bellready', 'boss', 'douse', 'upgrade', 'sell'])
      await heard('event "' + name + '"', () => ev(page, (k) => { const G = App.G, p = G.phase; if (k === 'lose') { G.phase = 'wave'; LCUI.onEvent({ k: 'defeat' }); G.phase = p; } else if (k === 'tide' || k === 'ebb') LCUI.onEvent({ k: 'tide', tide: k === 'tide' ? 'high' : 'low' }); else LCUI.onEvent({ k, t: G.towers[0], type: 'wisp', e: { type: 'wisp' } }); }, name), 300);
    await close(page);
  }
};

// a second tap on the same spot, 70 ms later, never buys or starts twice
T.double = async () => {
  const twice = async (page, p) => { await page.mouse.click(p[0], p[1]); await sleep(70); await page.mouse.click(p[0], p[1]); await sleep(600); };
  const at = (page, sel) => ev(page, (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel);
  let page = await open(campaign(6));
  await start(page, 5); await ev(page, () => { App.G.shells = 999; });
  const cell = await freeCell(page, 'harpoon');
  await page.mouse.click(...(await tileXY(page, ...cell))); await sleep(500);
  let s0 = await ev(page, () => [App.G.shells, App.G.towers.length, LC.towerCost(App.G, 'harpoon')]);
  await twice(page, await at(page, '#ring .rb[data-type="harpoon"]'));
  let s1 = await ev(page, () => [App.G.shells, App.G.towers.length, App.G.towers[0] && App.G.towers[0].level]);
  if (s0[0] - s1[0] > s0[2] || s1[1] > s0[1] + 1) fail('build ring, double tap', 'one Harpoon costs ' + s0[2] + ', ' + (s0[0] - s1[0]) + ' shells were taken for ' + (s1[1] - s0[1]) + ' tower(s)');
  await ev(page, () => { LCUI.closeRing(); App.ui.selected = null; App.ui.placing = null; App.G.shells = 999; }); await sleep(300);
  await page.mouse.click(...(await tileXY(page, ...cell))); await sleep(600);
  s0 = await ev(page, () => { const t = App.G.towers[0]; return [App.G.shells, t.level, LC.upgradeCost(App.G, t)]; });
  const up = await at(page, '#b-up');
  if (up) { await twice(page, up); s1 = await ev(page, () => [App.G.shells, App.G.towers[0].level]); if (s1[1] - s0[1] > 1 || s0[0] - s1[0] > s0[2]) fail('tower panel Upgrade, double tap', 'bought ' + (s1[1] - s0[1]) + ' levels for ' + (s0[0] - s1[0]) + ' shells; one tap shows ' + s0[2]); }
  await ev(page, () => { LCUI.closeOverlay(); App.ui.selected = null; LCUI.messagesReset(); });
  await twice(page, await at(page, '#b-next'));
  const w = await ev(page, () => App.G.wave); if (w > 1) fail('Start button, double tap', 'started ' + w + ' waves');
  await close(page);
  page = await open(campaign(6, { pearls: 500 }));
  await ev(page, () => LCUI.showVillage(() => {})); await sleep(900);
  await click(page, '.vs[data-spot="netloft"]'); await sleep(400);
  const price = await ev(page, () => parseInt(document.querySelector('[data-b="netloft"] .vc-cost').textContent, 10));
  const p0 = (await data(page)).pearls, b = await at(page, '[data-b="netloft"]');
  await twice(page, b); await sleep(2000);
  const p1 = (await data(page)).pearls;
  if (p0 - p1 > price) fail('Village rebuild button, double tap', 'the price is ' + price + ', ' + (p0 - p1) + ' pearls were taken');
  await close(page);
  page = await open(campaign(6));
  await start(page, 5); await win(page);
  const nx = await at(page, '#o-next');
  if (nx) { await twice(page, nx); await sleep(1200); const st = await ev(page, () => ({ card: !!document.querySelector('#overlay .reveal, #overlay .res, #overlay .ns, #overlay .modal, #overlay .rv'), night: App.G.night, wave: App.G.wave })); if (!st.card && st.night !== 6 && st.night !== 5) fail('victory card, double tap on Next', 'landed on Night ' + st.night); }
  await close(page);
  await doubleTaps();
};

// Every button that closes, builds or opens, tapped twice with a finger: the second tap must do nothing at all. Each case is
// run once with one tap and then with two, 90 and 200 ms apart, and the screen, the money and the messages must come out the
// same. The board under a closed card answers a stray tap with a refusal, and a card opened under the finger takes it.
const DOUBLE_JOBS = 4; // pages side by side: each tap has a page of its own, from a fresh save
function tapCases(page) {
  const COAST = ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'];
  const sim = (f, a) => ev(page, f, a);
  const board = async (opt = {}) => { // Night 5, four Harpoons, shells to spare
    await start(page, 5);
    await sim((o) => { const G = App.G; G.shells = 999; let k = 0; for (let r = 2; r < LC.ROWS && k < o.towers; r++) for (let c = 6; c < LC.COLS - 4 && k < o.towers; c += 2) if (LC.place(G, 'harpoon', c, r)) k++; G.shells = o.shells === undefined ? 999 : o.shells; }, { towers: opt.towers === undefined ? 2 : opt.towers, shells: opt.shells });
    await sleep(300);
  };
  const panel = async (level = 0, o = {}) => { await board(o); await sim((l) => { const t = App.G.towers[0]; for (let i = 0; i < l; i++) LC.upgrade(App.G, t, 0); App.ui.selected = t; }, level); await sleep(400); };
  const pause = async () => { await board(); await click(page, '#b-pause'); await sleep(600); };
  const map = async () => { await sim(() => LCUI.showNights()); await sleep(900); };
  const cards = async () => { await board(); await sim(() => { App.G.offer = { cards: [{ id: 'salvage' }, { id: 'lampoil' }, { id: 'tar' }] }; LCUI.showOffer(); }); await sleep(700); };
  const lost = async () => { await board(); await sim(() => { App.ui.paused = false; LC.startWave(App.G); App.G.lives = 1; App.ui.speed = 4; }); await page.waitForFunction(() => App.G.enemies.length, null, { timeout: 8000 }); await sim(() => App.G.enemies.forEach((e) => { e.s = e.R.len - 0.01; })); await page.waitForSelector('#o-rw', { timeout: 12000 }); await sleep(900); };
  const finds = async () => { await start(page, 0, 'uncharted'); await sim((l) => { LCUI.startRun('uncharted', 0, { seed: 4243, loadout: l }); LCUI.messagesReset(); LCUI.hideBubble(); App.G.offer = { un: true, cards: ['wreck', 'bigger', 'cluster'].map((id) => ({ id })) }; LCUI.unchartedFinds(); }, COAST); await sleep(900); };
  const tile = async () => { await board({ towers: 0 }); const c = await freeCell(page, 'harpoon'); await page.touchscreen.tap(...(await tileXY(page, ...c))); await sleep(600); };
  const cases = [
    ['building from the ring', tile, '#ring .rb[data-type="harpoon"]'],
    ['Upgrade', () => panel(0), '#b-up'],
    ['Upgrade to the final choice', () => panel(1), '#b-up'],
    ['Sell', () => panel(0), '#b-sell'],
    ['Move', async () => { await board(); await sim(() => { App.G.haul = 1; App.G.tideTurns = 1; App.ui.selected = App.G.towers[0]; }); await sleep(400); }, '#b-haul'],
    ['closing the tower panel', () => panel(0), '#b-x'],
    ['a final upgrade', async () => { await panel(1); await click(page, '#b-up'); await sleep(700); }, '.brb[data-i="0"]'],
    ['Not now', async () => { await panel(1); await click(page, '#b-up'); await sleep(700); }, '#br-x'],
    ['Start', () => board(), '#b-next'],
    ['Pause', () => board(), '#b-pause'],
    ['a washed-ashore card', cards, '.brb[data-i="0"]'],
    ['Resume', pause, '#o-res'],
    ['pause to Settings', pause, '#o-set'],
    ['pause to Settings, tapped on its name', pause, '#o-set', 11, 0.85], // where Back up your progress comes up, under the thumb
    ['pause to Village', pause, '#o-vil'],
    ['pause to the Log', pause, '#o-log'],
    ['pause to All nights', pause, '#o-nights'],
    ['Settings, Back', async () => { await pause(); await click(page, '#o-set'); await sleep(700); }, '#o-sback'],
    ['Village, Back', async () => { await pause(); await click(page, '#o-vil'); await sleep(1100); }, '#o-back'],
    ['the Log, Back', async () => { await pause(); await click(page, '#o-log'); await sleep(1100); }, '#lg-back'],
    ['map to Village', map, '#ns-vil'],
    ['map to the Log', map, '#ns-log'],
    ['map to Settings', map, '#ns-set'],
    ['map Settings, Back', async () => { await map(); await click(page, '#ns-set'); await sleep(700); }, '#o-sback'],
    ['map card, Play', map, '#ns-play'],
    ['tower pick, Back', async () => { await map(); await click(page, '#ns-play'); await sleep(1200); }, '#lo-back'],
    ['tower pick, Start', async () => { await map(); await click(page, '#ns-play'); await sleep(1200); }, '#lo-go'],
    ['map to Uncharted', map, '#m-uncharted'],
    ['Uncharted to the tower pick', async () => { await map(); await click(page, '#m-uncharted'); await sleep(1200); }, '#un-new'],
    ['Uncharted, Back', async () => { await map(); await click(page, '#m-uncharted'); await sleep(1200); }, '#un-back'],
    ['a find', finds, '.brb[data-i="0"]'],
    ['Rewind', lost, '#o-rw'],
    ['Give up', lost, '#o-end'],
    ['victory to the reward', async () => { await start(page, 7); await win(page); await sleep(700); }, '#o-next', 6],
    ['the reward card', async () => { await start(page, 7); await win(page); await sleep(700); await click(page, '#o-next'); await sleep(1300); }, '#rv-go', 6]
  ];
  // what the player would notice: which screen, what was spent, and what is being said
  const seen = () => sim(() => {
    const G = App.G, o = document.getElementById('overlay'), top = (q) => { const e = document.querySelector(q); return e ? e.className.replace(/ (still|leaving)\b/g, '') : ''; };
    return { screen: [o.classList.contains('show') && !o.classList.contains('leaving') ? top('#overlay > *') + '|' + ((o.querySelector('h1, h2') || {}).textContent || '') : '', top('#sheet > *'), App.ui.ring ? 'ring' : '', App.ui.selected ? 'panel' : '', App.ui.hauling ? 'moving' : '', App.ui.paused ? 'paused' : '', G.phase, G.wave, G.night].join(' '),
      spent: [G.shells, G.towers.map((t) => t.level + (t.branch || '')).join(), JSON.parse(localStorage.getItem('lantern-coast-v1') || '{}').pearls].join(' '),
      said: Array.from(document.querySelectorAll('.pill')).map((p) => p.textContent).join(' / ') };
  });
  return { cases, seen, board, sim };
}
const doubleTaps = async () => {
  const touch = { viewport: { width: 852, height: 393 }, hasTouch: true, isMobile: true };
  const table = tapCases(null).cases; // names, buttons and saves; each page builds its own steps
  const run = async (i, gap, tries = 0) => {
    let again = false;
    const page = await open(campaign(table[i][3] || 11, { pearls: 500 }), touch);
    try {
      await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 30000 });
      const t = tapCases(page), [, way, sel] = t.cases[i];
      await way();
      const p = await ev(page, ([sel, y]) => { const e = document.querySelector(sel); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height * y] : null; }, [sel, table[i][4] || 0.5]);
      if (!p) throw new Error('no ' + sel);
      await ev(page, () => { const T = window.__taps = []; ['pointerdown', 'pointerup'].forEach((n) => window.addEventListener(n, (e) => T.push(e.timeStamp), true)); });
      await page.touchscreen.tap(...p);
      if (gap) { await sleep(gap); await page.touchscreen.tap(...p); }
      await sleep(1400 - gap);
      const was = await ev(page, () => Math.round(window.__taps[2] - window.__taps[1]));
      if (gap && was > 280) { // a busy computer tapped too slowly: that is two separate taps, so try again
        if (tries < 10) { again = true; return null; }
        throw new Error('the taps kept coming ' + was + ' ms apart instead of ' + gap);
      }
      if (page.errs.length) throw new Error('page error: ' + page.errs[0]);
      return await t.seen();
    } finally { await close(page); if (again) return run(i, gap, tries + 1); }
  };
  const jobs = table.map((c, i) => i);
  await Promise.all(Array.from({ length: DOUBLE_JOBS }, async () => {
    while (jobs.length) {
      const i = jobs.shift(), name = table[i][0];
      try {
        const one = await run(i, 0);
        for (const gap of [90, 200]) {
          const two = await run(i, gap), where = name + ', double tap ' + gap + ' ms';
          if (two.screen !== one.screen) fail(where, 'the second tap changes the screen: one tap leaves "' + one.screen.trim() + '", two leave "' + two.screen.trim() + '"');
          if (two.spent !== one.spent) fail(where, 'the second tap spends or changes something: ' + one.spent + ' after one tap, ' + two.spent + ' after two');
          if (two.said !== one.said) fail(where, 'the second tap says something else: "' + one.said + '" after one tap, "' + two.said + '" after two');
        }
      } catch (e) { fail(name + ', double tap', 'could not check: ' + e.message.split('\n')[0]); }
    }
  }));
  // and fast play loses nothing: right after building, the free spot nearest to the button just tapped opens its own ring.
  // (Until 2026-12-31 this built on two spots four tiles apart, so a guard that swallowed the next tile went unseen.)
  const page = await open(campaign(11), touch), t = tapCases(page);
  for (const gap of [120, 200, 300]) {
    await t.board({ towers: 0 });
    let tried = 0, near = 99;
    for (const cell of [[6, 4], [9, 4], [11, 5], [2, 3]]) {
      if (!(await t.sim(([c, r]) => LC.cellAllows(App.G, 'harpoon', c, r) && !App.G.grid[r][c], cell))) continue;
      await page.touchscreen.tap(...(await tileXY(page, ...cell))); await sleep(500);
      const rb = await t.sim(() => { const e = document.querySelector('#ring .rb[data-type="harpoon"]'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      if (!rb) continue;
      const free = await t.sim(([c0, r0]) => { const o = []; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if ((c !== c0 || r !== r0) && !App.G.grid[r][c] && LC.cellAllows(App.G, 'harpoon', c, r)) o.push([c, r]); return o; }, cell);
      let best = null;
      for (const f of free) { const at = await tileXY(page, ...f), d = Math.hypot(at[0] - rb[0], at[1] - rb[1]); if (d > 18 && (!best || d < best.d)) best = { at, d, f }; }
      if (!best) continue;
      await page.touchscreen.tap(...rb); await sleep(gap); await page.touchscreen.tap(...best.at); await sleep(150);
      tried++; near = Math.min(near, best.d);
      const ring = await t.sim(() => App.ui.ring && [App.ui.ring.c, App.ui.ring.r].join());
      if (ring !== best.f.join()) fail('building fast', 'a tap on the next spot ' + gap + ' ms after building is lost (' + best.d.toFixed(0) + ' px from the button)');
      await t.sim(() => LCUI.closeRing()); await sleep(450);
    }
    if (!tried || near > 45) fail('building fast', 'could not check: ' + tried + ' spots tried, the nearest ' + near.toFixed(0) + ' px away');
  }
  await close(page);
};

// every button on every screen changes something when tapped
T.buttons = async () => {
  const signature = (page) => ev(page, () => {
    const G = App.G, U = App.ui, o = document.getElementById('overlay');
    return JSON.stringify([o.innerHTML.replace(/style="[^"]*"/g, ''), o.className, document.body.className, document.getElementById('bubble').className, [...document.querySelectorAll('.pill')].map((p) => p.textContent),
      localStorage.getItem('lantern-coast-v1'), G.night, G.shells, G.wave, G.phase, G.t === 0, U.speed, U.paused, U.burstArmed, !!U.hauling, U.selected && U.selected.id + ':' + U.selected.level, U.lensOpen, !!U.ring, G.towers.length, G.ab.bell > 0, document.getElementById('rules').hidden, window.__opened || 0]);
  });
  const screens = [
    ['battle', async (p) => { await start(p, 9); await place(p, 2); }],
    ['battle, wave running', async (p) => { await start(p, 9); await place(p, 2); await ev(p, () => LC.startWave(App.G)); await sleep(500); }],
    ['tower panel', async (p) => { await start(p, 9); await place(p, 1); await ev(p, () => { App.G.shells = 999; App.G.haul = 1; App.ui.selected = App.G.towers[0]; }); await sleep(400); }],
    ['pause menu', async (p) => { await start(p, 9); await click(p, '#b-pause'); await sleep(500); }],
    ['settings', async (p) => { await start(p, 9); await click(p, '#b-pause'); await sleep(500); await click(p, '#o-set'); await sleep(500); }],
    ['map', async (p) => { await ev(p, () => LCUI.showNights()); await sleep(1000); }],
    ['village', async (p) => { await ev(p, () => LCUI.showVillage(() => { window.__opened = 1; })); await sleep(900); }],
    ['log', async (p) => { await ev(p, () => LCUI.showLog(() => { window.__opened = 1; })); await sleep(600); }],
    ['save code', async (p) => { await ev(p, () => LCUI.showSaveCode(() => { window.__opened = 1; })); await sleep(500); }],
    ['victory card', async (p) => { await start(p, 5); await win(p); }],
    ['defeat card', async (p) => { await start(p, 5); await ev(p, () => { const G = App.G; G.wave = 1; G.lives = 0; G.phase = 'defeat'; G.rewound = true; LCUI.showResults(); }); await sleep(600); }],
    ['tower pick', async (p) => { await ev(p, () => LCUI.startRun('night', 12)); await sleep(800); }]
  ];
  // three screens at a time: each tap needs a fresh load, so one at a time takes six minutes
  const one = async ([name, go]) => {
    const page = await open(campaign(11, { pearls: 500 }));
    await go(page);
    const list = await ev(page, () => {
      const root = document.querySelector('#overlay.show') || document.getElementById('app');
      return [...root.querySelectorAll('button, a[href], [role="button"]')].map((b, i) => {
        const r = b.getBoundingClientRect(), s = getComputedStyle(b), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
        if (!r.width || s.visibility === 'hidden' || +s.opacity < 0.1 || b.disabled || !hit || !(b === hit || b.contains(hit))) return null;
        b.setAttribute('data-sc', i);
        const sel = b.classList.contains('on') || b.classList.contains('sel') || b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true';
        return sel ? null : { i, label: (b.id || b.getAttribute('aria-label') || b.getAttribute('data-n') || b.innerText || b.className).toString().replace(/\s+/g, ' ').slice(0, 40) };
      }).filter(Boolean);
    });
    for (const b of list.filter((b, i) => !(/^\d+$/.test(b.label) && i > 2)).slice(0, 9)) {
      await page.reload(); await ready(page); await ev(page, () => { window.__opened = 0; });
      await go(page);
      const marked = await ev(page, (i) => { const root = document.querySelector('#overlay.show') || document.getElementById('app'); const e = root.querySelectorAll('button, a[href], [role="button"]')[i]; if (!e) return false; document.querySelectorAll('[data-sc]').forEach((q) => q.removeAttribute('data-sc')); e.setAttribute('data-sc', i); return true; }, b.i);
      if (!marked) continue;
      await sleep(300);
      const before = await signature(page);
      if (!(await click(page, '[data-sc="' + b.i + '"]'))) continue;
      await sleep(700);
      let after = await signature(page).catch(() => 'left the page');
      if (before === after && /share|copy/i.test(b.label)) continue; // goes to the system's share sheet or clipboard
      if (before === after) (name === 'tower pick' ? mislead : fail)(name + ', button "' + b.label + '"', 'tapping it does nothing and nothing says why');
    }
    if (!list.length) fail(name, 'a dead end: no button can be tapped');
    if (page.errs.length) fail(name, 'page error: ' + page.errs[0]);
    await close(page);
  };
  const wanted = argv.indexOf('--screens') > 0 ? argv[argv.indexOf('--screens') + 1].split(',') : null;
  const queue = screens.filter((x) => !wanted || wanted.includes(x[0]));
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) await one(queue.shift()); }));
  // tower pick: a seventh tower, and the new one that is locked in, each say why nothing changed, and nothing changes
  if (!wanted || wanted.includes('tower pick')) {
    const page = await open(campaign(8));
    await ev(page, () => LCUI.startRun('night', 9)); await sleep(800);
    const look = () => ev(page, () => ({ said: document.querySelector('.lo .sub').textContent, picked: [...document.querySelectorAll('.brb.on')].map((b) => b.dataset.t).join() }));
    const lock = await ev(page, () => LC.NIGHTS[9].newTower || LC.NIGHTS[8].reward.id);
    const six = (await look()).picked.split(',').filter(Boolean);
    if (six.length !== 6 || six.indexOf(lock) < 0) fail('tower pick', 'the check finds "' + six.join() + '" marked as chosen, not six with ' + lock + ' among them: it may be looking for a mark the screen no longer has');
    for (const [what, pick, words] of [['a seventh tower', () => ev(page, () => document.querySelector('.brb[data-t]:not(.on)').dataset.t), /Six is the most .*Take one out first/], ['the new tower', () => lock, /is new tonight, so it stays/]]) {
      const before = await look(), t = await pick(); await click(page, '.brb[data-t="' + t + '"]'); await sleep(300); const after = await look();
      if (before.picked !== after.picked) fail('tower pick, ' + what, 'tapping it changed the six');
      if (!words.test(after.said)) mislead('tower pick, ' + what, 'tapping it does nothing and nothing says why');
    }
    await close(page);
  }
};

const clock = (page) => ev(page, () => [+App.G.t.toFixed(2), +App.G.countdown.toFixed(2), App.G.wave]);
const frozen = async (page, where, ms = 1600) => { const a = await clock(page); await sleep(ms); const b = await clock(page); if (a.join() !== b.join()) fail(where, 'the game keeps running behind it (' + (b[0] - a[0]).toFixed(1) + ' s of battle and ' + Math.max(0, a[1] - b[1]).toFixed(1) + ' s of countdown in ' + ms / 1000 + ' s)'); };
const running = async (page, where) => { const a = await clock(page); await sleep(900); const b = await clock(page); if (a[0] === b[0]) fail(where, 'the game stays frozen'); };

// no card and no pause lets the battle or the countdown run on
T.pause = async () => {
  const page = await open(campaign(11));
  const battle = async () => { await start(page, 9); await place(page, 1); await ev(page, () => { App.G.lives = 99; LC.startWave(App.G); }); await sleep(600); };
  const counting = async () => { await start(page, 9); await place(page, 1); await ev(page, () => { const G = App.G; G.wave = 3; G.phase = 'prep'; G.countdownOn = true; G.countdown = 8; G.turnHold = false; G.countdownHold = false; }); await sleep(200); };
  for (const [nm, set] of [['during a wave', battle], ['during the countdown', counting]]) {
    await set(); await click(page, '#b-pause'); await sleep(500); await frozen(page, 'pause menu ' + nm);
    for (const [btn, card] of [['#o-set', 'Settings'], ['#o-vil', 'Village from the pause menu'], ['#o-log', 'Keeper\'s Log from the pause menu']]) {
      await set(); await click(page, '#b-pause'); await sleep(500); await click(page, btn); await sleep(900); await frozen(page, card + ' ' + nm);
    }
  }
  await set2();
  async function set2() {
    await battle(); await click(page, '#b-pause'); await sleep(500); await click(page, '#o-res'); await sleep(300); await running(page, 'after Resume');
    await battle(); await ev(page, () => LCUI.showBranch(App.G.towers[0])); await sleep(300); await frozen(page, 'upgrade choice card during a wave');
    await counting(); await ev(page, () => { App.G.offer = { cards: [{ id: 'salvage' }, { id: 'whetstone' }] }; LCUI.showOffer(); }); await sleep(400); await frozen(page, 'washed ashore card');
  }
  await close(page);
};

// leave the tab mid-wave and come back
T.tab = async () => {
  const page = await open(campaign(11));
  await start(page, 9); await place(page, 1); await ev(page, () => { App.G.lives = 99; LC.startWave(App.G); }); await sleep(800);
  await ev(page, () => window.__hide(true)); await sleep(200); await frozen(page, 'tab switched away');
  await ev(page, () => window.__hide(false)); await sleep(900);
  await frozen(page, 'back to the tab mid-wave, before any tap'); // it waits, paused, until the player says so
  const st = await ev(page, () => ({ card: !!document.querySelector('#overlay.show .modal'), said: /paused|resume/i.test(document.getElementById('app').innerText + document.getElementById('overlay').innerText) }));
  const a = await clock(page); await sleep(900); const moving = (await clock(page))[0] !== a[0];
  if (!moving && !st.card && !st.said) mislead('back to the tab mid-wave', 'the battle is frozen and nothing on screen says paused or offers Resume (ui.paused stays true; only the pause button, then Resume, gets out)');
  if (!moving && !st.card) { await page.mouse.click(400, 200); await sleep(500); if (await ev(page, () => App.ui.paused)) mislead('back to the tab mid-wave', 'a tap on the board does not get the battle going again'); else await ev(page, () => { window.__hide(true); window.__hide(false); }); } // left and came back: paused again
  if (!moving) { await click(page, '#b-pause'); await sleep(500); if (await click(page, '#o-res')) await sleep(400); await running(page, 'after coming back to the tab and resuming'); }
  await close(page);
};

// turn the phone upright mid-battle and back
T.rotate = async () => {
  const page = await open(campaign(11), { viewport: { width: 852, height: 393 }, hasTouch: true, isMobile: true });
  await start(page, 9); await place(page, 3); await ev(page, () => { App.G.lives = 99; LC.startWave(App.G); }); await sleep(800);
  const n = await ev(page, () => App.G.towers.length);
  await page.setViewportSize({ width: 393, height: 852 }); await sleep(600);
  if (await ev(page, () => !document.getElementById('rotate').classList.contains('show'))) fail('phone turned upright mid-wave', 'no "turn your phone" card');
  await frozen(page, 'phone turned upright mid-wave');
  await page.setViewportSize({ width: 852, height: 393 }); await sleep(900);
  if (await ev(page, () => document.getElementById('rotate').classList.contains('show'))) fail('phone turned back', 'the "turn your phone" card stays up');
  await running(page, 'phone turned back');
  if ((await ev(page, () => App.G.towers.length)) !== n) fail('phone turned back', 'towers were lost');
  const inside = await ev(page, () => { const r = document.getElementById('cv').getBoundingClientRect(); return r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.width > innerWidth * 0.5; });
  if (!inside) fail('phone turned back', 'the board does not fit the screen');
  await close(page);
};

// computer players: Escape, Tab and Enter
T.keyboard = async () => {
  const page = await open(campaign(11));
  await start(page, 9);
  await page.keyboard.press('Escape'); await sleep(500);
  if (await ev(page, () => !document.querySelector('#overlay.show .mn'))) fail('Escape in a battle', 'does not open the pause menu');
  await page.keyboard.press('Escape'); await sleep(500);
  if (await ev(page, () => !!document.querySelector('#overlay.show .mn'))) fail('Escape on the pause menu', 'does not close it');
  await page.keyboard.press('Escape'); await sleep(500);
  // focus moved into the card when it opened counts as reached; otherwise count the presses of Tab it takes
  let first = 0, inCard = await ev(page, () => !!document.activeElement.closest('#overlay'));
  for (let i = 1; i <= 25 && !inCard; i++) { await page.keyboard.press('Tab'); if (await ev(page, () => !!document.activeElement.closest('#overlay'))) { first = i; inCard = true; break; } }
  if (!inCard) fail('pause menu by keyboard', 'Tab never reaches a button on the card');
  else {
    if (first > 1) mislead('pause menu by keyboard', 'it takes ' + first + ' presses of Tab to reach the card: focus is not moved into it');
    const ring = await ev(page, () => { const e = document.activeElement, s = getComputedStyle(e); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none'; });
    if (!ring) fail('pause menu by keyboard', 'the focused button shows no outline');
    await page.keyboard.press('Enter'); await sleep(600);
    if (await ev(page, () => !!document.querySelector('#overlay.show .mn'))) fail('pause menu by keyboard', 'Enter on the first button (Resume) does nothing');
  }
  // Esc closes what is open on the board, one thing at a time, before it pauses
  const cell = await freeCell(page, 'harpoon');
  await ev(page, ([c, r]) => LCUI.openRing(c, r), cell); await page.keyboard.press('Escape'); await sleep(400);
  if (await ev(page, () => !!App.ui.ring || !!document.querySelector('#overlay.show'))) fail('Escape on the build ring', 'does not just close the ring');
  await place(page); await ev(page, () => { App.ui.selected = App.G.towers[0]; }); await sleep(300);
  await page.keyboard.press('Escape'); await sleep(400);
  if (await ev(page, () => !!App.ui.selected || !!document.querySelector('#overlay.show'))) fail('Escape on the tower panel', 'does not just close the panel');
  // Space and Enter call the wave when nothing has the focus, and a button clicked before doesn't keep it
  for (const key of [' ', 'Enter']) {
    await start(page, 9); await place(page); await click(page, '#b-fast'); await sleep(200);
    const speed = await ev(page, () => App.ui.speed);
    await page.keyboard.press(key); await sleep(400);
    const got = await ev(page, () => ({ wave: App.G.wave, speed: App.ui.speed }));
    if (got.wave !== 1) fail('keyboard in battle', JSON.stringify(key) + ' does not start the first wave');
    if (got.speed !== speed) fail('keyboard in battle', JSON.stringify(key) + ' pressed the button clicked before, too');
  }
  // the screens with a Back button: Esc is that button
  for (const [name, go, gone] of [
    ['Village', () => LCUI.showVillage(() => LCUI.showNights()), '#o-back'],
    ['Keeper\'s Log', () => LCUI.showLog(() => LCUI.showNights()), '#lg-back'],
    ['the tower pick', () => LCUI.startRun('night', 24), '#lo-back']
  ]) {
    await ev(page, () => LCUI.showNights()); await sleep(500);
    await ev(page, go); await sleep(900);
    if (!(await page.$(gone))) { note('Escape on ' + name, 'its Back button was not found'); continue; }
    await page.keyboard.press('Escape'); await sleep(900);
    if (await page.$(gone)) fail('Escape on ' + name, 'does not go back');
  }
  await ev(page, () => LCUI.showNights()); await sleep(600);
  await click(page, '#ns-set'); await sleep(500); await page.keyboard.press('Escape'); await sleep(600);
  if (await page.$('#o-sback') || !(await page.$('#ns-set'))) fail('Escape in Settings on the map', 'does not come back to the map');
  await close(page);
  await covered();
};
// Nothing behind a card, sheet, map, Village, Log or menu can be reached or pressed with the keyboard, focus goes into what is
// on top and comes back, and the board is never left switched off.
async function covered() {
  const page = await open(campaign(11, { pearls: 900 }), { reducedMotion: 'reduce' });
  const tab = async (where, n = 24) => { // every stop of the Tab key must be on the top layer
    for (let i = 0; i < n; i++) {
      await page.keyboard.press('Tab');
      const bad = await ev(page, () => {
        const e = document.activeElement; if (!e || e === document.body) return null;
        const o = document.getElementById('overlay'), top = document.querySelector('#overlay > .sheet#sheet') || (o.classList.contains('show') && !o.classList.contains('leaving') ? o : document.getElementById('app'));
        const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const under = !top.contains(e) || (e.closest('.vs') && hit && hit.closest('.vg-panel')) || getComputedStyle(e).visibility === 'hidden';
        return under ? (e.id || e.getAttribute('data-n') || e.getAttribute('aria-label') || e.className) : null;
      });
      if (bad) { fail(where, 'the Tab key reaches "' + bad + '", which is covered'); return false; }
    }
    return true;
  };
  const focused = () => ev(page, () => { const e = document.activeElement; return !e || e === document.body ? '' : e.id || e.className; });
  const tabTo = async (id) => { for (let i = 0; i < 30; i++) { if ((await focused()) === id) return true; await page.keyboard.press('Tab'); } return false; };
  const press = async (key, ms = 700) => { await page.keyboard.press(key); await sleep(ms); };
  const boardFree = async (where) => {
    const left = await ev(page, () => ['app', 'hud', 'stage', 'bottom', 'overlay'].filter((i) => document.getElementById(i).hasAttribute('inert')));
    if (left.length) fail(where, 'the battle is left switched off afterwards (' + left.join() + ')');
    await ev(page, () => { if (document.activeElement) document.activeElement.blur(); });
    if (!(await tabTo('b-pause'))) fail(where, 'afterwards the Pause button cannot be reached');
  };
  const end = async (won, p = page) => { await ev(p, (won) => { const G = App.G; App.ui.paused = false; G.offer = null; G.queue = []; G.spawnQ = []; G.enemies.length = 0; if (won) { G.wave = G.total; G.phase = 'wave'; } else { G.wave = 2; G.lives = 0; G.rewound = true; G.phase = 'defeat'; LCUI.onEvent({ k: 'defeat' }); } }, won); await p.waitForFunction(() => document.querySelector('#overlay .res'), null, { timeout: 12000 }); await sleep(600); };
  for (const won of [false, true]) {
    const where = won ? 'the victory card' : 'the loss card';
    await start(page, 3); await end(won);
    await tab(where);
    if (await ev(page, () => { if (document.activeElement) document.activeElement.blur(); document.getElementById('b-pause').focus(); return document.activeElement.id === 'b-pause'; })) await press('Enter', 400);
    await ev(page, () => { if (document.activeElement) document.activeElement.blur(); }); await press('Escape', 400); await press(' ', 400);
    if (!(await ev(page, () => !!document.querySelector('#overlay.show .res')))) fail(where, 'the keyboard can swap it for the pause menu, and the night is stuck');
    await ev(page, () => { const b = document.getElementById('b-pause'); b.click(); });
    if (!(await ev(page, () => !!document.querySelector('#overlay.show .res')))) fail(where, 'a press of the hidden Pause button opens the pause menu over it');
  }
  await start(page, 5);
  await ev(page, () => { const G = App.G; G.wave = 3; G.lives = 0; G.phase = 'defeat'; G.rewound = false; LCUI.onEvent({ k: 'defeat' }); });
  if (await page.waitForSelector('#o-rw', { timeout: 5000 }).catch(() => null)) { await sleep(500); await tab('the rewind card'); }
  else note('the rewind card', 'did not come up');
  await start(page, 9);
  await ev(page, () => document.activeElement.blur());
  await tabTo('b-pause'); await press('Enter');
  if ((await focused()) !== 'o-res') fail('Pause opened by keyboard', 'focus is not on Resume');
  await tab('the pause menu');
  await tabTo('o-set'); await press('Enter');
  if (!(await ev(page, () => !!document.activeElement.closest('#overlay')))) fail('Settings from the pause menu', 'focus does not go into it');
  await tab('Settings from the pause menu'); await tabTo('o-sback'); await press('Enter');
  if ((await focused()) !== 'o-set') fail('back from Settings to the pause menu', 'focus does not come back to Settings (on "' + (await focused()) + '")');
  await tabTo('o-res'); await press('Enter');
  if ((await focused()) !== 'b-pause') fail('Resume', 'focus does not come back to Pause (on "' + (await focused()) + '")');
  await boardFree('the pause menu');
  // the map, a sheet on it, and the two places off it
  await ev(page, () => { document.activeElement.blur(); LCUI.showNights(); }); await sleep(900);
  await tab('the map', 30);
  await click(page, '#ns-set'); await sleep(600);
  await press('Tab', 100); await press('Tab', 100); await press('Enter');
  if (await page.$('.vg')) { fail('Settings on the map', 'Tab, Tab, Enter presses the Village button behind it'); await press('Escape', 1200); }
  await ev(page, () => { LCUI.showNights(); }); await sleep(900);
  await page.keyboard.press('Tab'); await tabTo('ns-set'); await press('Enter');
  await tab('Settings on the map');
  if (await page.$('#sheet')) { await press('Escape'); if ((await focused()) !== 'ns-set') fail('closing Settings on the map', 'focus does not come back to its gear (on "' + (await focused()) + '")'); }
  await tabTo('ns-vil'); await press('Enter', 1200); await tab('the Village', 30);
  await ev(page, () => { const b = document.querySelector('.vs[data-spot="light"]'); if (b) b.focus(); }); await press('Enter');
  await tab('the lighthouse panel in the Village', 30);
  await press('Escape'); await press('Escape', 1200);
  await tabTo('ns-log'); await press('Enter', 1200); await tab('the Keeper\'s Log');
  await press('Escape', 1200);
  if ((await focused()) !== 'ns-log') fail('closing the Keeper\'s Log', 'focus does not come back to its button (on "' + (await focused()) + '")');
  await ev(page, () => LCUI.showGate(0, () => LCUI.showNights())); await sleep(600); await tab('the full-game card');
  await press('Escape', 900);
  // the map scene after a win (it only plays with motion on): on from the unlock card into the next night, and by way of the map
  for (const way of ['rv-go', 'rv-nights']) {
    const where = 'the map scene after a win, by ' + (way === 'rv-go' ? 'Play on the unlock card' : 'All nights');
    const moving = await open(campaign(4, { pearls: 10 }));
    const at = () => ev(moving, () => !document.querySelector('#overlay.show') && !document.querySelector('.mx-hand') && !document.querySelector('.vl'));
    const key = async (k, ms = 900) => { await moving.keyboard.press(k); await sleep(ms); };
    const to = async (id) => { for (let i = 0; i < 30; i++) { if ((await ev(moving, () => document.activeElement.id)) === id) return true; await moving.keyboard.press('Tab'); } return false; };
    await start(moving, 5); await end(true, moving);
    await key('Tab'); await to('o-next'); await key('Enter', 1500);
    if (!(await to(way))) fail('the unlock card', 'Tab never reaches its ' + way + ' button');
    await key('Enter', 1200);
    for (let i = 0; i < 6; i++) { await key('Tab', 150); const bad = await ev(moving, () => { const e = document.activeElement, o = document.getElementById('overlay'); return e && e !== document.body && o.classList.contains('show') && !o.contains(e) ? e.id || e.className : null; }); if (bad) { fail(where, 'the Tab key reaches "' + bad + '", which is covered'); break; } }
    for (let i = 0; i < 25 && !(await at()); i++) {
      await ev(moving, () => { const b = document.getElementById('lo-go') || document.querySelector('#ns-play:not([inert] *)'); if (b) b.click(); else { const c = document.querySelector('.mx-catch'); if (c) c.click(); } });
      await sleep(700);
    }
    if (!(await at())) note(where, 'the battle did not come up');
    else {
      const left = await ev(moving, () => ['app', 'hud', 'stage', 'bottom', 'overlay'].filter((i) => document.getElementById(i).hasAttribute('inert')));
      if (left.length) fail(where, 'the battle is left switched off afterwards (' + left.join() + ')');
    }
    if (moving.errs.length) fail(where, 'page error: ' + moving.errs[0]);
    await close(moving);
  }
  // cards that wash up, the veil between places, and a phone held upright
  await start(page, 9);
  await ev(page, () => { App.G.offer = { cards: Object.keys(LC.FLOTSAM).slice(0, 3).map((id) => ({ id })) }; LCUI.showOffer(); }); await sleep(600);
  await tab('the washed-up cards'); await sleep(200);
  await ev(page, () => document.querySelector('#overlay [data-i="0"]').click()); await sleep(500);
  await boardFree('the washed-up cards');
  await ev(page, () => document.activeElement.blur());
  await click(page, '#b-pause'); await sleep(500); await click(page, '#o-vil'); await sleep(1500); await click(page, '#o-back'); await sleep(1500); await click(page, '#o-res'); await sleep(500);
  await boardFree('going to the Village and back');
  await page.setViewportSize({ width: 393, height: 852 }); await sleep(700);
  await ev(page, () => document.activeElement.blur()); await page.keyboard.press('Tab');
  if (await focused()) fail('phone held upright', 'the Tab key reaches "' + (await focused()) + '" behind the turn-your-phone screen');
  await page.setViewportSize({ width: 852, height: 393 }); await sleep(700);
  await ev(page, () => { if (document.querySelector('#overlay.show')) LCUI.closeOverlay(); App.ui.paused = false; });
  await boardFree('turning the phone back');
  if (page.errs.length) fail('keyboard', 'page error: ' + page.errs[0]);
  await close(page);
}

// with the system's "reduce motion" on: no shaking, nothing that loops forever
T.motion = async () => {
  const page = await open(campaign(11), { reducedMotion: 'reduce' });
  await ev(page, () => { window.__off = []; const s = CanvasRenderingContext2D.prototype.setTransform; CanvasRenderingContext2D.prototype.setTransform = function (...a) { if (this.canvas.width > 400 && a.length === 6 && window.__rec) { window.__off.push(Math.round(a[4] * 10) + ',' + Math.round(a[5] * 10)); window.__rec = false; } return s.apply(this, a); }; });
  await start(page, 9);
  const offs = await ev(page, () => new Promise((res) => { let n = 0; (function f() { App.G.shake = 1; window.__rec = true; if (++n < 30) requestAnimationFrame(f); else res([...new Set(window.__off)].length); })(); }));
  if (offs > 2) fail('reduce motion on, screen shake', 'the board still shakes (' + offs + ' different positions in half a second)');
  if (offs === 0) note('reduce motion', 'could not read the board position');
  for (const [name, go] of [['battle', () => null], ['pause menu', () => click(page, '#b-pause')], ['map', () => ev(page, () => LCUI.showNights())], ['village', () => ev(page, () => LCUI.showVillage(() => {}))], ['victory card', async () => { await start(page, 5); await win(page); }]]) {
    await go(); await sleep(1200);
    const loops = await ev(page, () => [...new Set(document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getTiming().iterations === Infinity && a.effect.target && a.effect.target.getClientRects().length).map((a) => (a.animationName || 'anim') + ' on .' + String(a.effect.target.getAttribute('class') || a.effect.target.id || a.effect.target.tagName).split(' ')[0]))].sort());
    if (loops.length) fail('reduce motion on, ' + name, 'still animating for ever: ' + loops.slice(0, 5).join('; '));
  }
  await close(page);
};

// after one visit, the game starts with no network
T.offline = async () => {
  const ctx = await browser.newContext({ viewport: { width: 852, height: 393 } });
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const index = URL_.replace(/[^/]*$/, '');
  await page.goto(index); await ready(page);
  const sw = await page.evaluate(() => !!(window.LC_CONFIG && window.LC_CONFIG.sw));
  if (sw) {
    await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.getRegistration().then((r) => r && r.active), null, { timeout: 8000 }).catch(() => {});
    await sleep(1500);
    await ctx.setOffline(true);
    const ok = await page.reload().then(() => page.waitForFunction(() => window.App && window.App.G, null, { timeout: 8000 })).then(() => true, () => false);
    if (!ok) fail('offline start after one visit', 'the game does not load');
  } else note('offline start', 'this build has no service worker');
  if (errs.length) fail('offline start', 'page error: ' + errs[0]);
  await ctx.close();
};

// a final upgrade that is no better than the other in anything, for the same price or more
T.capstone = async () => {
  const LC = require(path.join(here, '..', '..', 'src', 'sim.js'));
  const lower = new Set(['cost', 'period', 'recharge', 'minRange', 'pulse']), skip = new Set(['name', 'bd']);
  for (const [id, d] of Object.entries(LC.TOWER_DEFS)) {
    if (!d.alt) continue;
    const a = d.levels[2], b = d.alt, keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !skip.has(k));
    const score = (o, k) => (o[k] === undefined ? 0 : typeof o[k] === 'boolean' ? +o[k] : lower.has(k) ? -o[k] : o[k]);
    for (const [x, y] of [[a, b], [b, a]]) {
      const worse = keys.filter((k) => score(x, k) < score(y, k)), better = keys.filter((k) => score(x, k) > score(y, k));
      if (worse.length && !better.length) fail('upgrade choice, ' + d.name, '"' + x.name + '" is never the better pick: worse than "' + y.name + '" in ' + worse.join(', ') + ' and better in nothing');
    }
  }
};

// no night wins itself or falls to one tower, and each can be won by a computer player with unlimited shells.
// This finds only the gross cases: a night that is much too hard for an ordinary player passes.
T.balance = async () => {
  const LC = require(path.join(here, '..', '..', 'src', 'sim.js')), DT = 1 / 20;
  const cover = (G, c, r, range) => { let s = 0; for (const t of ['low', 'high']) { const R = LC.ROUTE[t]; for (let d = 0; d < R.len; d += 0.5) { const p = LC.pointAt(R, d, {}); if ((p.x - c - 0.5) ** 2 + (p.y - r - 0.5) ** 2 <= range * range) s++; } } return s * (LC.terrain(c, r) === 'S' ? 0.4 : 1); };
  const best = {};
  function cell(G, type) {
    const key = G.night + type;
    if (!best[key]) { const list = []; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.cellAllows(G, type, c, r)) list.push([c, r, cover(G, c, r, LC.TOWER_DEFS[type].levels[0].range)]); best[key] = list.sort((a, b) => b[2] - a[2]); }
    return best[key].find(([c, r]) => !G.grid[r][c] && LC.canPlace(G, type, c, r).ok);
  }
  function play(n, mode, seed, plan) {
    const N = LC.NIGHTS[n], towers = N.towers.length > 6 ? plan.filter((t) => N.towers.includes(t)).slice(0, 6) : N.towers;
    const G = LC.newGame({ seed, meta: {}, night: n, towers, noEvents: true });
    G.noOffers = true;
    let k = 0, next = 0;
    for (let i = 0; i < 20 * 60 * 40; i++) {
      if (G.phase === 'victory' || G.phase === 'defeat') break;
      if (i % 10 === 0) {
        if (mode === 'one' && G.towers.length < 6) { const q = cell(G, 'harpoon'); if (q) LC.place(G, 'harpoon', q[0], q[1]); }
        if (mode === 'rich') { // money is no object: if even this loses, nobody can win it
          G.shells = 1e6; const kinds = plan.filter((t) => G.towerSet.includes(t));
          for (let g = 0; g < 80 && G.towers.length < 26; g++) { const type = kinds[k++ % kinds.length], q = cell(G, type); if (q) LC.place(G, type, q[0], q[1]); }
          for (const t of G.towers) LC.upgrade(G, t, 0);
          if (G.enemies.length && G.ab.charges >= 1 && i >= next) { const e = G.enemies.reduce((a, b) => (b.s > a.s ? b : a)); LC.castSpot(G, e.x, e.y); next = i + 30; }
          if (LC.bellReady(G) && G.enemies.length > 4) LC.castBell(G);
        }
        if (G.phase === 'prep') LC.startWave(G);
      }
      LC.step(G, DT);
    }
    return G;
  }
  const plans = [['harpoon', 'mortar', 'harpoon', 'net', 'harpoon', 'lamppost', 'mortar', 'bell', 'foghorn', 'crabpot'], ['mortar', 'harpoon', 'net', 'mortar', 'bell', 'harpoon', 'lamppost', 'tidemill'], ['harpoon', 'net', 'harpoon', 'mortar', 'harpoon', 'mortar']];
  for (let n = 1; n < LC.NIGHTS.length; n++) {
    const idle = play(n, 'idle', 1, plans[0]);
    if (idle.phase === 'victory') fail('Night ' + n, 'wins with no towers and no taps');
    if (n >= 3) { const one = play(n, 'one', 1, plans[0]); if (one.phase === 'victory' && one.lives === LC.newGame({ seed: 1, meta: {}, night: n, noEvents: true }).lives) fail('Night ' + n, 'six Harpoons, never upgraded and no Bursts, win it without losing a life: trivially easy'); }
    let top = null;
    for (const [seed, p] of [[1, 0], [2, 1], [3, 2]]) { const G = play(n, 'rich', seed, plans[p]); if (G.phase === 'victory') { top = null; break; } if (!top || G.wave > top.wave) top = G; }
    if (top) fail('Night ' + n, 'cannot be won even with unlimited shells (gets to wave ' + top.wave + ' of ' + top.total + ')');
  }
};

// numbers quoted in the first-night tip, against what the player really holds
T.tips = async () => {
  const page = await open(null); await sleep(3500);
  const at = await ev(page, () => App.ui.suggest && [App.ui.suggest.c, App.ui.suggest.r]);
  if (!at) { fail('Night 1, first launch', 'no suggested build spot'); return close(page); }
  await page.mouse.click(...(await tileXY(page, ...at))); await sleep(500); await click(page, '#ring .rb[data-type="harpoon"]'); await sleep(900);
  const s = await ev(page, () => ({ tip: document.getElementById('bubble-t').textContent, shells: App.G.shells, cost: LC.towerCost(App.G, 'harpoon') }));
  const have = /(\d+) shells left/.exec(s.tip), more = /enough for (one|\d+) more/.exec(s.tip);
  if (have && +have[1] !== s.shells) fail('Night 1 tip', 'says "' + have[0] + '", the player has ' + s.shells);
  if (more) { const n = more[1] === 'one' ? 1 : +more[1]; if (n !== Math.floor(s.shells / s.cost)) fail('Night 1 tip', 'says "' + more[0] + '", ' + s.shells + ' shells buy ' + Math.floor(s.shells / s.cost)); }
  await close(page);
  await shellTipsRun();
  await outdatedAsks();
};

// A message that asks for something goes, or changes, once it cannot be done: while it shows and while it waits its turn.
async function outdatedAsks() {
  const page = await open(campaign(8));
  const said = () => ev(page, () => (document.getElementById('bubble').classList.contains('show') ? [document.getElementById('bubble-t').textContent] : []).concat(Array.from(document.querySelectorAll('.pill')).map((p) => p.textContent)).join(' / '));
  const never = async (where, re, why) => { await sleep(250); const t = await said(); if (re.test(t)) mislead(where, '"' + t + '" while ' + why); };
  const has = async (where, re) => { const t = await said(); if (!re.test(t)) fail(where, 'nothing to check, the screen says "' + t + '"'); };
  // a tap on the road points at the lights; then the shells are spent
  await start(page, 7); await ev(page, () => { App.G.shells = 200; });
  const road = await ev(page, () => { for (let r = 3; r < LC.ROWS; r++) for (let c = 5; c < LC.COLS - 5; c++) if (LC.ROUTE.low.cells[r * LC.COLS + c]) return [c, r]; });
  await page.mouse.click(...(await tileXY(page, ...road))); await sleep(300);
  await has('tap on the road', /glowing lights/);
  await ev(page, () => { App.G.shells = 3; });
  await never('tap on the road, then the shells are spent', /glowing lights/, 'nothing can be built');
  // a Snuffer's warning, with the bell rung while it shows and before it comes up
  for (const waiting of [false, true]) {
    await start(page, 7); await sleep(200);
    await ev(page, (waiting) => {
      const G = App.G; G.shells = 500; let t = null; for (let r = 2; r < LC.ROWS && !t; r++) for (let c = 5; c < LC.COLS - 4 && !t; c++) t = LC.place(G, 'harpoon', c, r);
      LCUI.messagesReset(); G.ab.bellOK = true; G.ab.bell = 0; G.ab.charges = 2; G.douseSaid = false; t.doused = G.t + 60;
      if (waiting) LCUI.toast('First things first.', null, 1700);
      LCUI.onEvent({ k: 'douse', t: t });
      if (waiting) G.ab.bell = 30;
    }, waiting);
    if (waiting) await sleep(1900); else { await sleep(200); await has('Snuffer warning', /ring the bell/); await ev(page, () => { App.G.ab.bell = 30; }); }
    const where = 'Snuffer warning, ' + (waiting ? 'still waiting its turn' : 'showing') + ' as the bell starts to recharge';
    await never(where, /ring the bell/i, 'the bell is recharging');
    await has(where, /Use a Burst/);
    await ev(page, () => { App.G.ab.charges = 0; App.G.ab.rech = 99; });
    await never(where + ', then no Burst is left', /Use a Burst|ring the bell/i, 'neither can be used');
  }
  // a warning can be read before it changes, and so can the line it changes to: once lit again by itself, once by the bell
  for (const rung of [false, true]) {
    await start(page, 7); await sleep(200);
    const times = await ev(page, (rung) => new Promise((done) => {
      const G = App.G, seen = {}, t0 = performance.now(); let t = null, hit = false;
      for (let r = 2; r < LC.ROWS && !t; r++) for (let c = 5; c < LC.COLS - 4 && !t; c++) t = LC.place(G, 'harpoon', c, r);
      LCUI.messagesReset(); G.ab.bellOK = true; G.ab.bell = 0; G.ab.charges = 2; G.douseSaid = false; t.doused = G.t + 60;
      LCUI.onEvent({ k: 'douse', t: t });
      (function look() {
        const now = performance.now() - t0, p = document.querySelector('.pill');
        if (p) { const q = seen[p.textContent] = seen[p.textContent] || [now, now]; q[1] = now; }
        if (!hit && now > (rung ? 2200 : 700)) { hit = true; if (rung) { G.st.bells = (G.st.bells || 0) + 1; G.ab.bell = 30; } t.doused = 0; }
        if (now > 6500) done(Object.keys(seen).map((k) => [k, Math.round(seen[k][1] - seen[k][0])])); else requestAnimationFrame(look);
      })();
    }), rung);
    const where = 'Snuffer warning, lit again ' + (rung ? 'by a late bell' : 'by itself at once');
    if (!times.some((x) => /lit again/.test(x[0]))) fail(where, 'never says so: ' + JSON.stringify(times));
    for (const [text, ms] of times) if (ms < 1400) mislead(where, '"' + text + '" was up for only ' + ms + ' ms, too short to read');
  }
  // relit by a real Burst, or sold: the advice goes at once
  for (const how of ['a Burst', 'a sale']) {
    await start(page, 7); await sleep(200);
    const ms = await ev(page, (how) => new Promise((done) => {
      const G = App.G; let t = null, off = 0; LC.startWave(G);
      for (let r = 2; r < LC.ROWS && !t; r++) for (let c = 5; c < LC.COLS - 4 && !t; c++) t = LC.place(G, 'harpoon', c, r);
      LCUI.messagesReset(); G.ab.bellOK = true; G.ab.bell = 0; G.ab.charges = 2; G.douseSaid = false; t.doused = G.t + 60;
      LCUI.onEvent({ k: 'douse', t: t });
      setTimeout(() => { if (how === 'a sale') LC.sell(G, t); else LC.castSpot(G, t.x, t.y); }, 300);
      const t0 = performance.now();
      (function look() {
        const now = performance.now(), p = document.querySelector('.pill'), dark = G.towers.some((x) => x.doused > G.t);
        if (!dark && !off) off = now;
        if (off && !(p && /to relight it/.test(p.textContent))) return done(Math.round(now - off));
        if (now - t0 > 5000) return done(off ? 9999 : -1); requestAnimationFrame(look);
      })();
    }), how);
    if (ms < 0) fail('Snuffer warning, ' + how, 'the tower was never relit, nothing to check'); else if (ms > 300) mislead('Snuffer warning, after ' + how, 'still says how to relight the tower ' + ms + ' ms later');
  }
  // a tip that is up when the wave is lost does not come back after the rewind
  await start(page, 7); await sleep(200);
  await ev(page, () => { LC.startWave(App.G); LCUI.showBubble('Your new Bell Buoy is ready to build.', 'hint'); App.G.lives = 1; });
  await page.waitForFunction(() => App.G.enemies.length, null, { timeout: 8000 });
  await ev(page, () => App.G.enemies.forEach((e) => { e.s = e.R.len - 0.01; }));
  await page.waitForFunction(() => document.querySelector('#overlay .rw'), null, { timeout: 12000 });
  await sleep(900); await click(page, '#o-rw'); await sleep(500);
  await never('after a rewind', /Your new/, 'that tip belonged to the lost wave');
  if (page.errs.length) fail('outdated messages', 'page error: ' + page.errs[0]);
  await close(page);
}

// A tip or a reply that counts shells says what the counter says, or goes: after a build, a sale, an upgrade, a move and the
// shells a wave brings in.
async function shellTips(page, when) {
  await sleep(350);
  const s = await ev(page, () => {
    const G = App.G, up = G.towers.map((t) => LC.upgradeCost(G, t)).filter((c) => c !== null), b = document.getElementById('bubble');
    return { shells: G.shells, counter: parseInt(document.getElementById('v-shells').textContent, 10), harpoon: LC.towerCost(G, 'harpoon'), net: LC.towerCost(G, 'net'), up, upMin: up.length ? Math.min(...up) : null,
      said: (b.classList.contains('show') ? [document.getElementById('bubble-t').textContent] : []).concat(Array.from(document.querySelectorAll('.pill')).map((p) => p.textContent)) };
  });
  const bad = (text, why) => fail('shell counts in tips, ' + when, '"' + text + '" while ' + why);
  if (s.counter !== s.shells) fail('shell counts in tips, ' + when, 'the counter says ' + s.counter + ', the player has ' + s.shells);
  for (const text of s.said) {
    let m;
    if ((m = /(\d+) shells left are enough for (one|\d+) more/.exec(text))) {
      const n = m[2] === 'one' ? 1 : +m[2];
      if (+m[1] !== s.shells) bad(text, 'the counter says ' + s.shells);
      if (n !== Math.floor(s.shells / s.harpoon)) bad(text, s.shells + ' shells buy ' + Math.floor(s.shells / s.harpoon));
    }
    if ((m = /need (\d+) more shells? (to upgrade it|for the (Harpoon|Net))/.exec(text))) {
      const short = m[3] ? [(m[3] === 'Net' ? s.net : s.harpoon) - s.shells] : s.up.map((c) => c - s.shells);
      if (!short.includes(+m[1])) bad(text, 'the counter says ' + s.shells + ' and ' + (short.join(' or ') || 'nothing') + ' is short');
    }
    if ((m = /An upgrade costs (\d+) shells\. You'll have enough soon/.exec(text)) && (+m[1] !== s.upMin || s.shells >= +m[1])) bad(text, 'the counter says ' + s.shells + ' and an upgrade costs ' + s.upMin);
  }
  return s;
}
const shellTipsRun = async () => {
  let page = await open(null); await page.waitForFunction(() => App.ui.suggest, null, { timeout: 12000 });
  const build = async () => { const c = await freeCell(page, 'harpoon'); await ev(page, () => { App.ui.selected = null; LCUI.closeRing(); }); await sleep(450); await page.mouse.click(...(await tileXY(page, ...c))); await sleep(450); await click(page, '#ring .rb[data-type="harpoon"]'); return c; };
  const pick = async (c) => { await sleep(450); await page.mouse.click(...(await tileXY(page, ...c))); await sleep(450); };
  const a = await ev(page, () => [App.ui.suggest.c, App.ui.suggest.r]);
  await page.mouse.click(...(await tileXY(page, ...a))); await sleep(500); await click(page, '#ring .rb[data-type="harpoon"]');
  await shellTips(page, 'after the first tower');
  const b = await build(); const two = await shellTips(page, 'after a second tower');
  if (!two.said.some((t) => /shells left/.test(t))) fail('shell counts in tips', 'Night 1 shows no "shells left" tip to check');
  await pick(b); await click(page, '#b-sell'); await shellTips(page, 'after selling one');
  await pick(a); await click(page, '#b-up'); await shellTips(page, 'after an upgrade');
  await ev(page, () => { App.ui.selected = null; }); await build(); await shellTips(page, 'after building again');
  await close(page);
  // the replies to a tap that cannot be paid for, while shells come in and go out
  page = await open(campaign(6));
  await start(page, 5); await ev(page, () => { const G = App.G; G.shells = 999; let k = 0; for (let r = 2; r < LC.ROWS && k < 3; r++) for (let c = 6; c < LC.COLS - 4 && k < 3; c += 2) if (LC.place(G, 'harpoon', c, r)) k++; G.shells = 5; });
  const sel = (i) => ev(page, (i) => { App.ui.selected = App.G.towers[i]; }, i);
  await sel(0); await sleep(400); await click(page, '#b-up'); const need = await shellTips(page, 'tapping a greyed Upgrade');
  if (!need.said.some((t) => /need \d+ more/.test(t))) fail('shell counts in tips', 'a greyed Upgrade says nothing to check');
  await sel(1); await sleep(100); await click(page, '#b-sell'); await shellTips(page, 'a sale while that reply is up');
  await sel(0); await ev(page, () => { App.G.shells = 5; }); await sleep(1500); await click(page, '#b-up');
  await ev(page, () => { App.G.shells += 7; }); await shellTips(page, 'shells coming in while that reply is up');
  await sleep(1500); await ev(page, () => { App.ui.selected = null; App.G.shells = 5; }); await sleep(450);
  const c = await freeCell(page, 'harpoon'); await page.mouse.click(...(await tileXY(page, ...c))); await sleep(450); await click(page, '#ring .rb[data-type="harpoon"]');
  await ev(page, () => { App.G.shells += 9; }); await shellTips(page, 'shells coming in after "You need ... for the Harpoon"');
  // a move, then what a wave brings in
  await ev(page, () => { const G = App.G; LCUI.closeRing(); G.haul = 1; G.tideTurns = 1; App.ui.selected = G.towers[0]; }); await sleep(400);
  await click(page, '#b-haul'); await sleep(450); await page.mouse.click(...(await tileXY(page, ...(await freeCell(page, 'harpoon'))))); await shellTips(page, 'after a move');
  await sleep(1500); await sel(0); await ev(page, () => { App.G.shells = 5; LC.startWave(App.G); }); await sleep(400); await sel(0); await sleep(300); await click(page, '#b-up');
  await ev(page, () => { const G = App.G, was = G.shells; for (let i = 0; i < 3000 && G.shells === was; i++) { G.lives = 20; LC.step(G, 1 / 60); } if (G.shells === was) G.shells += 8; });
  await shellTips(page, 'a wave\'s income');
  await close(page);
};

// a story night, Storm Tide or Endless is still there after the page reloads, and reloading never buys anything
T.kept = async () => {
  const KEY = 'lantern-coast-night-v1';
  const state = (p) => ev(p, () => { const G = App.G; return { night: G.night, storm: G.storm, endless: G.endless, phase: G.phase, wave: G.wave, shells: G.shells, lives: G.lives, tide: G.tide, turns: G.tideTurns, moves: G.haul,
    towers: G.towers.map((t) => [t.type, t.c, t.r, t.level, t.branch || 0, LC.sellValue(t)].join(':')).sort(), rewound: G.rewound, cards: G.offer ? G.offer.cards.map((c) => c.id).join() : '', offers: G.offers, held: (G.held || []).map((h) => h.id).join(),
    declined: Object.keys(G.fDeclined || {}).join(), seen: Object.keys(G.fSeen).join(), free: G.freeTower, whet: G.whet, boost: JSON.stringify(G.boost), shifts: JSON.stringify(G.shifts), stars: JSON.stringify(G.st), leaks: JSON.stringify(G.leakBy), loadout: G.towerSet.join(), attempt: G.attempt, bursts: G.ab.charges + '/' + G.ab.max, belled: G.ab.bell > 0, lens: G.lens }; });
  const kept = (p) => ev(p, (k) => localStorage.getItem(k), KEY);
  const reload = async (p) => { await sleep(250); await p.reload(); await ready(p); };
  const same = async (p, where, before, skip = []) => {
    const after = await state(p);
    for (const k in before) if (!skip.includes(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k])) fail(where, 'after a reload "' + k + '" is ' + JSON.stringify(after[k]) + ', it was ' + JSON.stringify(before[k]));
    if (await ev(p, () => !!document.querySelector('#overlay .ns'))) fail(where, 'after a reload the game opens the map, not the night');
    if (await ev(p, () => App.G.countdownOn)) fail(where, 'after a reload the next wave counts down by itself');
  };
  const gone = async (p, where) => { await reload(p); if (await kept(p)) fail(where, 'a reload still holds that night'); if (!(await ev(p, () => !!document.querySelector('#overlay .ns')))) fail(where, 'after a reload the game does not open the map'); };
  const built = (p) => ev(p, () => { const G = App.G; G.shells += 600; let k = 0; const kinds = ['harpoon', 'net', 'mortar', 'harpoon'];
    for (let r = 2; r < LC.ROWS && k < 4; r++) for (let c = 4; c < LC.COLS && k < 4; c++) if (LC.place(G, kinds[k], c, r)) k++;
    LC.upgrade(G, G.towers[0], 0); LC.upgrade(G, G.towers[0], 1); LC.sell(G, G.towers[3]); });
  const clearWave = async (p) => { await ev(p, () => { App.ui.paused = false; App.ui.selected = null; LC.startWave(App.G); App.G.queue = []; App.G.enemies.length = 0; }); await p.waitForFunction(() => App.G.phase === 'prep', null, { timeout: 8000 }); await sleep(200); };

  let p = await open(campaign(11));
  await start(p, 7); await built(p); await sleep(300);
  let a = await state(p); await reload(p); await same(p, 'reload in the first build phase', a);
  if (!/Welcome back\. Wave 1 is waiting/.test(await ev(p, () => document.getElementById('tops').textContent))) fail('reload in the first build phase', 'no "Welcome back" line');

  // mid-wave: back to the start of that wave, with what was lost and spent in it undone and nothing gained
  await ev(p, () => LC.startWave(App.G)); a = await state(p);
  await ev(p, () => { LC.castSpot(App.G, 8, 4); App.G.lives -= 3; App.G.shells += 40; }); await sleep(600);
  await reload(p); const b = await state(p);
  if (b.wave !== 0 || b.phase !== 'prep') fail('reload in mid-wave', 'comes back at wave ' + b.wave + ', ' + b.phase);
  for (const k of ['shells', 'lives', 'towers', 'bursts', 'stars']) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) fail('reload in mid-wave', '"' + k + '" is ' + JSON.stringify(b[k]) + ', at the start of the wave it was ' + JSON.stringify(a[k]));

  // the gifts that washed up: the same three, and a turned-down one stays turned down
  await clearWave(p); await clearWave(p); a = await state(p);
  if (!a.cards) note('reload with a gift card open', 'no cards washed up');
  await reload(p); await same(p, 'reload with a gift card open', a);
  await p.waitForFunction(() => document.querySelector('#overlay .br'), null, { timeout: 8000 }).catch(() => fail('reload with a gift card open', 'the cards never come up again'));
  await sleep(500); await click(p, '#overlay button[data-i="0"]'); await sleep(500); a = await state(p);
  await reload(p); await same(p, 'reload after picking a gift', a);

  // a used move stays used
  await ev(p, () => { const G = App.G, t = G.towers[0]; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.haul(G, t, c, r)) return; }); await sleep(300);
  a = await state(p); await reload(p); await same(p, 'reload after moving a tower', a);

  // the fog gets through: the offer to rewind waits, and the rewind stays used
  const lose = async () => { await ev(p, () => { LC.startWave(App.G); App.G.lives = 1; App.ui.speed = 4; }); await p.waitForFunction(() => App.G.enemies.length, null, { timeout: 8000 }); await ev(p, () => App.G.enemies.forEach((e) => { e.s = e.R.len - 0.01; })); await p.waitForFunction(() => App.G.phase === 'defeat', null, { timeout: 8000 }); };
  await ev(p, () => { App.G.offer = null; }); await lose(); await reload(p);
  await p.waitForFunction(() => document.querySelector('#overlay .rw'), null, { timeout: 8000 }).catch(() => fail('reload on the rewind card', 'the card does not come back (' + 'the loss was undone or thrown away)'));
  await sleep(700); await click(p, '#o-rw'); await sleep(600); a = await state(p);
  if (!a.rewound) fail('after a rewind', 'the night is not marked as rewound');
  await reload(p); await same(p, 'reload after a rewind', a);
  await lose(); await p.waitForFunction(() => document.querySelector('#overlay .res'), null, { timeout: 12000 });
  const paid = (await data(p)).pearls; await gone(p, 'reload after losing');
  if ((await data(p)).pearls !== paid) fail('reload after losing', 'pearls changed again');

  // winning: cleared, paid once; and closed before the card appears, still paid, once
  await start(p, 5); await built(p); await win(p); let before = (await data(p)).pearls; await gone(p, 'reload after winning');
  if ((await data(p)).pearls !== before) fail('reload after winning', 'the win was paid again: ' + before + ' pearls, then ' + (await data(p)).pearls);
  await start(p, 6); await built(p); before = (await data(p)).pearls;
  await ev(p, () => { const G = App.G; G.wave = G.total - 1; LC.startWave(G); G.queue = []; G.enemies.length = 0; }); await p.waitForFunction(() => App.G.phase === 'victory'); await sleep(100);
  await p.reload(); await ready(p); await p.waitForFunction(() => document.querySelector('#overlay .res'), null, { timeout: 12000 }).catch(() => fail('closed as the last fog popped', 'no victory card after the reload'));
  const got = (await data(p)).pearls; if (got <= before || !(await data(p)).campaign.won[6]) fail('closed as the last fog popped', 'the win is lost after a reload');
  await gone(p, 'second reload after that win'); if ((await data(p)).pearls !== got) fail('second reload after that win', 'paid twice');

  // left or restarted: gone
  await start(p, 7); await built(p); await sleep(300); await click(p, '#b-pause'); await sleep(500); await click(p, '#o-rst'); await sleep(600); await click(p, '#o-rst'); await sleep(900);
  await gone(p, 'reload after Restart');
  await start(p, 7); await built(p); await sleep(300); await start(p, 8); await reload(p);
  if ((await state(p)).night === 7 && (await state(p)).towers.length) fail('another night started over a kept one', 'a reload brings the old one back');

  // Storm Tide and Endless
  for (const [mode, n] of [['storm', 7], ['endless', 0]]) {
    await start(p, n, mode); await built(p); await clearWave(p); await clearWave(p); await clearWave(p); await ev(p, () => { App.G.offer = null; }); await sleep(300);
    a = await state(p); await reload(p); await same(p, 'reload in ' + mode, a, ['cards']);
  }

  // Uncharted Coast keeps its own run, untouched
  await start(p, 0, 'uncharted'); await built(p); await sleep(400);
  const run = JSON.stringify((await data(p)).uncharted.run);
  if (await kept(p)) fail('Uncharted Coast started', 'the story night before it is still held');
  await reload(p); await ev(p, () => LCUI.closeOverlay());
  await start(p, 7); await built(p); await sleep(300); await reload(p);
  if (JSON.stringify((await data(p)).uncharted.run) !== run) fail('Uncharted Coast with a story night', 'its own kept run changed or is gone');

  // the save and the save code are as they were; importing a code drops the night
  const code = await ev(p, () => LCS.exportCode());
  if (Buffer.from(code.split('.')[1], 'base64').toString().includes('towerSet')) fail('save code', 'holds the night in progress');
  await ev(p, (c) => LCS.importCode(c), code); if (await kept(p)) fail('save code loaded', 'the night in progress from before is still held');
  if (p.errs.length) fail('kept night', 'page error: ' + p.errs[0]);
  await close(p);

  // broken, foreign or old kept data: the map, quietly
  p = await open(campaign(11));
  await start(p, 7); await built(p); await sleep(300);
  const good = JSON.parse(await kept(p));
  const bad = { garbage: 'not json{', empty: '{}', newer: JSON.stringify(Object.assign({}, good, { v: 9 })), 'off the board': JSON.stringify(Object.assign({}, good, { towers: [Object.assign({}, good.towers[0], { c: 99 })] })),
    'no such night': JSON.stringify(Object.assign({}, good, { night: 99 })), 'broken numbers': JSON.stringify(Object.assign({}, good, { g: Object.assign({}, good.g, { shells: null }) })), 'no abilities': JSON.stringify(Object.assign({}, good, { g: Object.assign({}, good.g, { ab: 5 }) })) };
  await start(p, 1); // leave it, so nothing writes over what is planted
  for (const [name, raw] of Object.entries(bad)) {
    await ev(p, ([k, v]) => localStorage.setItem(k, v), [KEY, raw]); p.errs.length = 0;
    await p.reload(); await ready(p);
    if (p.errs.length) fail('kept data: ' + name, 'page error: ' + p.errs[0]);
    if (await kept(p)) fail('kept data: ' + name, 'is not cleared away');
    if (!(await ev(p, () => !!document.querySelector('#overlay .ns')))) fail('kept data: ' + name, 'the map does not open');
  }
  await close(p);

  // Night 1's tutorial survives, and an old save with nothing kept opens as before
  p = await open(null); await p.waitForFunction(() => App.ui.suggest, null, { timeout: 12000 });
  await ev(p, () => LC.place(App.G, 'harpoon', App.ui.suggest.c, App.ui.suggest.r)); await sleep(400); await reload(p);
  if (!(await ev(p, () => App.G.tutorial && App.G.night === 1 && App.G.towers.length === 1))) fail('reload on the first night', 'the tutorial night is not back');
  await p.waitForFunction(() => /Tap Start/.test(document.getElementById('bubble-t').textContent) && document.getElementById('bubble').classList.contains('show'), null, { timeout: 8000 }).catch(() => fail('reload on the first night', 'the tip to tap Start does not come back'));
  await close(p);
  p = await open({ pearls: 55, upgrades: { seawall: 1 }, tutorialDone: true, seen: {}, campaign: { won: { 1: 3 }, v: 1 } });
  if (!(await ev(p, () => !!document.querySelector('#overlay .ns'))) || (await kept(p))) fail('old save', 'does not open on the map as before');
  await close(p);
};

// Every way of starting a run, against every kind of run that is waiting: one tap asks, a double tap loses nothing,
// and a second tap made on purpose goes ahead.
T.held = async () => {
  const jobs = [];
  await heldWorker(jobs, true);
  await Promise.all([0, 1, 2, 3, 4, 5].map(() => heldWorker(jobs, false)));
};
// one page working through the list of cases (the first call only writes the list)
async function heldWorker(jobs, listOnly) {
  const COAST = 123456789;
  const page = await open(campaign(27, { uncharted: { best: 3, runs: 1, last: 'ABCDEF', met: {}, fam: {}, charted: {} } }), { viewport: { width: 852, height: 393 }, reducedMotion: 'reduce' });
  const held = async (kind) => {
    await page.evaluate(() => { localStorage.removeItem('lantern-coast-night-v1'); const b = document.getElementById('un-back'); if (b) b.click(); delete LCS.data.uncharted.run; LCS.data.uncharted.friend = ''; LCS.data.uncharted.last = 'ABCDEF'; App.ui.paused = false; LCUI.closeOverlay(); });
    await ev(page, ([kind, seed]) => {
      const go = (m, n, o) => { LCUI.startRun(m, n, Object.assign({ loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }, o || {})); };
      if (kind === 'uncharted' || kind === 'uncharted-wave' || kind === 'stored') go('uncharted', 0, { seed });
      else go(kind === 'endless' || kind === 'storm' ? kind : 'night', 5);
      LCUI.messagesReset(); LCUI.hideBubble(); const G = App.G;
      G.shells = 999; for (let r = 2, k = 0; r < LC.ROWS && k < 2; r++) for (let c = 4; c < LC.COLS && k < 2; c++) if (LC.place(G, 'harpoon', c, r)) k++;
      if (kind === 'built') return; // towers up, the first wave not started
      if (kind === 'reloaded') { LC.startWave(G); return; }
      G.wave = 3; G.wavesCleared = 3; G.phase = 'prep'; G.countdownOn = false;
      if (kind === 'uncharted-wave') LC.startWave(G);
    }, [kind, COAST]);
    await sleep(350);
    if (kind === 'reloaded') { // the page goes away during wave 1: the night comes back as that wave began, towers up, no wave yet
      await page.reload(); await ready(page);
      await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 30000 }); await sleep(600); // the loading picture would take the taps
      if (!(await ev(page, () => App.G.wave === 0 && App.G.towers.length > 0))) fail('a night reloaded during wave 1', 'did not come back as expected');
      await ev(page, () => { LCUI.messagesReset(); LCUI.hideBubble(); });
    }
    await ev(page, () => { LCS.data.uncharted.last = 'ABCDEF'; }); // so "Try the last coast again" is another coast than the waiting one
    if (kind === 'stored') { await ev(page, () => { window.__run = JSON.stringify(LCS.data.uncharted.run); LCUI.startRun('night', 5, { quiet: true }); }); await sleep(100); }
    await ev(page, () => { window.__G = App.G; });
  };
  const lost = (kind) => ev(page, (kind) => !!document.getElementById('lo-go') || (kind === 'stored' ? JSON.stringify(LCS.data.uncharted.run) !== window.__run : App.G !== window.__G), kind);
  const landed = async () => { await page.waitForFunction(() => !document.querySelector('.vl'), null, { timeout: 8000 }).catch(() => {}); }; // the fade between places eats taps
  const toMap = async () => { await click(page, '#b-pause'); await sleep(450); await click(page, '#o-nights'); await sleep(800); await landed(); };
  const toStoredMap = async () => { await ev(page, () => LCUI.showNights()); await sleep(800); await landed(); };
  const night = (n) => async () => { for (let i = 0; i < 2; i++) { await click(page, '.ns-arrow.prev:not([hidden])'); await sleep(700); } await click(page, '.nc[data-n="' + n + '"]'); await sleep(650); };
  const sail = async () => { await click(page, '#m-uncharted'); await sleep(900); await landed(); };
  // [name, the kinds of waiting run it can reach, how to get there, the button]. A coast between waves is saved as it stands,
  // so only a route that starts another coast or restarts this one can lose it; mid-wave, leaving it loses the wave.
  const NIGHTS = ['night', 'built', 'reloaded', 'storm', 'endless'], RUNS = NIGHTS.concat('uncharted', 'uncharted-wave'), SAIL = NIGHTS.concat('uncharted', 'stored');
  const routes = [
    ['lantern of another night', RUNS, night(7), '.nc[data-n="7"]'],
    ['Play on another night', RUNS, night(7), '#ns-play'],
    ['Play on another night, after a look at Uncharted and Back', ['night', 'built'], async () => { await sail(); await click(page, '#un-back'); await sleep(800); await night(7)(); }, '#ns-play'],
    ['Start over', ['night', 'built', 'reloaded', 'storm'], async () => {}, '#ns-over'],
    ['Storm on the card', RUNS, night(7), '#ns-card .stm[data-n]'],
    ['Storm button', RUNS, async () => {}, '#m-storm'],
    ['Endless button', RUNS, async () => {}, '#m-endless'],
    ['pause menu Restart', NIGHTS.concat('uncharted'), null, '#o-rst'],
    ['Sail to a new coast', SAIL, sail, '#un-new'],
    ['Try the last coast again', SAIL, sail, '#un-last'],
    ['friend\'s coast', SAIL, async () => { await ev(page, () => { LCS.data.uncharted.friend = 'HJKMNP'; }); await sail(); }, '#un-friend'],
    ['coast code', SAIL, async () => { await sail(); await click(page, '#un-type'); await page.fill('#un-in', 'HJKMNP'); }, '#un-go'],
    ['Back to your coast', ['night'], null, '#un-kept']
  ];
  // the map's own buttons turn red under the finger and say "Tap again", and go back when the line goes
  const look = (sel) => ev(page, (sel) => { const e = document.querySelector(sel), m = document.getElementById('ns-msg');
    return { armed: e.classList.contains('armed'), says: (e.matches('.mode') ? e.querySelector('b') : e).textContent, line: !!m && m.classList.contains('show') }; }, sel);
  if (listOnly) { routes.forEach((r, i) => (r[0] === 'Back to your coast' ? ['night+stored'] : r[1]).forEach((kind) => [0, 80, 150, 250].forEach((gap) => jobs.push([i, kind, gap])))); await close(page); return; }
  while (jobs.length) {
    const [ri, kind, gap] = jobs.shift(), [name, , way, btn] = routes[ri];
    const where = name + ', ' + kind + ' waiting' + (gap ? ', double tap ' + gap + ' ms' : '');
    try {
      const base = kind === 'night+stored' ? 'night' : kind;
      if (name === 'Back to your coast') {
        await held('stored'); await held2();
      } else await held(base);
      if (name === 'pause menu Restart') { await click(page, '#b-pause'); await sleep(500); }
      else { if (kind === 'stored') await toStoredMap(); else await toMap(); if (name === 'Back to your coast') await sail(); else await way(); }
      await page.waitForSelector(btn, { state: 'attached', timeout: 8000 }).catch(() => {}); // a busy machine paints slowly
      await sleep(600);
      const p = await ev(page, (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, btn);
      if (!p) { fail(where, 'the button is not there (' + btn + ')'); continue; }
      // a run that the tap doesn't end: a coast left between waves (saved), or Endless gone back into
      const coastSaved = base === 'uncharted' && name !== 'pause menu Restart' && !/coast|Sail/.test(name), back = base === 'endless' && btn === '#m-endless';
      if (coastSaved || back) {
        if (gap) continue;
        if (back && !(await ev(page, () => document.querySelector('#m-endless .eb').textContent === 'Resume'))) fail(where, 'the Endless button does not say it goes back into the run');
        await page.mouse.click(...p); await sleep(1700);
        if (back) { if (!(await ev(page, () => App.G === window.__G && !App.ui.overlayOpen && !App.ui.paused))) fail(where, 'one tap does not go back into the Endless run'); }
        else if (!(await ev(page, () => !!document.getElementById('lo-go') || App.G !== window.__G))) fail(where, 'asked about a coast that is saved as it stands');
        else if (!(await ev(page, () => !!LCS.data.uncharted.run && LCS.data.uncharted.run.seed === window.__G.un.seed))) fail(where, 'the coast left between waves is not saved');
        continue;
      }
      const onMap = /^(#ns-play|#ns-over|#ns-card|#m-)/.test(btn), was = onMap ? await look(btn) : null;
      await page.mouse.click(...p);
      if (gap) { await sleep(gap); await page.mouse.click(...p); }
      await sleep(700);
      if (await lost(base)) { fail(where, 'the run is gone without a second, deliberate tap'); continue; }
      if (!(await ev(page, () => /Tap again|Tap again/.test((document.querySelector('#overlay') || {}).innerText || '')))) fail(where, 'nothing on screen asks to tap again');
      if (gap) await sleep(100);
      if (onMap) {
        let now = await look(btn);
        if (!now.armed || !/^Tap again$/.test(now.says) || !now.line) fail(where, 'the tapped button does not wait in red with "Tap again": ' + JSON.stringify(now));
        if (!gap && kind === 'night') { // left alone, the line goes and the button is itself again, then asks afresh
          await sleep(3000); now = await look(btn);
          if (now.armed || now.line || now.says !== was.says) fail(where, 'after the line has gone the button still reads ' + JSON.stringify(now));
          await page.mouse.click(...p); await sleep(700);
          if (await lost(base)) { fail(where, 'the question was withdrawn but one tap still ends the run'); continue; }
        }
      }
      await page.mouse.click(...p); await sleep(1700);
      if (!(await lost(base))) fail(where, 'a second tap made on purpose does not go ahead');
    } catch (e) { fail(where, 'could not check: ' + e.message.split('\n')[0]); }
    await ev(page, () => { const b = document.getElementById('lo-back'); if (b) b.click(); }); await sleep(300);
  }
  async function held2() { // a coast kept in the save, and a story night waiting on the board
    await ev(page, () => { window.__run = JSON.stringify(LCS.data.uncharted.run); LCUI.startRun('night', 5, { loadout: ['harpoon'] }); App.G.wave = 3; App.G.phase = 'prep'; App.G.countdownOn = false; LCUI.messagesReset(); LCUI.hideBubble(); window.__G = App.G; });
    await sleep(300);
  }
  if (page.errs.length) fail('starting over a waiting run', 'page error: ' + page.errs[0]);
  await close(page);
}

// what a run has earned stays earned when it is left
T.records = async () => {
  const page = await open(campaign(27, { stormWins: 2, stormStars: 3 }), { reducedMotion: 'reduce' });
  const medal = async (n) => { await ev(page, () => LCUI.showNights()); await sleep(700); for (let i = 0; i < 2; i++) { await click(page, '.ns-arrow.prev:not([hidden])'); await sleep(700); } await click(page, '.nc[data-n="' + n + '"]:not(.sel)'); await sleep(500); return ev(page, () => !!document.querySelector('#ns-card .stm.on')); };
  if (!(await medal(12))) fail('old save with Storm wins', 'the Long Night has lost its Storm medal');
  if (await medal(7)) fail('old save with Storm wins', 'Night 7 shows a Storm medal it never won');
  await start(page, 7, 'storm'); await win(page);
  if (!(await medal(7))) fail('Storm won on Night 7', 'no medal on Night 7');
  if ((await data(page)).stormBest['12'] !== 3) fail('Storm won on Night 7', 'the Long Night\'s best stars changed');
  await ev(page, () => { LCUI.startRun('endless'); LCUI.messagesReset(); const G = App.G; G.shells = 999; LC.startWave(G); G.queue.length = 0; G.enemies.length = 0; G.lives = 99; });
  await page.waitForFunction(() => App.G.wavesCleared >= 1, null, { timeout: 8000 }); await sleep(300);
  if (!((await data(page)).endlessBest >= 1)) fail('Endless, a wave cleared', 'the best is not saved until the run ends');
  // the Burst button before a wave arms nothing, and a tap on the sea spends nothing
  await start(page, 9);
  await click(page, '#beamwrap'); await sleep(200);
  if (await ev(page, () => App.ui.burstArmed)) fail('Burst before the wave', 'it arms with no fog on the board');
  if (!(await ev(page, () => /no fog to hit/.test(document.getElementById('tops').textContent)))) fail('Burst before the wave', 'nothing says why');
  await page.mouse.click(426, 90); await sleep(300);
  if (await ev(page, () => App.G.ab.charges !== App.G.ab.max)) fail('Burst before the wave', 'a charge is spent');
  for (const how of ['at the "You held the coast" card', 'after keeping going']) {
    const before = await data(page);
    await ev(page, () => { LCUI.startRun('uncharted', 0, { seed: 4242, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); LCUI.messagesReset(); LCUI.hideBubble(); });
    await sleep(300);
    await ev(page, (keep) => { const G = App.G; G.wave = G.wavesCleared = LC.UN.WAVES; G.phase = 'victory'; if (keep) { LC.UN.keepGoing(G); } LCUI.startRun('uncharted', 0, { seed: 4243, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); }, how === 'after keeping going');
    const after = await data(page);
    if (!(after.pearls > before.pearls)) fail('new coast ' + how, 'the pearls for the held coast are not paid');
    if (after.runs !== (before.runs || 0) + 1) fail('new coast ' + how, 'the held coast is not counted as a run');
  }
  await close(page);
};

// Two tabs on one save, and a browser that can't save at all.
T.saves = async () => {
  await twoTabs(); await cannotSave();
};
async function twoTabs() {
  const both = async (save) => {
    const a = await open(save, { reducedMotion: 'reduce' }), b = await a.context().newPage();
    b.errs = []; b.on('pageerror', (e) => b.errs.push(e.message)); b.setDefaultTimeout(5000);
    await b.goto(URL_); await ready(b);
    return [a, b];
  };
  const done = async (where, a, b) => { for (const p of [a, b]) if (p.errs.length) fail(where, 'page error: ' + p.errs[0]); await close(a); };
  // a save made by this tab about something else entirely
  const toggle = (page) => ev(page, async () => { LCUI.showNights(); document.getElementById('ns-set').click(); await new Promise((r) => setTimeout(r, 300)); document.getElementById('o-snd').click(); });
  const village = async (page) => { await ev(page, () => LCUI.showVillage(() => {})); await sleep(900); };
  const buy = async (page, id) => { await click(page, '.vs[data-spot="' + id + '"]'); await sleep(500); await click(page, '[data-b="' + id + '"]'); await sleep(500); };
  const night = async (page, n) => { await start(page, n); await place(page, 3); await win(page); };
  const cost = async (page, id) => ev(page, (id) => LC.UPGRADES[id].cost, id);
  {
    const where = 'two tabs, a night won in one and a setting changed in the other';
    const [a, b] = await both(campaign(4, { pearls: 10 }));
    await night(a, 5); const won = await data(a);
    await toggle(b); await sleep(300); const now = await data(b);
    if (!now.campaign.won[5]) fail(where, 'the night won in the first tab is gone');
    if (now.pearls !== won.pearls) fail(where, 'the pearls won are gone: ' + won.pearls + ' became ' + now.pearls);
    if (!now.muted) fail(where, 'the setting changed in the second tab was not kept');
    await toggle(a); await sleep(300); // the first tab has taken in Sound off, so its switch turns it on again
    if ((await data(a)).muted) fail(where, 'the first tab still plays Sound as it was before the second turned it off');
    await done(where, a, b);
  }
  {
    const where = 'two tabs, a building rebuilt in one and a night won in the other';
    const [a, b] = await both(campaign(4, { pearls: 900 })), c = await cost(a, 'netloft');
    await village(a); await buy(a, 'netloft');
    await night(b, 5); const now = await data(b), shown = await resText(b);
    const gift = await ev(b, () => { const rw = LC.NIGHTS[5].reward; return rw.kind === 'pearls' || rw.kind === 'village' ? rw.n : 0; });
    if (!now.upgrades.netloft) fail(where, 'the building is gone after the other tab won a night');
    if (now.pearls !== 900 - c + shown.shown + gift) fail(where, 'pearls do not add up: 900, ' + c + ' spent, ' + (shown.shown + gift) + ' won, now ' + now.pearls);
    await done(where, a, b);
  }
  {
    const where = 'two tabs, the same building bought in both';
    const [a, b] = await both(campaign(4, { pearls: 900 })), c = await cost(a, 'netloft');
    await village(a); await village(b); await buy(a, 'netloft'); await buy(b, 'netloft');
    const now = await data(b);
    if (now.pearls !== 900 - c) fail(where, 'paid more than once: 900 pearls, cost ' + c + ', left ' + now.pearls);
    await done(where, a, b);
  }
  // the news of the other tab's save has not arrived yet: this page writes the save behind the game's back (no event here)
  const behind = (page, change) => ev(page, (src) => { const d = JSON.parse(localStorage.getItem('lantern-coast-v1')); (0, eval)('(' + src + ')')(d); localStorage.setItem('lantern-coast-v1', JSON.stringify(d)); }, change.toString());
  {
    const where = 'a night won just after another tab saved';
    const page = await open(campaign(4, { pearls: 10 }));
    await start(page, 5); await place(page, 3);
    await behind(page, (d) => { d.pearls += 500; d.upgrades.netloft = 1; d.campaign.log.towers.other = true; });
    await win(page); const r = await resText(page), now = await data(page);
    if (!now.upgrades.netloft || !now.campaign.log.towers.other) fail(where, 'what the other tab saved is gone');
    if (now.pearls !== 510 + r.shown) fail(where, 'pearls do not add up: 10, 500 from the other tab, ' + r.shown + ' won, now ' + now.pearls);
    if (!now.campaign.won[5]) fail(where, 'the win is gone');
    await close(page);
  }
  {
    const where = 'spending pearls another tab has just spent';
    const page = await open(campaign(4, { pearls: 900 })), c = await cost(page, 'netloft');
    await village(page); await click(page, '.vs[data-spot="netloft"]'); await sleep(500);
    await behind(page, (d) => { d.pearls = 5; });
    await click(page, '[data-b="netloft"]'); await sleep(500); const now = await data(page);
    if (now.upgrades.netloft || now.pearls !== 5) fail(where, 'bought with pearls that were gone: 5 left, cost ' + c + ', now ' + now.pearls);
    await close(page);
  }
  for (const how of ['shown again from the back button', 'brought back to the front']) {
    const where = 'an old tab ' + how;
    const page = await open(campaign(4, { pearls: 10 }));
    await ev(page, () => LCUI.showNights()); await sleep(600);
    await behind(page, (d) => { d.pearls = 777; d.campaign.won[5] = 2; });
    if (how.startsWith('shown')) await ev(page, () => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    else await ev(page, () => { window.__hide(true); window.__hide(false); });
    await sleep(900);
    const seen = await ev(page, () => [LCS.data.pearls, document.querySelector('#overlay .ns-chips') && document.querySelector('#overlay .ns-chips').textContent, !document.querySelector('.nc[data-n="6"].lock')]);
    if (seen[0] !== 777) fail(where, 'it does not take in the newer save');
    if (!/777/.test(seen[1] || '') || !seen[2]) fail(where, 'the map still shows the old progress (' + seen[1] + ')');
    await close(page);
  }
  {
    const where = 'a night in progress while another tab plays';
    const [a, b] = await both(campaign(5, { pearls: 10 }));
    await start(b, 4); await place(b, 3);
    await ev(b, () => { window.__G = App.G; window.__n = App.G.towers.length; });
    await night(a, 6);
    await ev(b, () => { window.__hide(true); window.__hide(false); }); await sleep(500);
    if (!(await ev(b, () => App.G === window.__G && App.G.towers.length === window.__n && App.G.phase === 'prep' && !document.querySelector('#overlay .ns')))) fail(where, 'the run on screen was interrupted or replaced');
    await win(b); const now = await data(b);
    if (!now.campaign.won[6]) fail(where, 'winning it wipes out the night won in the other tab');
    await done(where, a, b);
  }
  {
    const where = 'an Uncharted run in one tab while another tab saves';
    const [a, b] = await both(campaign(8, { pearls: 900 }));
    await ev(a, () => { LCUI.startRun('uncharted', 0, { seed: 4242, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); LCUI.messagesReset(); LCUI.hideBubble(); });
    await place(a, 2); await sleep(500);
    await village(b); await buy(b, 'netloft'); await place(a, 3); await sleep(500);
    const now = await data(a);
    if (!now.upgrades.netloft) fail(where, 'the run\'s next save wipes out the building bought in the other tab');
    if (!now.uncharted || !now.uncharted.run) fail(where, 'the run is no longer saved');
    await toggle(b); await sleep(300);
    if (!((await data(b)).uncharted || {}).run) fail(where, 'the other tab\'s save drops the run');
    await done(where, a, b);
  }
  {
    const where = 'Settings left open while another tab turns Sound and Music off';
    const [a, b] = await both(campaign(4));
    const sheet = async (p) => { await ev(p, () => LCUI.showNights()); await sleep(500); await click(p, '#ns-set'); await sleep(500); };
    const on = (p) => ev(p, () => ['o-snd', 'o-mus'].map((i) => document.getElementById(i).getAttribute('aria-checked')).join());
    await sheet(a); await sheet(b);
    await click(b, '#o-snd'); await click(b, '#o-mus'); await sleep(600);
    if ((await on(a)) !== 'false,false') fail(where, 'its switches still show them on (' + (await on(a)) + ')');
    await click(a, '#o-snd'); await sleep(400);
    if ((await on(a)) !== 'true,false' || (await data(a)).muted) fail(where, 'the first press of Sound does not turn it on');
    await done(where, a, b);
  }
  {
    const where = 'a save code restored in one tab';
    const [a, b] = await both(campaign(4, { pearls: 10 }));
    const code = await ev(a, () => { const keep = JSON.stringify(LCS.data); LCS.data.pearls = 4321; const c = LCS.exportCode(); Object.assign(LCS.data, JSON.parse(keep)); return c; });
    await ev(a, (c) => LCS.importCode(c), code);
    await toggle(b); await sleep(300);
    if ((await data(b)).pearls !== 4321) fail(where, 'the other tab\'s next save undoes it');
    await done(where, a, b);
  }
}
// 'blocked': every touch of the saved data throws (cookies blocked while the game sits in another page's frame); 'full': only writing does
async function cannotSave() {
  const deny = (how) => {
    if (how === 'blocked') Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
    else if (how === 'full') Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
  };
  const visit = async (how, size) => {
    const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await ctx.addInitScript(probes); await ctx.addInitScript(deny, how);
    const page = await ctx.newPage(); page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message)); page.setDefaultTimeout(5000);
    await page.goto(URL_); await ready(page);
    return page;
  };
  const told = (page) => ev(page, () => { const e = [...document.querySelectorAll('#overlay .addhome')].find((q) => /Back up your progress/.test(q.textContent)); if (!e) return null;
    const r = e.getBoundingClientRect(), m = e.closest('.modal, .reveal'), q = m.getBoundingClientRect();
    return { text: e.textContent, cut: r.left < q.left || r.right > q.right || r.top < 0 || r.bottom > innerHeight || e.scrollHeight > e.clientHeight + 1 || m.scrollHeight > m.clientHeight + 1 }; });
  const night = async (page, n) => { await start(page, n); await place(page, 3); await win(page); };
  {
    const page = await visit('works', { width: 852, height: 393 });
    await night(page, 1);
    if (await told(page)) fail('saving works', 'the player is told it does not');
    await close(page);
  }
  let code = null;
  for (const [how, size] of [['blocked', { width: 640, height: 360 }], ['full', { width: 852, height: 393 }]]) {
    const where = 'saving ' + how + ', ' + size.width + 'x' + size.height;
    const page = await visit(how, size);
    try {
      if (await ev(page, () => document.getElementById('overlay').innerText.includes('Back up your progress'))) fail(where, 'the message interrupts before anything is won');
      await night(page, 1);
      const m = await told(page);
      if (process.env.LC_SHOTS) await page.screenshot({ path: process.env.LC_SHOTS + '/unsaved-' + how + '-' + size.width + '.png' });
      if (!m) fail(where, 'the first win says nothing, and closing the game loses it all');
      else if (m.cut) fail(where, 'the message does not fit its card');
      await night(page, 2);
      if (await told(page)) fail(where, 'told a second time in one visit');
      // the way out that the message promises: a code from here, restored in a later visit that can't save either
      await ev(page, () => { LCUI.showSaveCode(() => {}); }); await sleep(400);
      code = await ev(page, () => document.getElementById('sc-out').value);
      await ev(page, () => { const t = document.getElementById('sc-out'); t.focus(); t.select(); });
      if (!(await ev(page, () => { const t = document.getElementById('sc-out'); return t.selectionEnd - t.selectionStart === t.value.length && getComputedStyle(t).userSelect !== 'none'; }))) fail(where, 'the code cannot be selected to copy');
      if (page.errs.length) fail(where, 'page error: ' + page.errs[0]);
    } finally { await close(page); }
    const next = await visit(how, size);
    try {
      await ev(next, () => { LCUI.showSaveCode(() => {}); }); await sleep(400);
      await next.fill('#sc-in', code); await click(next, '#sc-go'); await sleep(700); await click(next, '#sc-go'); await sleep(2500); await ready(next);
      if (!(await ev(next, () => !!LCS.data.campaign.won[2]))) fail(where, 'the code restored on the next visit brings nothing back');
      else if (!(await ev(next, () => !!document.querySelector('#overlay .ns')))) fail(where, 'after restoring a code the map is not shown');
      if (next.errs.length) fail(where, 'page error after restoring: ' + next.errs[0]);
    } finally { await close(next); }
  }
}

const names = Object.keys(T).filter((n) => !ONLY || ONLY.includes(n));
if (ONLY) for (const n of ONLY) if (!T[n]) { console.log('no section called ' + n); process.exit(2); }
const t0 = Date.now();
browser = await playwright.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
for (const n of names) {
  const s = Date.now();
  try { await T[n](); } catch (e) { fail(n + ' check', 'could not finish: ' + e.message.split('\n')[0]); }
  if (process.env.LC_TIMES) console.log('  (' + n + ' ' + ((Date.now() - s) / 1000).toFixed(0) + ' s)');
  for (const c of browser.contexts()) await c.close();
}
await browser.close();
console.log((fails ? fails + ' state problems' : 'state check: clean') + ' (' + names.length + ' sections, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)');
process.exit(fails ? 1 : 0);
