// A long session in one page, with no reload: does anything the game makes stay behind? Three rounds, each the same: a night on
// each of the three coasts (waves, results, the map), the Keeper's Log (pages turned, the Finds pages and back), Settings, a
// Village visit, the map's way to Uncharted and a run there. After each round, on the same board: page nodes, listeners,
// canvases, canvas memory and JS memory, and the cost of one fixed battle scene (step and draw).
//   LC_OUT=/tmp/b node tools/build.mjs ; serve /tmp/b over http ; node tools/critic/soak-check.mjs URL     (about 100 s)
// Fails when one of them has grown from the second round (the first fills the caches) to the last by more than LIMITS, or the
// scene costs clearly more in the last round than in the first AND than in a freshly opened page timed just after it, so a
// machine that got busy part-way does not fail it. It does not see what grows only on a real phone's graphics memory.
// Exit 0 clean, 1 findings, 2 could not run.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const URL_ = process.argv[2];
if (!URL_) { console.log('usage: node tools/critic/soak-check.mjs URL'); process.exit(2); }
const ROUNDS = 3, NIGHTS = [4, 14, 22]; // one on each coast
const LIMITS = { nodes: 120, listeners: 12, canvases: 6, canvasMB: 6, heapMB: 2 }; // the Log left one opening's worth: 150 nodes, 25 listeners
const UNIT = { nodes: 'page nodes', listeners: 'listeners', canvases: 'canvases', canvasMB: 'MB of canvas', heapMB: 'MB of JS memory' };
let fails = 0;
const fail = (where, what) => { fails++; console.log('FAIL [' + where + '] ' + what); };

function setup() {
  const won = {}; for (let i = 1; i <= 27; i++) won[i] = 3;
  const seen = { beam1: true, tideSwept: true, tideSpots: true, tidehint: true, haultip: true, bellHint: true, oldfogPass: true, uncharted: true, unchartedLine: true };
  localStorage.setItem('lantern-coast-v1', JSON.stringify({ pearls: 500, upgrades: { netloft: 1 }, tutorialDone: true, seen, runs: 27, campaign: { won, log: { enemies: { wisp: true, puff: true, crawler: true }, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true }));
  // every canvas the game makes, held weakly: what is still alive after a collection is what something holds
  window.__cv = [];
  const make = Document.prototype.createElement;
  Document.prototype.createElement = function (t, o) { const e = make.call(this, t, o); if (String(t).toLowerCase() === 'canvas') window.__cv.push(new WeakRef(e)); return e; };
}
let browser;
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await ctx.addInitScript(setup);
  const page = await ctx.newPage();
  page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto(URL_);
  await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
  return { page, cdp };
}
const wait = (page, ms) => page.waitForTimeout(ms);
const run = async (page, fn, arg, ms = 250) => { await page.evaluate(fn, arg); await wait(page, ms); };
const tap = async (page, sel, ms = 250) => { await page.click(sel); await wait(page, ms); };

async function round(page) {
  for (const n of NIGHTS) {
    await run(page, (n) => { LCUI.startRun('night', n); const g = document.getElementById('lo-go'); if (g) g.click(); }, n, 350);
    await run(page, () => { const G = App.G; G.shells = 5000; let k = 0; for (let r = 1; r < LC.ROWS && k < 6; r++) for (let c = 3; c < LC.COLS && k < 6; c++) if (LC.place(G, ['harpoon', 'net'][k % 2], c, r)) k++; App.ui.speed = 2; LC.startWave(G); }, null, 900);
    await run(page, () => { const G = App.G; for (let i = 0; i < 900; i++) { if (G.offer) LC.pickFlotsam(G, 0); G.lives = 20; LC.step(G, 1 / 60); } G.ev.length = Math.min(G.ev.length, 40); }, null, 300);
    await run(page, () => { const G = App.G; App.ui.paused = false; App.ui.speed = 1; G.offer = null; G.enemies.length = 0; G.queue = []; G.wave = G.total; G.lives = 20; G.phase = 'victory'; LCUI.showResults(); }, null, 300);
    await run(page, () => LCUI.showNights(), null, 350);
    await tap(page, '#ns-log');
    await tap(page, '.lg-turn.prev', 120); await tap(page, '.lg-turn.prev', 120); await tap(page, '.lg-turn.next', 400);
    await tap(page, '#lg-finds', 450); await tap(page, '#ul-back', 450); // the Finds pages and back: the log is left without its own Back
    await tap(page, '#lg-back', 400);
    await tap(page, '#ns-set', 450); await tap(page, '#o-sback', 300);
    await tap(page, '#ns-vil', 700); await tap(page, '#o-back', 400);
  }
  await tap(page, '#m-uncharted', 700);
  await run(page, () => LCUI.startRun('uncharted', 0, { seed: 4243, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }), null, 500);
  await run(page, () => { const G = App.G; G.offer = null; LC.startWave(G); }, null, 700);
}

// the board every round is measured on, after the map has let its pictures go
const rest = (page) => run(page, () => { LCUI.startRun('night', 4, { quiet: true }); LCUI.messagesReset(); LCUI.hideBubble(); }, null, 1500);

async function counts({ page, cdp }) {
  for (let i = 0; i < 2; i++) { await cdp.send('HeapProfiler.collectGarbage'); await wait(page, 250); }
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  const cv = await page.evaluate(() => {
    const live = new Set(document.querySelectorAll('canvas')); window.__cv = window.__cv.filter((r) => r.deref()); window.__cv.forEach((r) => live.add(r.deref()));
    let px = 0; live.forEach((c) => { px += c.width * c.height; }); return { canvases: live.size, canvasMB: px * 4 / 1e6 };
  });
  return { nodes: m.Nodes, listeners: m.JSEventListeners, canvases: cv.canvases, canvasMB: cv.canvasMB, heapMB: m.JSHeapUsedSize / 1e6 };
}

// ms for one step and draw of the same scene: the best of several short stretches, which is what the machine can do
async function frame(page) {
  await run(page, () => { let s = 7; window.__rnd = Math.random; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; LCUI.startRun('night', 14, { quiet: true, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); LCUI.messagesReset(); LCUI.hideBubble(); App.ui.paused = true; }, null, 700);
  return page.evaluate(() => {
    const G = App.G; G.shells = 9999; let k = 0;
    for (let r = 1; r < LC.ROWS && k < 14; r++) for (let c = 3; c < LC.COLS && k < 14; c++) if (LC.place(G, ['harpoon', 'net', 'mortar'][k % 3], c, r)) k++;
    LC.startWave(G); for (let i = 0; i < 600; i++) { G.lives = 20; LC.step(G, 1 / 60); }
    const ctx = document.getElementById('scene').getContext('2d'), best = [];
    let t = 100;
    for (let batch = 0; batch < 6; batch++) {
      const s = performance.now();
      for (let i = 0; i < 12; i++) { G.lives = 20; LC.step(G, 1 / 60); LCR.draw(G, App.ui, (t += 1 / 60), true); }
      ctx.getImageData(0, 0, 1, 1); // the drawing is done, not only asked for
      best.push((performance.now() - s) / 12);
    }
    Math.random = window.__rnd;
    return Math.min(...best);
  });
}

const t0 = Date.now(), seen = [], cost = [];
try {
  browser = await playwright.chromium.launch({ args: ['--enable-precise-memory-info'] });
  const s = await open();
  const coasts = await s.page.evaluate((ns) => ns.map((n) => LCUI.mapKit.coastOf(n)), NIGHTS);
  if (new Set(coasts).size !== 3) throw new Error('the three nights are not on three coasts');
  cost.push(await frame(s.page));
  for (let r = 1; r <= ROUNDS; r++) {
    await round(s.page);
    cost.push(await frame(s.page));
    await rest(s.page);
    const c = await counts(s); seen.push(c);
    console.log('  round ' + r + ': ' + c.nodes + ' nodes, ' + c.listeners + ' listeners, ' + c.canvases + ' canvases ' + c.canvasMB.toFixed(0) + ' MB, ' + c.heapMB.toFixed(1) + ' MB of JS, frame ' + cost[r].toFixed(2) + ' ms');
  }
  const a = seen[1], z = seen[ROUNDS - 1];
  for (const k in LIMITS) if (z[k] - a[k] > LIMITS[k]) fail('long session', UNIT[k] + ' keep growing: ' + Math.round(a[k]) + ' after round 2, ' + Math.round(z[k]) + ' after round ' + ROUNDS);
  const clear = (now, then) => now > then * 1.4 + 0.5;
  if (clear(cost[ROUNDS], cost[1])) {
    const fresh = await open(), control = await frame(fresh.page), again = await frame(s.page);
    if (clear(Math.min(again, cost[ROUNDS]), control)) fail('long session', 'a battle frame costs more after ' + ROUNDS + ' rounds: ' + cost[1].toFixed(2) + ' ms in round 1, ' + Math.min(again, cost[ROUNDS]).toFixed(2) + ' ms now, ' + control.toFixed(2) + ' ms in a fresh page');
    else console.log('  (the frame got slower, but a fresh page is as slow: the machine, not the game)');
  }
  if (s.page.errs.length) fail('long session', 'the page threw: ' + s.page.errs[0]);
} catch (e) { console.log('could not run: ' + e.message.split('\n')[0]); if (browser) await browser.close(); process.exit(2); }
await browser.close();
console.log((fails ? fails + ' soak problems' : 'soak check: clean') + ' (' + ROUNDS + ' rounds, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)');
process.exit(fails ? 1 : 0);
