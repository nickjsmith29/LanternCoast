// Screenshot tour of every screen and state, for the visual review (see docs/quality-bar.md).
//   node tools/critic/tour.mjs --out /tmp/tour [--url https://...] [--w 852 --h 393] [--notch 59] [--only battle,menus] [--scale 2]
// Without --url it opens dist/lantern-coast.html (run tools/build.mjs first). Real taps and long play are in tools/playtest/browser-play.mjs.
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const { chromium } = playwright;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg('w', 852), H = +arg('h', 393), NOTCH = +arg('notch', 0), SCALE = +arg('scale', 1);
const OUT = arg('out', path.join(root, 'shots', 'tour-' + W + 'x' + H)), only = arg('only', '').split(',').filter(Boolean);
const URL_ = arg('url', 'file://' + path.join(root, 'dist/lantern-coast.html'));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
const errors = [];
let n = 0;

async function open(save) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await ctx.addInitScript(([save, notch]) => {
    if (notch) window.__lcInsets = { t: 0, r: notch, b: 21, l: notch };
    if (save && !localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(save));
  }, [save, NOTCH]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL_);
  await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 });
  await sleep(1200);
  return page;
}
const shot = async (page, name) => { n++; const f = String(n).padStart(2, '0') + '-' + name + '.png'; await page.screenshot({ path: path.join(OUT, f) }); console.log(f); };
const camp = (upTo, extra) => {
  const won = {}; for (let i = 1; i <= upTo; i++) won[i] = i % 4 === 0 ? 2 : 3;
  const seen = {}; ['wisp', 'puff', 'crawler', 'snuffer', 'fogwhale', 'drifter', 'shellback'].forEach((t) => { seen['pv-' + t] = true; }); seen.beam1 = true;
  return Object.assign({ pearls: 60, upgrades: {}, tutorialDone: true, seen, runs: upTo, campaign: { won, log: { enemies: { wisp: true, puff: true, crawler: true, snuffer: true }, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true }, extra || {});
};
const want = (g) => !only.length || only.includes(g);
// start a night and confirm the tower choice if it opens
const start = (page, mode, night) => page.evaluate(([m, k]) => { LCUI.startRun(m, k); const b = document.getElementById('lo-go'); if (b) b.click(); }, [mode, night]);
// place about `count` towers beside the lane, of the kinds this night allows, some upgraded
const build = (page, count, lvl) => page.evaluate(([count, lvl]) => {
  const G = App.G, keep = G.shells; G.shells = 99999;
  const lane = []; for (const k in LC.ROUTE[G.tide].cells) if (LC.ROUTE[G.tide].cells[k]) lane.push([k % LC.COLS, Math.floor(k / LC.COLS)]);
  const types = LC.TOWER_ORDER.filter((t) => LC.hasTower(G, t)); let made = 0;
  for (let i = 0; i < count * 6 && made < count; i++) {
    const t = types[i % types.length]; let best = null;
    for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) {
      if (!LC.canPlace(G, t, c, r).ok) continue;
      const near = lane.filter((q) => Math.abs(q[0] - c) <= 1 && Math.abs(q[1] - r) <= 1).length, crowd = G.towers.filter((q) => Math.hypot(q.x - c - .5, q.y - r - .5) < 2).length;
      const s = near - crowd * 1.5; if (!best || s > best[0]) best = [s, c, r];
    }
    if (best && LC.place(G, t, best[1], best[2])) { made++; const tw = G.grid[best[2]][best[1]]; for (let k = 0; tw && k < Math.min(lvl, made % 3); k++) LC.upgrade(G, tw, made % 2); }
  }
  G.shells = Math.max(keep, 140); return made;
}, [count, lvl]);
// run the sim forward without drawing; stops when `until` (a JS expression on G) holds
const run = (page, secs, until) => page.evaluate(([secs, until]) => {
  const f = until ? new Function('G', 'return ' + until) : null;
  for (let i = 0; i < secs * 60; i++) { if (f && f(App.G)) return true; if (App.G.offer) LC.pickFlotsam(App.G, 0); LC.step(App.G, 1 / 60); if (App.G.ev.length > 60) App.G.ev.length = 0; }
  App.G.ev.length = 0; return false;
}, [secs, until]);
const calm = (page) => page.evaluate(() => { LCUI.messagesReset(); LCUI.hideBubble(); App.G.countdown = 999; });
const tile = async (page, c, r) => { const g = await page.evaluate(() => { const q = document.getElementById('cv').getBoundingClientRect(); return { x: q.left, y: q.top, T: LCR.L.T, cy: LCR.L.cy || 0 }; }); return [g.x + (c + .5) * g.T, g.y - g.cy + (r + .5) * g.T]; };
const spot = (page, corner) => page.evaluate((corner) => { const G = App.G, g = { mid: [8, 4], tl: [0, 0], br: [15, 7], bl: [0, 7], tr: [15, 0] }[corner]; let b = null; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.TOWER_ORDER.some((t) => LC.hasTower(G, t) && LC.canPlace(Object.assign({}, G, { shells: 9999 }), t, c, r).ok)) { const d = Math.hypot(c - g[0], r - g[1]); if (!b || d < b[2]) b = [c, r, d]; } return b; }, corner);
const finish = (page, won, lost) => page.evaluate(([won, lost]) => { const G = App.G; G.enemies.length = 0; G.queue.length = 0; G.offer = null; G.wave = won ? G.total : Math.max(2, Math.floor(G.total / 2)); G.lives = won ? G.lives - lost : 0; G.lost = lost; G.phase = won ? 'victory' : 'defeat'; if (!won) G.leakBy = { puff: 12, crawler: 8 }; LCUI.showResults(); }, [won, lost]);

if (want('first')) {
  const p = await open(null);
  await shot(p, 'first-launch'); await sleep(6500); await shot(p, 'first-build-hint');
  const b = await spot(p, 'mid');
  let [x, y] = await tile(p, b[0], b[1]); await p.mouse.click(x, y); await sleep(450); await shot(p, 'first-ring');
  await p.locator('#ring .rb').first().click({ force: true }); await sleep(700); await shot(p, 'first-tower-built');
  await p.locator('#b-next').click({ force: true }); await sleep(900); await shot(p, 'first-wave-call'); await sleep(3500); await shot(p, 'first-burst-hint');
  await p.context().close();
}
if (want('battle')) {
  const p = await open(camp(27));
  for (const [night, name] of [[4, 'harbor'], [14, 'kelp'], [22, 'ice']]) for (const tide of ['low', 'high']) {
    await start(p, 'night', night); await sleep(500);
    if (tide === 'low') await shot(p, name + '-opening');
    await build(p, 9, 2);
    if (tide === 'high') { await p.evaluate(() => { App.G.lives = 20; }); for (let i = 0; i < 14; i++) { if (await p.evaluate(() => App.G.tide === 'high' && App.G.phase === 'prep')) break; await p.evaluate(() => { App.G.lives = 20; if (App.G.phase === 'prep') LC.startWave(App.G); }); await run(p, 120, 'G.phase==="prep"'); } }
    await calm(p); await p.evaluate(() => { App.G.lives = 17; App.G.shells = 140; App.G.offer = null; if (App.ui.overlayOpen) LCUI.closeOverlay(); }); await sleep(1800); await calm(p);
    await shot(p, name + '-' + tide + '-quiet');
    if (tide === 'low' || name === 'harbor') { await p.evaluate(() => LC.startWave(App.G)); await run(p, 9); await sleep(700); await calm(p); await shot(p, name + '-' + tide + '-wave'); }
  }
  await p.context().close();
}
if (want('panels')) {
  const p = await open(camp(27));
  await start(p, 'night', 9); await sleep(300); await build(p, 7, 2); await calm(p); await sleep(1200);
  for (const c of ['mid', 'tl', 'br', 'bl', 'tr']) { const s = await spot(p, c); const [x, y] = await tile(p, s[0], s[1]); await p.evaluate(() => LCUI.closeRing()); await calm(p); await p.mouse.click(x, y); await sleep(450); await shot(p, 'ring-' + c); }
  await p.evaluate(() => { LCUI.closeRing(); App.G.shells = 400; });
  for (const lv of [0, 1, 2]) { const ok = await p.evaluate((lv) => { const t = App.G.towers.find((q) => q.level === lv); App.ui.selected = t || null; return !!t; }, lv); await sleep(350); if (ok) await shot(p, 'tower-panel-lv' + (lv + 1)); }
  await p.evaluate(() => { const t = App.G.towers.find((q) => q.level === 1) || App.G.towers[0]; LCUI.showBranch(t); }); await sleep(500); await shot(p, 'branch-choice');
  await p.evaluate(() => { LCUI.closeOverlay(); App.ui.selected = null; App.G.offer = { cards: [{ id: 'driftwood', type: 'net' }, { id: 'whetstone' }, { id: 'wrecker' }] }; LCUI.showOffer(); }); await sleep(500); await shot(p, 'flotsam');
  await p.evaluate(() => { App.G.offer = null; LCUI.closeOverlay(); }); await p.locator('#beamwrap').click({ force: true }); await sleep(250); await shot(p, 'burst-armed');
  await p.evaluate(() => { App.ui.burstArmed = false; LCUI.showLoadout(LC.NIGHTS[10].towers.slice(), LC.NIGHTS[10].newTower, LC.NIGHTS[10].tides, () => {}, 10); }); await sleep(500); await shot(p, 'loadout');
  await start(p, 'night', 12); await build(p, 12, 2); await calm(p);
  await p.evaluate(() => { const G = App.G; G.wave = G.total - 1; G.phase = 'prep'; LC.startWave(G); }); await run(p, 60, 'G.enemies.some(function(e){return e.d.boss&&e.x>1&&e.x<15&&!e.dead})'); await p.evaluate(() => { App.G.lives = 20; }); await run(p, 4); await sleep(600); await calm(p); await shot(p, 'boss');
  for (const m of ['storm', 'daily', 'weekly', 'endless']) { await start(p, m, 12); await sleep(900); await shot(p, 'mode-' + m); }
  // the third-star goal through a night: sentence, folded star, its toast, and lost
  await start(p, 'night', 5); await calm(p); await sleep(3600); await calm(p); await shot(p, 'star-sentence');
  await build(p, 4, 1); await p.evaluate(() => LC.startWave(App.G)); await run(p, 4); await sleep(500); await calm(p); await shot(p, 'star-folded');
  await p.locator('#pvstar').click(); await sleep(350); await shot(p, 'star-tapped');
  await p.evaluate(() => { LCUI.messagesReset(); App.G.lives -= 1; }); await sleep(200); await shot(p, 'star-lost');
  await p.locator('#pvstar').click(); await sleep(350); await shot(p, 'star-lost-tapped');
  // the fullest ring there is (six towers on sand; Endless has no loadout limit), in the middle and in the corners, rich and poor
  await start(p, 'endless'); await calm(p);
  const sand = (g) => p.evaluate((g) => { let b = null; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) { const k = LC.TOWER_ORDER.filter((t) => LC.cellAllows(App.G, t, c, r)).length, d = Math.hypot(c - g[0], r - g[1]); if (k && (!b || k > b[3] || (k === b[3] && d < b[2]))) b = [c, r, d, k]; } return b; }, g);
  for (const [nm, g] of [['mid', [8, 3]], ['left', [0, 2]], ['right', [15, 4]], ['low', [7, 7]]]) { const s = await sand(g); await p.evaluate(([c, r]) => { LCUI.messagesReset(); App.G.shells = 400; LCUI.openRing(c, r); }, s); await sleep(450); await shot(p, 'ring-six-' + nm); }
  await p.evaluate(() => { App.G.shells = 65; }); await sleep(250); await shot(p, 'ring-six-poor');
  await p.locator('#ring .rb.no').first().dispatchEvent('click'); await sleep(300); await shot(p, 'ring-too-dear');
  await p.evaluate(() => { LCUI.closeRing(); LCUI.startRun('daily'); const b = document.getElementById('lo-go'); if (b) b.click(); }); await sleep(500); await p.locator('#b-pause').click({ force: true }); await sleep(450); await shot(p, 'pause-daily');
  await p.context().close();
}
if (want('results')) {
  const p = await open(camp(0, { tutorialDone: true, runs: 1 }));
  for (const [night, lost] of [[1, 0], [3, 4], [5, 0], [6, 7]]) {
    await p.evaluate((k) => { const w = {}; for (let i = 1; i < k; i++) w[i] = 3; LCS.data.campaign.won = w; }, night);
    await start(p, 'night', night); await build(p, 4, 1); await finish(p, true, lost); await sleep(900); await shot(p, 'win-night-' + night);
    await p.evaluate(() => document.getElementById('o-next').click()); await sleep(1500); await shot(p, 'unlock-night-' + night);
  }
  await p.evaluate(() => { const w = {}; for (let i = 1; i < 10; i++) w[i] = 3; LCS.data.campaign.won = w; });
  for (const night of [10, 11, 12]) { await p.evaluate((k) => { LCS.data.campaign.won[k - 1] = 3; }, night); await start(p, 'night', night); await finish(p, true, 2); await sleep(700); if (night === 12) await shot(p, 'win-night-12'); await p.evaluate(() => document.getElementById('o-next').click()); await sleep(1500); await shot(p, 'unlock-night-' + night); }
  await start(p, 'night', 12); await finish(p, true, 0); await sleep(900); await shot(p, 'win-replay');
  await p.evaluate(() => { for (let i = 13; i < 28; i++) LCS.data.campaign.won[i] = 3; }); await start(p, 'night', 28); await finish(p, true, 0); await sleep(900); await shot(p, 'win-last-night');
  await start(p, 'night', 28); await p.evaluate(() => { delete LCS.data.campaign.won[28]; }); await finish(p, false, 20); await sleep(900); await shot(p, 'loss');
  await start(p, 'night', 5); await p.evaluate(() => { const G = App.G; LC.startWave(G); G.lives = 0; G.phase = 'defeat'; }); await finish(p, false, 20); await sleep(700); await shot(p, 'loss-replay');
  await start(p, 'daily'); await finish(p, true, 3); await sleep(900); await shot(p, 'daily-win');
  await start(p, 'endless'); await finish(p, false, 20); await sleep(900); await shot(p, 'endless-over');
  await start(p, 'endless'); await p.evaluate(() => { App.G.wavesCleared = 1; }); await finish(p, false, 20); await sleep(900); await shot(p, 'endless-best');
  await p.context().close();
}
if (want('menus')) {
  // night select: the three painted coasts, early, late and with everything won
  const tap = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
  const a = await open(camp(4, { pearls: 24 })); await sleep(700); await shot(a, 'nights-early');
  await tap(a, '.nc[data-n="2"]'); await sleep(300); await shot(a, 'nights-won-selected');
  await tap(a, '.nc[data-n="9"]'); await sleep(300); await shot(a, 'nights-locked-tap');
  await tap(a, '#m-endless'); await sleep(350); await shot(a, 'nights-locked-mode');
  await tap(a, '.ns-arrow.nxt'); await sleep(600); await shot(a, 'nights-kelp-fog');
  await tap(a, '.ns-arrow.nxt'); await sleep(600); await shot(a, 'nights-ice-fog');
  await a.evaluate(() => LCUI.showVillage(() => {})); await sleep(500); await shot(a, 'village-early');
  await a.evaluate(() => LCUI.showLog(() => {})); await sleep(500); await shot(a, 'log-early'); await a.context().close();
  let p = await open(camp(27, { pearls: 140, upgrades: { seawall: 1, netloft: 1, lamp: 1 }, endlessBest: 23, stormStars: 2, tree: { k_bell: 1 } })); await sleep(700); await shot(p, 'nights-late');
  const tap2 = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
  await tap2(p, '.ns-arrow.prev'); await sleep(600); await shot(p, 'nights-late-kelp');
  await tap2(p, '.ns-arrow.prev'); await sleep(600); await shot(p, 'nights-late-harbor');
  await p.context().close();
  const all = await open(camp(28, { pearls: 312, stormStars: 3, stormWon: { 25: 1, 28: 1 }, dailyBest: {}, upgrades: { chapel: 1, netloft: 1, lamp: 1, seawall: 1, shipwright: 1 } })); await sleep(900); await shot(all, 'nights-all-won');
  await tap2(all, '.ns-arrow.prev'); await tap2(all, '.ns-arrow.prev'); await sleep(600); await shot(all, 'nights-all-won-harbor'); await all.context().close();
  const q = await open(camp(17, { upgrades: { netloft: 1 } })); await sleep(700); await shot(q, 'nights-midway'); await q.context().close();
  const p2 = await open(camp(27, { pearls: 140, upgrades: { seawall: 1, netloft: 1, lamp: 1 }, endlessBest: 23, stormStars: 2, tree: { k_bell: 1 } })); p = p2; await sleep(700);
  await p.evaluate(() => LCUI.showVillage(() => {})); await p.waitForSelector('.vg[data-painted]'); await sleep(500); await shot(p, 'village');
  // the Village: a rebuilt building, the lighthouse panel, moments of a rebuild, and the whole village done
  const tapv = async (sel) => { await p.evaluate((s) => document.querySelector(s).click(), sel); await sleep(350); };
  await tapv('.vs[data-spot="netloft"]'); await shot(p, 'village-rebuilt-card');
  await tapv('.vs[data-spot="light"]'); await shot(p, 'village-lighthouse');
  await tapv('#vg-close'); await tapv('.vs[data-spot="chapel"]'); await shot(p, 'village-can-buy');
  await p.evaluate(() => document.querySelector('[data-b="chapel"]').click());
  for (const ms of [250, 750, 1200, 1500]) { await p.evaluate((ms) => LCUI.village.seek(ms), ms); await sleep(80); await shot(p, 'village-rebuild-' + String(ms).padStart(4, '0')); }
  await p.evaluate(() => LCUI.village.skip()); await tapv('.vs[data-spot="shipwright"]');
  await p.evaluate(() => document.querySelector('[data-b="shipwright"]').click()); await sleep(2900); await shot(p, 'village-all-rebuilt');
  await p.evaluate(() => LCUI.showLog(() => {})); await sleep(500); await shot(p, 'log');
  for (const [i, nm] of [[2, 'tower'], [10, 'fog']]) { await p.evaluate((i) => { const c = document.querySelectorAll('.lc'); if (c[i]) c[i].click(); }, i); await sleep(300); await shot(p, 'log-' + nm); }
  await start(p, 'night', 5); await sleep(400); await p.locator('#b-pause').click({ force: true }); await sleep(450); await shot(p, 'pause-menu');
  await p.locator('#o-set').click(); await sleep(350); await shot(p, 'settings');
  await p.evaluate(() => LCUI.showSaveCode(() => {})); await sleep(450); await shot(p, 'save-code');
  await start(p, 'night', 8); await calm(p); await p.evaluate(() => { const G = App.G; LC.startWave(G); if (LCUI.showRewind) LCUI.showRewind(); else { G.lives = 0; } }); await run(p, 90, 'G.phase==="defeat"||G.lives<=0'); await sleep(900); await shot(p, 'rewind');
  await p.setViewportSize({ width: H, height: W }); await sleep(500); await shot(p, 'turn-your-phone'); await p.context().close();
}
if (want('scene')) {
  // "Play Night 5" on the unlock card: the passing map as Pip arrives and the night's name shows
  {
    const p = await open(camp(3));
    await start(p, 'night', 4); await finish(p, true, 2); await sleep(700);
    await p.evaluate(() => document.getElementById('o-next').click()); await sleep(900);
    await p.evaluate(() => { document.getElementById('rv-go').click(); LCUI.mapScene.seek(3150); }); await sleep(300); await shot(p, 'scene-hand-over');
    await p.context().close();
  }
  // the map scene after a first win, held at moments along its way
  for (const [night, times] of [[4, [0, 200, 650, 1300, 1900, 2450, 2850, 3200]], [12, [200, 1400, 2150, 2600, 3000, 3600, 4000, 4500, 5000, 5600, 6300, 7200]], [28, [200, 1200, 2300, 2900, 3300, 4100, 4900, 5600, 6200]]]) {
    const p = await open(camp(night - 1, { pearls: 140 }));
    await start(p, 'night', night); await finish(p, true, 2); await sleep(500);
    await p.evaluate(() => { LCUI.showNights(); LCUI.mapScene.seek(0); });
    await sleep(400);
    for (const ms of times) { await p.evaluate((ms) => LCUI.mapScene.seek(ms), ms); await sleep(150); await shot(p, 'scene-' + night + '-' + String(ms).padStart(4, '0')); }
    await p.evaluate(() => LCUI.mapScene.skip()); await sleep(600); await shot(p, 'scene-' + night + '-done');
    await p.context().close();
  }
}
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
