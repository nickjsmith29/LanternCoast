// Human-like browser playtest of the real build.
// node tools/playtest/browser-play.mjs [--w 844 --h 390] [--speed 2] [--out playtest-out/browser]
//                                      [--persona newcomer|skilled] [--night 1..12] [--max-waves N]
// --night N plays campaign night N. Night 1 starts like a brand new player (tutorial). For N > 1 a save with nights 1..N-1 won is
// seeded into localStorage, the game opens on the night select and the script taps the night card, then plays the night with the towers
// unlocked by then and goes through the unlock reveal card after a first win. Default is night 12 (the full 15-wave run).
// Plays only through real mouse/touch input and DOM buttons. window.App.G is read for decisions, never written.
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const { chromium } = playwright;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv;
const argStr = (n, d) => { const i = argv.indexOf('--' + n); return i > 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const argNum = (n, d) => +argStr(n, d);
const W = argNum('w', 844), H = argNum('h', 390);
const SPEED = argNum('speed', 2) === 1 ? 1 : 2;
const PERSONA = argStr('persona', 'skilled') === 'newcomer' ? 'newcomer' : 'skilled';
const NIGHT = Math.max(1, Math.min(12, Math.round(argNum('night', 12))));
let MAX_WAVES = argNum('max-waves', 0);
const OUT = path.resolve(root, argStr('out', 'playtest-out/browser'));
const NEW = PERSONA === 'newcomer';
const SLOW = NEW ? 2.4 : 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pause = (ms) => sleep(ms * SLOW);
const T0 = Date.now();
const now = () => +((Date.now() - T0) / 1000).toFixed(2);
const GLOBAL_DEADLINE = T0 + 14 * 60 * 1000;
let rng = (() => { let a = 12345; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const log = { meta: { w: W, h: H, speed: SPEED, persona: PERSONA, night: NIGHT, maxWaves: MAX_WAVES, started: new Date().toISOString() }, timeline: [], waves: [], uiTexts: [], consoleErrors: [], pageErrors: [], ignoredConsole: 0, fps: { samples: [], avg: null }, failedInputs: [], screenshots: [], tti: {}, outcome: null };
let last = { wave: 0, phase: '-', lives: null, shells: null };
const addEv = (action, text) => { if (process.env.BP_TRACE) console.log(now(), last.wave, last.phase, action, String(text).slice(0,120)); log.timeline.push({ t_real: now(), wave: last.wave, phase: last.phase, lives: last.lives, shells: last.shells, action, text: text === undefined ? '' : String(text) }); };
const failInput = (what, reason) => { log.failedInputs.push({ t_real: now(), wave: last.wave, phase: last.phase, input: what, reason }); addEv('FAILED_INPUT', what + ' -> ' + reason); };

let browser, ctx, page;
let shotN = 0;
const shot = async (name, desc) => {
  const file = String(++shotN).padStart(2, '0') + '-' + name + '.png';
  try { await page.screenshot({ path: path.join(OUT, file) }); log.screenshots.push({ file, desc: desc || name, t_real: now(), wave: last.wave, phase: last.phase }); addEv('screenshot', file); } catch (e) { addEv('screenshot_failed', name + ': ' + e.message); }
};

// ---------- page helpers (read-only) ----------
const readState = () => page.evaluate(() => {
  const G = App.G, ui = App.ui;
  return {
    phase: G.phase, wave: G.wave, lives: G.lives, shells: G.shells, tide: G.tide, turns: LC.tideTurnsIn(G), towers: G.towers.length, cleared: G.wavesCleared,
    heat: G.beam.heat, over: G.beam.over, on: G.beam.on, auto: !!G.beam.auto, t: G.t, selected: !!ui.selected, placing: ui.placing, overlayOpen: !!ui.overlayOpen, night: G.night, total: G.total, towerSet: G.towerSet.slice(), lensOK: !!G.lensOK, speed: ui.speed,
    lens: G.lens, lensCost: G.lensOK ? LC.lensCost(G) : null, lensOpen: !!ui.lensOpen, countdown: G.countdown, cdOn: !!G.countdownOn, rewound: !!G.rewound, paused: !!ui.paused,
    bubble: document.getElementById('bubble').classList.contains('show'),
    enemies: G.enemies.filter((e) => !e.dead).map((e) => ({ x: e.x, y: e.y, s: e.s, hidden: !!e.hidden, type: e.type, hp: e.hp }))
  };
});
const readTowers = () => page.evaluate(() => App.G.towers.map((t) => ({ id: t.id, type: t.type, level: t.level, c: t.c, r: t.r, wet: LC.isWaterlogged(App.G, t), upCost: LC.upgradeCost(App.G, t), terr: LC.terrain(t.c, t.r) })));
const geom = async () => page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, T: LCR.L.T, lamp: LC.LAMP_POS }; });
const bestCells = (type, n) => page.evaluate(([type, n]) => {
  const G = App.G, def = LC.TOWER_DEFS[type], range = def.levels[0].range, out = [];
  const cov = (c, r, tides) => { let s = 0; const x = c + 0.5, y = r + 0.5; for (const tide of tides) { const R = LC.ROUTE[tide]; for (let d = 0; d < R.len; d += 0.25) { const p = LC.pointAt(R, d, {}); if ((p.x - x) ** 2 + (p.y - y) ** 2 <= range * range) s += 0.25; } } return s; };
  for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) {
    if (!LC.cellAllows(G, type, c, r)) continue;
    const ch = LC.terrain(c, r), tides = ch === 'S' ? ['low'] : ['low', 'high'];
    const upcomingHigh = G.wave >= 2 && (G.tide === 'high' || LC.tideTurnsIn(G) !== null);
    let s = cov(c, r, tides); if (ch === 'S') s *= 0.5; if (ch === 'S' && upcomingHigh) s *= 0.3;
    out.push({ c, r, s });
  }
  out.sort((a, b) => b.s - a.s); return out.slice(0, n);
}, [type, n]);
// Cells for the situational towers (same ideas as the lab bots): lamp posts in clusters, mills on quiet sand, kelp on the route where many
// towers reach, foghorns on the late route, crab pots beside the sea lane.
const specialCells = (type, n) => page.evaluate(([type, n]) => {
  const G = App.G, out = [], T = G.towers;
  const near = (c, r, t, rg) => (t.x - c - 0.5) ** 2 + (t.y - r - 0.5) ** 2 <= rg * rg;
  const late = (c, r, rg) => { let s = 0; for (const tide of ['low', 'high']) { const R = LC.ROUTE[tide]; for (let d = R.len * 0.5; d < R.len; d += 0.25) { const p = LC.pointAt(R, d, {}); if ((p.x - c - 0.5) ** 2 + (p.y - r - 0.5) ** 2 <= rg * rg) s += 0.25; } } return s; };
  const lane = (c, r, rg) => { let s = 0; const R = LC.ROUTE.high; for (let d = 0; d < R.len; d += 0.25) { const p = LC.pointAt(R, d, {}); const ch = LC.terrain(Math.floor(p.x), Math.max(0, Math.min(LC.ROWS - 1, Math.floor(p.y)))); if ((ch === 'W' || ch === 'D') && (p.x - c - 0.5) ** 2 + (p.y - r - 0.5) ** 2 <= rg * rg) s += 0.25; } return s; };
  const cov = (c, r, rg) => { let s = 0; const R = LC.ROUTE.low; for (let d = 0; d < R.len; d += 0.25) { const p = LC.pointAt(R, d, {}); if ((p.x - c - 0.5) ** 2 + (p.y - r - 0.5) ** 2 <= rg * rg) s += 0.25; } return s; };
  for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) {
    if (!LC.cellAllows(G, type, c, r)) continue;
    let s = 0;
    if (type === 'lamppost') { s = T.filter((t) => t.type !== 'lamppost' && Math.abs(t.c - c) <= 1 && Math.abs(t.r - r) <= 1).length; if (s < 2) continue; }
    else if (type === 'tidemill') s = 5 - Math.min(5, cov(c, r, 2.6)) + 0.1;
    else if (type === 'kelp') s = T.filter((t) => ['harpoon', 'net', 'mortar', 'bell', 'foghorn'].includes(t.type) && near(c, r, t, LC.towerRange(G, t))).length;
    else if (type === 'foghorn') s = late(c, r, 2.4);
    else if (type === 'crabpot') s = lane(c, r, 1.6);
    if (s > 0) out.push({ c, r, s });
  }
  out.sort((a, b) => b.s - a.s); return out.slice(0, n);
}, [type, n]);
const randomCell = () => page.evaluate(() => ({ c: Math.floor(Math.random() * LC.COLS), r: Math.floor(Math.random() * LC.ROWS) }));

let GEO = null;
const tileXY = async (c, r) => { if (!GEO) GEO = await geom(); return [GEO.x + (c + 0.5) * GEO.T, GEO.y + (r + 0.5) * GEO.T]; };
const ptXY = async (tx, ty) => { if (!GEO) GEO = await geom(); return [GEO.x + Math.max(0.3, Math.min(GEO.w / GEO.T - 0.3, tx)) * GEO.T, GEO.y + Math.max(0.3, Math.min(GEO.h / GEO.T - 0.3, ty)) * GEO.T]; };
const clickSel = async (sel, timeout = 2500) => {
  const loc = page.locator(sel).first();
  try { await loc.waitFor({ state: 'visible', timeout }); const b = await loc.boundingBox(); if (!b) return false; await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); return true; }
  catch (e) { return false; }
};
const topAt = (x, y) => page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? (e.id || e.className || e.tagName) : null; }, [x, y]);

// ---------- UI text observer (observes only) ----------
const seenTexts = new Map();
const toastShot = new Set();
let toastLog = []; // {t, text} for failure reasons
const noteText = (kind, text, wallT) => {
  text = (text || '').trim(); if (!text) return;
  const key = kind + '|' + text;
  const rec = seenTexts.get(key) || { kind, text, count: 0, first_t_real: +((wallT - T0) / 1000).toFixed(2) };
  rec.count++; seenTexts.set(key, rec);
  addEv('ui_' + kind, text);
  if (kind === 'toast') {
    toastLog.push({ t: wallT, text });
    const m = /^(Armored|Fluffy|Tide turns|High tide|Clockwork|Lens I)/.exec(text);
    if (m && !toastShot.has(m[1])) { toastShot.add(m[1]); setTimeout(() => { shot('toast-' + m[1].toLowerCase().replace(/\s+/g, '-'), 'Toast on screen: ' + text.slice(0, 70)); }, 350); }
  }
};
const drain = async () => {
  try {
    const items = await page.evaluate(() => (window.__ui || []).splice(0));
    for (const it of items) noteText(it.kind, it.text, it.t);
  } catch (e) { /* page busy */ }
};
let fpsPrev = null, fpsAcc = [];
const sampleFps = async () => {
  try {
    const [fc, pt] = await page.evaluate(() => [window.__fc || 0, performance.now()]);
    if (fpsPrev && pt - fpsPrev[1] >= 2500) {
      const fps = (fc - fpsPrev[0]) / ((pt - fpsPrev[1]) / 1000);
      log.fps.samples.push({ t_real: now(), wave: last.wave, phase: last.phase, fps: +fps.toFixed(1) });
      fpsPrev = [fc, pt];
    } else if (!fpsPrev) fpsPrev = [fc, pt];
  } catch (e) { /* ignore */ }
};
let ticking = true;
const ticker = async () => {
  while (ticking) {
    await drain(); await sampleFps();
    try { const s = await readState(); last = { wave: s.wave, phase: s.phase, lives: s.lives, shells: s.shells }; } catch (e) { /* ignore */ }
    await sleep(200);
  }
};
const recentToasts = (since) => toastLog.filter((x) => x.t >= since).map((x) => x.text).join(' | ');

// ---------- input actions ----------
async function ensureNothingSelected() {
  const s = await readState();
  if (s.selected) { await clickSel('#b-x'); await sleep(150); }
}
async function placeTower(type, c, r, opts = {}) {
  await ensureNothingSelected();
  const s0 = await readState();
  const t0 = Date.now();
  const [x, y] = await tileXY(c, r);
  await page.evaluate(() => LCUI.closeRing()); // build ring: tap the tile, then the tower's button
  await page.mouse.click(x, y); await sleep(200);
  let s = await readState();
  if (!await page.evaluate(() => !!(App.ui.ring))) { failInput('tap tile ' + c + ',' + r, 'build ring did not open; toasts: ' + (recentToasts(t0) || 'none')); return false; }
  if (opts.shotName) await shot(opts.shotName, opts.shotDesc);
  if (!await clickSel('#ring .rb[data-type="' + type + '"]')) { failInput('tap ring button ' + type, 'button not tappable'); return false; }
  await sleep(120 * SLOW);
  const top = 'ring';
  await sleep(150);
  const s1 = await readState();
  if (s1.towers > s0.towers) { addEv('placed', type + ' at ' + c + ',' + r + ' (shells ' + s0.shells + ' -> ' + s1.shells + ')'); return true; }
  await drain();
  failInput('place ' + type + ' at ' + c + ',' + r, 'no tower placed (top element ' + top + '); toasts: ' + (recentToasts(t0) || 'none'));
  await page.evaluate(() => LCUI.closeRing());
  return false;
}
async function selectTower(tw) {
  const [x, y] = await tileXY(tw.c, tw.r);
  await page.mouse.move(x, y, { steps: 3 }); await sleep(60);
  await page.mouse.click(x, y); await sleep(250);
  const s = await readState();
  if (!s.selected) { failInput('tap tower ' + tw.type + ' at ' + tw.c + ',' + tw.r, 'not selected (top element ' + await topAt(x, y) + ')'); return false; }
  return true;
}
let shotSelected = false;
async function upgradeTower(tw) {
  if (!await selectTower(tw)) return false;
  if (!shotSelected) { shotSelected = true; await shot('tower-selected-panel', 'Tower selected, upgrade/sell panel'); }
  const before = await readState();
  const ok = await clickSel('#b-up'); await sleep(250);
  const ts = await readTowers(); const now_ = ts.find((t) => t.id === tw.id);
  const done = now_ && now_.level > tw.level;
  if (done) addEv('upgraded', tw.type + ' at ' + tw.c + ',' + tw.r + ' -> Lv ' + (now_.level + 1)); else failInput('upgrade ' + tw.type, ok ? 'level unchanged (shells ' + before.shells + ')' : 'button not tappable');
  await clickSel('#b-x'); await sleep(150);
  return !!done;
}
// Buys the next Lighthouse Lens tier the way a player does: tap the beam meter, read the panel, tap Buy, close it.
let lensShot = false;
async function buyLensViaUi() {
  const s0 = await readState();
  if (!s0.lensOK || s0.lensCost === null || s0.shells < s0.lensCost) return false;
  await ensureNothingSelected();
  if (!await clickSel('#beamwrap')) { failInput('tap beam meter', 'not tappable'); return false; }
  await sleep(250);
  const st = await readState();
  if (!st.lensOpen) { failInput('tap beam meter', 'lens panel did not open'); return false; }
  if (!lensShot) { lensShot = true; await shot('lens-panel', 'Lens panel open: next tier, effect and cost'); }
  const ok = await clickSel('#b-lens'); await sleep(250);
  const s1 = await readState();
  if (s1.lens > s0.lens) addEv('bought_lens', 'Lens tier ' + s0.lens + ' -> ' + s1.lens + ' (shells ' + s0.shells + ' -> ' + s1.shells + ')');
  else failInput('buy lens', ok ? 'tier unchanged (shells ' + s0.shells + ')' : 'Buy button not tappable');
  if (s1.lens > s0.lens && s1.lens >= 2) await shot('lens-' + s1.lens + '-panel', 'Lens ' + s1.lens + ' bought (auto beam unlocked at II)');
  await clickSel('#b-lx'); await sleep(200);
  return s1.lens > s0.lens;
}
let shotWet = false;

let sandPlaced = false, autoShot = false, upgCount = 0, typeIdx = 0, firstTowerShot = false, placingShot = false;
const ORDER_SKILLED = ['harpoon', 'net', 'harpoon', 'mortar', 'harpoon', 'mortar', 'net', 'harpoon', 'mortar', 'harpoon'];
const ORDER_NEW = ['harpoon', 'harpoon', 'net', 'harpoon', 'mortar', 'net', 'harpoon', 'mortar'];
const ORDER_CAMP = ['harpoon', 'net', 'harpoon', 'tidemill', 'mortar', 'harpoon', 'lamppost', 'mortar', 'foghorn', 'net', 'kelp', 'bell', 'crabpot', 'harpoon', 'mortar', 'lamppost', 'net', 'bell'];
const SPECIAL = ['lamppost', 'foghorn', 'tidemill', 'kelp', 'crabpot', 'bell'];
const CAP_BROWSER = { lamppost: 3, foghorn: 2, tidemill: 2, kelp: 2, crabpot: 2, bell: 3 };
async function spend(maxActions) {
  let acted = 0;
  while (acted < maxActions && Date.now() < GLOBAL_DEADLINE) {
    const s = await readState();
    if (s.overlayOpen) {
      // a Flotsam offer or a capstone chooser blocks the board: answer it (a gift card first), then carry on
      const done = await page.evaluate(() => {
        const o = document.getElementById('overlay'); if (!o || !o.classList.contains('show')) return false;
        const b = o.querySelector('.brb.gift:not([disabled])') || o.querySelector('.brb:not([disabled])'); if (!b) return false; b.click(); return true;
      });
      if (!done) break;
      await sleep(400); continue;
    }
    const towers = await readTowers();
    // sand towers are waterlogged (slower) at high tide: nobody needs to sell them any more
    if (!shotWet && s.tide === 'high' && towers.some((t) => t.wet)) { shotWet = true; await sleep(300); await shot('waterlogged-towers', 'High tide: sand towers waterlogged (blue tint and ripples)'); }
    // upgrade policy
    const cap = NEW ? 12 : 14;
    const upThreshold = NEW ? 5 + Math.floor(upgCount / 1.5) : Math.min(14, 4 + Math.floor(upgCount / 2));
    if (towers.length >= upThreshold) {
      const cands = towers.filter((t) => t.upCost !== null && t.upCost <= s.shells - (NEW ? 10 : 0));
      if (cands.length) {
        cands.sort((a, b) => NEW ? (rng() - 0.5) : ((a.level - b.level) || (a.type === 'harpoon' ? -1 : 1)));
        await upgradeTower(cands[0]); upgCount++; acted++; await pause(200); continue;
      }
    }
    // skilled persona: lenses are a sink once most towers are upgraded and a reserve is left (same policy as the lab bot)
    // (same plan as the lab bot: Lens I at wave 5, II at wave 8, III at wave 11, saving for it once its wave is near)
    if (!NEW && s.lensOK && s.lensCost !== null) {
      const sc = s.total / 15;
      const tier = s.lens + 1, wv = s.wave + 1, n = towers.length;
      const want = s.total < 15 ? (tier === 1 ? n >= 4 && wv >= 3 : tier === 2 ? n >= 6 && wv >= 5 : n >= 8 && wv >= 7) : (tier === 1 ? n >= 5 && wv >= 5 : tier === 2 ? n >= 7 && wv >= 8 : n >= 9 && wv >= 11);
      const keep = [15, 20, 30][tier - 1];
      if (want) {
        if (s.shells >= s.lensCost + keep) { if (await buyLensViaUi()) { acted++; await pause(200); continue; } }
        else break; // save up
      }
    }
    if (NEW && s.lensOK && s.lens === 0 && s.lensCost !== null && s.shells - s.lensCost >= 200) { if (await buyLensViaUi()) { acted++; await pause(200); continue; } }
    // skilled: one early sand tower on purpose, so the waterlogged look at high tide is covered by a real run
    if (!NEW && !sandPlaced && s.wave <= 2 && s.tide === 'low' && s.towers >= 1) {
      const sc = await page.evaluate(() => { const G = App.G, out = []; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) { if (LC.terrain(c, r) === 'S' && LC.cellAllows(G, 'harpoon', c, r)) { let n = 0; const R = LC.ROUTE.low; for (let d = 0; d < R.len; d += 0.25) { const p = LC.pointAt(R, d, {}); if ((p.x - c - 0.5) ** 2 + (p.y - r - 0.5) ** 2 <= 2.6 * 2.6) n++; } out.push({ c, r, n }); } } out.sort((a, b) => b.n - a.n); return out[0]; });
      if (sc && s.shells >= 50) { sandPlaced = true; if (await placeTower('harpoon', sc.c, sc.r)) { acted++; await pause(200); continue; } }
    }
    // pick the next tower: a curious player tries this night's new tower first, then the usual order filtered to what is unlocked
    const have = new Set(s.towerSet), counts = {}; for (const t of towers) counts[t.type] = (counts[t.type] || 0) + 1;
    const wavesLeft = s.total - s.wave, highSoon = s.tide === 'high' || (s.turns === 1);
    const okType = (t) => have.has(t) && !(CAP_BROWSER[t] && (counts[t] || 0) >= CAP_BROWSER[t]) &&
      !(t === 'lamppost' && towers.length < 3) && !(['foghorn', 'kelp'].includes(t) && towers.length < 4) && !(t === 'tidemill' && wavesLeft < 4) && !((t === 'crabpot' || t === 'bell') && !NEW && !highSoon);
    let type = null;
    const ntw = await page.evaluate(() => App.G.nightDef && App.G.nightDef.newTower);
    if (ntw && ntw !== 'harpoon' && !counts[ntw] && towers.length >= (NEW ? 3 : 3) && have.has(ntw) && (NEW || okType(ntw))) type = ntw;
    for (let k = 0; !type && k < ORDER_CAMP.length * 2; k++) {
      const cand = (NEW ? ORDER_NEW.concat(ORDER_CAMP.filter((t) => SPECIAL.includes(t))) : ORDER_CAMP)[(typeIdx + k) % (NEW ? ORDER_NEW.length + 6 : ORDER_CAMP.length)];
      if (okType(cand)) { type = cand; if (k) typeIdx += k; break; }
    }
    if (!type) type = 'harpoon';
    const cost = await page.evaluate((t) => LC.towerCost(App.G, t), type);
    if (s.shells < cost + (NEW ? 10 : 0) || towers.length >= cap) break;
    let cell;
    if (SPECIAL.includes(type) && type !== 'bell') {
      const cells = await specialCells(type, NEW ? 6 : 2);
      cell = cells.length ? (NEW ? cells[Math.floor(rng() * cells.length)] : cells[0]) : null;
    } else if (NEW) {
      const cells = await bestCells(type, 12);
      cell = cells.length ? cells[Math.floor(rng() * cells.length)] : null;
      if (rng() < 0.1) { cell = await randomCell(); addEv('note', 'newcomer taps a random tile ' + cell.c + ',' + cell.r + ' (may be invalid)'); }
    } else { const cells = await bestCells(type, 3); cell = cells[0]; }
    if (!cell) { typeIdx++; if (++acted > maxActions) break; continue; }
    await pause(150);
    const first = !placingShot && s.towers === 0;
    const ok = await placeTower(type, cell.c, cell.r, first ? { shotName: 'placing-mode-highlighted-tiles', shotDesc: 'Placing mode: shop card selected, valid tiles highlighted, hover on a tile' } : {});
    placingShot = placingShot || first;
    if (ok) { typeIdx++; if (!firstTowerShot) { firstTowerShot = true; await sleep(300); await shot('first-tower-placed', 'First tower built'); } }
    else typeIdx += NEW ? 0 : 1;
    acted++;
    await pause(200);
  }
  return acted;
}

// ---------- tutorial bubbles ----------
const bubbleShot = new Set();
async function handleBubble() {
  const info = await page.evaluate(() => { const b = document.getElementById('bubble'); return { show: b.classList.contains('show'), text: document.getElementById('bubble-t').textContent }; });
  if (!info.show) return false;
  if (!bubbleShot.has(info.text)) { bubbleShot.add(info.text); noteText('bubble', info.text, Date.now()); await shot('tutorial-bubble-' + bubbleShot.size, 'Tutorial bubble: ' + info.text.slice(0, 60)); await pause(900 + info.text.length * 25); }
  if (/Press play/.test(info.text) || /Tap a tower, then/.test(info.text)) return true; // dismissed by doing the action
  if (/Tap your tower to upgrade/.test(info.text)) return true;
  await clickSel('#bubble'); addEv('tap', 'dismissed tutorial bubble'); await sleep(250);
  return true;
}

// ---------- waves ----------
let lastTide = 'low';
let MID_WAVES = new Set([1, 4, 7, 10, 13, 15]);
let bossShot = false;
const shotsMid = new Set();
async function fightWave(w, st0) {
  const rec = { wave: w, lives_start: st0.lives, shells_start: st0.shells, towers_start: st0.towers, tide: st0.tide, t_start: now(), overheats: 0, max_heat: 0, beam_on_s: 0, snuffers_seen: false, screens: [] };
  const tStart = Date.now();
  let beamHeld = false, wantOn = false, nextToggle = 0, prevOver = false, lastLoop = Date.now(), lastSpend = Date.now(), s = st0, aimNoise = 0;
  const releaseBeam = async () => { if (beamHeld) { try { await page.mouse.up(); } catch (e) { /* */ } beamHeld = false; } };
  try {
    while (Date.now() < tStart + 5 * 60 * 1000 && Date.now() < GLOBAL_DEADLINE) {
      s = await readState();
      if (s.phase !== 'wave') break;
      const dtL = (Date.now() - lastLoop) / 1000; lastLoop = Date.now();
      if (beamHeld) rec.beam_on_s += dtL;
      rec.max_heat = Math.max(rec.max_heat, s.heat);
      if (s.over && !prevOver) { rec.overheats++; addEv('beam_overheat', 'heat ' + s.heat.toFixed(2)); }
      prevOver = s.over;
      if (s.enemies.some((e) => e.hidden)) rec.snuffers_seen = true;
      if (!autoShot && s.auto && !beamHeld) { autoShot = true; await shot('auto-beam-active', 'Auto beam firing by itself (lens ' + s.lens + ', wave ' + w + ')'); }
      if (!bossShot && s.enemies.some((e) => e.type === 'fogwhale')) { bossShot = true; await sleep(500); await shot('boss-fogwhale-on-screen', 'Fog Whale boss on screen (wave ' + w + ')'); }
      // pick target
      const en = s.enemies;
      let target = null;
      if (en.length) {
        const sn = en.filter((e) => e.hidden);
        if (NEW) target = en.reduce((b, e) => (!b || e.s > b.s ? e : b), null); // lead only; does not know to prefer snuffers
        else target = sn.length ? sn.reduce((b, e) => (e.s > b.s ? e : b)) : en.reduce((b, e) => (e.s > b.s ? e : b));
      }
      // beam on/off policy
      const tnow = Date.now();
      if (NEW) {
        if (tnow >= nextToggle) { wantOn = !wantOn && !s.over; nextToggle = tnow + (wantOn ? 1200 + rng() * 2000 : 2500 + rng() * 3500); aimNoise = (rng() - 0.5) * 0.8; }
        if (s.heat > 0.9) wantOn = false;
      } else {
        if (s.over || s.heat > 0.82) wantOn = false; else if (s.heat < 0.3) wantOn = true;
      }
      if (!target) wantOn = false;
      if (wantOn && target) {
        let tx = target.x, ty = target.y;
        if (NEW) { const a = Math.atan2(ty - GEO.lamp.y, tx - GEO.lamp.x) + aimNoise, d = Math.hypot(tx - GEO.lamp.x, ty - GEO.lamp.y); tx = GEO.lamp.x + Math.cos(a) * d; ty = GEO.lamp.y + Math.sin(a) * d; }
        const [x, y] = await ptXY(tx, ty);
        if (!beamHeld) { await page.mouse.move(x, y); await page.mouse.down(); beamHeld = true; addEv('beam_on', 'aim at ' + (target.hidden ? 'snuffer' : target.type) + ' heat ' + s.heat.toFixed(2)); }
        else await page.mouse.move(x, y, { steps: 2 });
        // mid-wave screenshot with beam on
        if (MID_WAVES.has(w) && !shotsMid.has(w) && (en.length >= 4 || Date.now() - tStart > 14000) && s.on) {
          shotsMid.add(w); await shot('wave' + w + '-mid-beam-on', 'Mid wave ' + w + ' with the beam on (' + en.length + ' enemies)'); rec.screens.push('mid');
        }
      } else if (beamHeld) { await releaseBeam(); addEv('beam_off', 'heat ' + s.heat.toFixed(2)); }
      // skilled: spend leftovers mid-wave (beam released while doing it)
      if (!NEW && s.shells >= 70 && Date.now() - lastSpend > 5000 && s.towers < 14) {
        lastSpend = Date.now(); await releaseBeam(); wantOn = false; await spend(2);
      }
      await sleep(NEW ? 160 : 90);
    }
  } catch (e) { addEv('error', 'fightWave: ' + e.message); }
  await releaseBeam();
  const end = await readState().catch(() => st0);
  rec.lives_end = end.lives; rec.lives_lost = st0.lives - end.lives; rec.duration_s = +((Date.now() - tStart) / 1000).toFixed(1); rec.phase_end = end.phase; rec.shells_end = end.shells;
  log.waves.push(rec);
  addEv('wave_end', 'wave ' + w + ' ended phase=' + end.phase + ' lives lost ' + rec.lives_lost + ' in ' + rec.duration_s + 's');
}

async function startWave(s) {
  const w = s.wave + 1;
  await pause(300);
  if (!await clickSel('#b-next')) { failInput('tap start wave', '#b-next not tappable'); return false; }
  addEv('start_wave', 'tapped start for wave ' + w);
  let t = Date.now();
  while (Date.now() - t < 3000) { const x = await readState(); if (x.phase !== 'prep') break; await sleep(100); }
  const x = await readState();
  if (x.phase !== 'wave') { failInput('tap start wave', 'phase still ' + x.phase + ' after 3s'); if (process.env.BP_TRACE) { console.log(await page.evaluate(() => JSON.stringify({ offer: !!App.G.offer, ov: App.ui.overlayOpen, sweep: LCR.sweeping(), bub: document.getElementById('bubble').className, ring: !!App.ui.ring, sel: !!App.ui.selected, top: (function(){var r=document.getElementById('b-next').getBoundingClientRect(); var e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return e&&(e.id||e.className||e.tagName)})(), ovh: document.getElementById('overlay').innerText.slice(0,100), hold: App.G.turnHold }))); await page.screenshot({ path: '/tmp/stuck.png' }); } return false; }
  if (x.speed !== SPEED) {
    if (await clickSel('#b-fast')) { await sleep(200); const y = await readState(); addEv('tap', 'speed button -> ' + y.speed + 'x'); if (y.speed !== SPEED) failInput('tap speed', 'speed is ' + y.speed); }
  }
  await sleep(200);
  await shot('wave' + w + '-start', 'Wave ' + w + ' just started (big banner)');
  return true;
}

async function villageTour(back) {
  if (await clickSel('#o-vil', 2000)) { await sleep(400); log.uiTexts.push({ kind: 'village', text: await page.evaluate(() => document.getElementById('overlay').innerText) }); await shot('village-screen', 'Village screen'); await clickSel('#o-back'); await sleep(400); return true; }
  return false;
}

async function endSequence(s) {
  // wait for end overlay
  for (let i = 0; i < 40; i++) { const o = await page.evaluate(() => document.getElementById('overlay').classList.contains('show')); if (o) break; await sleep(250); }
  // Night 4: the Old Fog passes (about 4 s), then on a first win a short story card before the results: read it, then tap on
  if (await page.evaluate(() => !!document.querySelector('.cine-pass')).catch(() => false)) { await sleep(1800); await shot('oldfog-pass', 'The Old Fog passes far out'); for (let i = 0; i < 40 && await page.evaluate(() => !!document.querySelector('.cine-pass')).catch(() => false); i++) await sleep(250); }
  if (await page.evaluate(() => !!document.getElementById('bt-on')).catch(() => false)) { await sleep(2600); await shot('story-beat', 'Story beat before the results'); await clickSel('#bt-on'); await sleep(900); }
  const txt = await page.evaluate(() => document.getElementById('overlay').innerText).catch(() => '');
  const hasRw = await page.evaluate(() => !!document.getElementById('o-rw')).catch(() => false);
  if (hasRw && !rewound) {
    log.uiTexts.push({ kind: 'rewind-overlay', text: txt });
    await shot('defeat-rewind-offer', 'Defeat overlay offering the Second Tide rewind'); await pause(1200);
    if (await clickSel('#o-rw')) { rewound = true; addEv('rewind', 'took Second Tide'); await sleep(900); await shot('after-rewind', 'Right after the Second Tide rewind'); return 'continue'; }
    failInput('tap Second Tide', '#o-rw not tappable');
  }
  if (hasRw) { await shot('defeat-rewind-offer-2', 'Defeat overlay (rewind already used)'); await clickSel('#o-end'); await sleep(600); }
  const txt2 = await page.evaluate(() => document.getElementById('overlay').innerText).catch(() => '');
  log.uiTexts.push({ kind: 'end-overlay', text: txt2 });
  log.outcome = { phase: s.phase, wave: s.wave, lives: s.lives, text: txt2.replace(/\n+/g, ' | ') };
  await shot(s.phase === 'victory' ? 'end-victory' : 'end-defeat', 'End screen: ' + s.phase);
  if (await page.evaluate(() => !!document.querySelector('.reveal'))) {
    log.uiTexts.push({ kind: 'reveal', text: txt2 });
    await sleep(1800); await shot('reveal-card', 'Unlock reveal card after the first win');
    if (await clickSel('#rv-go', 2000)) {
      await sleep(900);
      if (await page.evaluate(() => !!document.querySelector('#overlay .ns.auto'))) { // "Play Night N": the map passes by itself
        await sleep(2200); await shot('hand-over', 'The map on the way to the next night');
        await sleep(2000); await shot('next-night', 'The next night, reached with no further tap');
      } else {
        await shot('night-select-after', 'Night select after the reveal');
        if (await clickSel('#ns-log', 2000)) { await sleep(700); await shot('keepers-log', "Keeper's Log"); await clickSel('.bk-btn', 1500); await sleep(400); }
      }
    } else failInput('tap the gold button on reveal', '#rv-go not tappable');
    return 'done';
  }
  await villageTour();
  await shot('end-screen-again', 'End screen after returning from village');
  return 'done';
}
let rewound = false;

// ---------- main ----------
async function main() {
  browser = await chromium.launch();
  ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 600, isMobile: W < 600 });
  page = await ctx.newPage();
  page.on('pageerror', (e) => { log.pageErrors.push({ t_real: now(), msg: e.message }); addEv('page_error', e.message); });
  page.on('console', (m) => { if (m.type() !== 'error') return; if (/fonts\.(googleapis|gstatic)|ERR_|Failed to load resource/.test(m.text())) { log.ignoredConsole++; return; } log.consoleErrors.push({ t_real: now(), msg: m.text() }); addEv('console_error', m.text()); });
  if (NIGHT > 1) {
    await page.addInitScript((N) => {
      try {
        const won = {}; for (let i = 1; i < N; i++) won[i] = 3;
        const en = {}; if (N > 2) { en.wisp = en.puff = en.crawler = en.snuffer = en.fogwhale = true; }
        if (!localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify({ runs: 1, tutorialDone: true, pearls: 40, seen: {}, campaign: { won, log: { enemies: en, towers: {} }, v: 1 } }));
      } catch (e) { /* */ }
    }, NIGHT);
  }
  await page.addInitScript(() => {
    window.__ui = []; window.__fc = 0;
    const raf = () => { window.__fc++; requestAnimationFrame(raf); };
    const setup = () => {
      requestAnimationFrame(raf);
      const push = (kind, text) => window.__ui.push({ kind, text, t: Date.now() });
      const tops = document.getElementById('tops'), big = document.getElementById('big'), bub = document.getElementById('bubble');
      new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('pill')) push('toast', n.textContent); }).observe(tops, { childList: true });
      new MutationObserver(() => push('banner', big.textContent)).observe(big, { childList: true, characterData: true, subtree: true });
      let was = false;
      const chk = () => { const s = bub.classList.contains('show'), t = document.getElementById('bubble-t').textContent; if (s && (!was || chk.t !== t)) push('bubble', t); was = s; chk.t = t; };
      new MutationObserver(chk).observe(bub, { attributes: true, childList: true, subtree: true, characterData: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
  });

  const url = 'file://' + path.join(root, 'dist/lantern-coast.html');
  const tNav = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  log.tti.load_ms = Date.now() - tNav;
  await page.waitForFunction(() => window.App && window.App.G && true, null, { timeout: 20000 });
  if (await page.evaluate(() => !!document.querySelector('.nc'))) {
    await sleep(500); await shot('night-select', 'Night select screen');
    // go to the coast that holds the night, tap its lantern to select it, then Play (tapping the already selected next night starts it at once)
    const coast = NIGHT >= 21 ? 2 : NIGHT >= 13 ? 1 : 0;
    for (let i = 0; i < 2; i++) {
      const at = await page.evaluate(() => +document.querySelector('.ns-coast.on').dataset.c);
      if (at === coast) break;
      await page.click(at < coast ? '.ns-arrow.nxt' : '.ns-arrow.prev').catch((e) => failInput('coast arrow', e.message));
      await sleep(400);
    }
    await page.click('.nc[data-n="' + NIGHT + '"]').catch((e) => failInput('tap night lantern', e.message));
    await sleep(300);
    if (await page.isVisible('#ns-play')) await page.click('#ns-play').catch((e) => failInput('tap Play', e.message));
    await sleep(800);
    await clickSel('#lo-go', 1500).catch(() => {}); // the six-tower pick from Night 8 (the default pick is fine)
    await sleep(400);
    await page.waitForFunction((n) => window.App && window.App.G && (!window.App.G.nightDef || true), NIGHT, { timeout: 5000 }).catch(() => {});
  }
  const tot = await page.evaluate(() => window.App.G.total).catch(() => 15);
  if (!MAX_WAVES) MAX_WAVES = tot;
  log.meta.maxWaves = MAX_WAVES;
  MID_WAVES = new Set([1, Math.ceil(tot / 2), tot]);
  log.tti.interactive_ms = Date.now() - tNav;
  addEv('loaded', 'interactive after ' + log.tti.interactive_ms + ' ms (load event ' + log.tti.load_ms + ' ms)');
  ticker();
  await sleep(700);
  GEO = await geom();
  addEv('layout', JSON.stringify({ canvas: [GEO.w, GEO.h], tile: GEO.T }));
  await shot('start-screen', 'Initial screen after load');
  await pause(1200);
  await handleBubble();
  await pause(600);

  let guard = 0;
  while (guard++ < 200 && Date.now() < GLOBAL_DEADLINE) {
    const s = await readState();
    if (s.phase === 'prep') {
      if (s.wave >= MAX_WAVES) break;
      const nextW = s.wave + 1;
      addEv('prep', 'build phase before wave ' + nextW + ', tide ' + s.tide + ', turns ' + s.turns + (s.cdOn ? ', countdown ' + Math.ceil(s.countdown) : ''));
      try {
        if (s.tide !== lastTide) { lastTide = s.tide; await sleep(500); await shot('tide-' + s.tide + '-before-wave' + nextW, 'Tide changed to ' + s.tide + ' (build phase before wave ' + nextW + ')'); }
        await handleBubble();
        await spend(NEW ? 3 : 8);
        await handleBubble();
        const s2 = await readState();
        if (s2.phase === 'prep') {
          if (!await handleBubbleIfBlocking()) { /* nothing */ }
          if (!await startWave(s2)) { await sleep(500); continue; }
        }
      } catch (e) { addEv('error', 'prep wave ' + nextW + ': ' + e.message); await sleep(500); continue; }
      const s3 = await readState();
      await fightWave(s3.wave, s3);
      const e = await readState();
      if (e.phase === 'prep') { addEv('wave_clear', 'wave ' + e.wave + ' cleared; lives ' + e.lives + ', shells ' + e.shells); }
    } else if (s.phase === 'wave') {
      await fightWave(s.wave, s);
    } else if (s.phase === 'victory' || s.phase === 'defeat') {
      try { const r = await endSequence(s); if (r === 'done') break; } catch (e) { addEv('error', 'end: ' + e.message); break; }
    } else await sleep(300);
  }
  // finish: if we stopped by max-waves (not at an end screen) tour the menu + village
  const f = await readState().catch(() => null);
  if (f && f.phase === 'prep') {
    log.outcome = { phase: 'stopped-at-max-waves', wave: f.wave, lives: f.lives, text: 'stopped after wave ' + f.wave };
    await shot('stopped-prep-screen', 'Build phase after the last played wave');
    if (await clickSel('#b-pause')) { await sleep(400); await shot('menu-overlay', 'Menu overlay (paused)'); await villageTour(); await clickSel('#o-res'); await sleep(300); }
  }
}
async function handleBubbleIfBlocking() { return false; }

try { await main(); } catch (e) { addEv('fatal', e.stack || e.message); log.fatal = String(e.stack || e.message); }
finally {
  ticking = false; await sleep(300);
  await drain().catch(() => {});
  try { await shot('final-state', 'Final state of the page'); } catch (e) { /* */ }
  log.uiTexts = log.uiTexts.concat([...seenTexts.values()]);
  const fp = log.fps.samples.map((x) => x.fps);
  log.fps.avg = fp.length ? +(fp.reduce((a, b) => a + b, 0) / fp.length).toFixed(1) : null;
  log.fps.min = fp.length ? Math.min(...fp) : null;
  log.meta.total_real_s = now();
  fs.writeFileSync(path.join(OUT, 'log.json'), JSON.stringify(log, null, 1));
  // log.md
  const L = [];
  L.push('# Lantern Coast browser playtest', '');
  L.push('- Viewport ' + W + 'x' + H + ', persona **' + PERSONA + '**, speed ' + SPEED + 'x, max waves ' + MAX_WAVES + ', total real time ' + log.meta.total_real_s + ' s');
  L.push('- Time to interactive: ' + log.tti.interactive_ms + ' ms (load event ' + log.tti.load_ms + ' ms)');
  L.push('- Outcome: ' + (log.outcome ? log.outcome.phase + ' at wave ' + log.outcome.wave + ', lives ' + log.outcome.lives + ' (' + log.outcome.text + ')' : 'unknown'));
  L.push('- Average FPS (headless, software rendering): ' + log.fps.avg + ' (min ' + log.fps.min + ', ' + fp.length + ' samples)');
  L.push('- Console errors: ' + log.consoleErrors.length + ', page errors: ' + log.pageErrors.length + ', ignored font/network console errors: ' + log.ignoredConsole);
  L.push('- Failed inputs: ' + log.failedInputs.length, '');
  L.push('## Per-wave summary', '', '| Wave | Tide | Lives start | Lives lost | Shells start | Towers | Duration s | Overheats | Max heat | Beam on s |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const w of log.waves) L.push('| ' + [w.wave, w.tide, w.lives_start, w.lives_lost, w.shells_start, w.towers_start, w.duration_s, w.overheats, w.max_heat.toFixed(2), w.beam_on_s.toFixed(1)].join(' | ') + ' |');
  L.push('', '## UI texts seen (toasts, banners, bubbles)', '');
  for (const u of [...seenTexts.values()]) L.push('- [' + u.kind + ' x' + u.count + ' @' + u.first_t_real + 's] ' + u.text);
  for (const u of log.uiTexts.filter((x) => x.kind && /overlay|village/.test(x.kind))) L.push('- [' + u.kind + '] ' + u.text.replace(/\n+/g, ' | '));
  L.push('', '## Failed inputs', '');
  if (!log.failedInputs.length) L.push('- none');
  for (const f of log.failedInputs) L.push('- @' + f.t_real + 's wave ' + f.wave + ' ' + f.phase + ': ' + f.input + ' -> ' + f.reason);
  if (log.consoleErrors.length || log.pageErrors.length) { L.push('', '## Errors', ''); for (const e of log.pageErrors.concat(log.consoleErrors)) L.push('- ' + e.msg); }
  L.push('', '## Screenshots', '');
  for (const s of log.screenshots) L.push('- `' + s.file + '` (@' + s.t_real + 's, wave ' + s.wave + ', ' + s.phase + '): ' + s.desc);
  L.push('', '## Timeline (key events)', '');
  for (const e of log.timeline.filter((x) => !/^(screenshot|beam_on|beam_off|ui_)/.test(x.action) || /^ui_/.test(x.action))) L.push('- @' + e.t_real + 's w' + e.wave + ' ' + e.phase + ' lives ' + e.lives + ' shells ' + e.shells + ' **' + e.action + '** ' + e.text);
  fs.writeFileSync(path.join(OUT, 'log.md'), L.join('\n') + '\n');
  try { await browser.close(); } catch (e) { /* */ }
  console.log('done in ' + log.meta.total_real_s + 's -> ' + OUT + ' outcome: ' + JSON.stringify(log.outcome));
  process.exit(0);
}
