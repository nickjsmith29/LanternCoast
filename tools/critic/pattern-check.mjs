// Do the marks the game lays on the board make rows and columns? A player reads repeated dots on the tile pitch as a grid, whatever
// each dot looks like. This takes the same frame with the marks on and off, finds every small bright spot that only the marks made,
// and counts the ones that stand exactly one tile from the next in a row or a column of three or more.
//   LC_OUT=/tmp/b node tools/build.mjs ; serve /tmp/b over http ; node tools/critic/pattern-check.mjs URL OUTDIR [--look off|A|B|C]
// States: the board at rest (with the breath of light on Nights 1-3) and the board after a wrong tap. Works on older builds too:
// it only asks the game to draw, so it can be run against the build before a change to see that it fails there.
// Exit 1 if any state has more than MAX_ALIGNED marks in rows or columns.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }

const argv = process.argv.slice(2);
const li = argv.indexOf('--look'), LOOK = li >= 0 ? argv.splice(li, 2)[1] : null;
const [URL_, OUT] = argv;
if (!URL_ || !OUT) { console.log('usage: node tools/critic/pattern-check.mjs URL OUTDIR [--look off|A|B|C]'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const MAX_ALIGNED = 5; // two chance rows of three is one too many
const NIGHTS = [1, 2, 3, 4, 9, 14, 22], SEEDS = [11, 33];

function helpers() {
  const SC = (window.SC = {});
  LC.step = function () {};
  const paint = LCR.draw; LCR.draw = function () {};
  const ctx = document.getElementById('scene').getContext('2d');
  const OFF = { overlayOpen: true, hint: null, padFlash: 0, suggest: null, spots: null, ring: null, placing: null, selected: null, hover: null, aim: null };
  SC.frame = (patch) => { const real = Math.random; let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; paint(App.G, Object.assign({}, App.ui, patch), 100, true); Math.random = real; return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height); };
  SC.quiet = () => { LCUI.messagesReset(); LCUI.hideBubble(); LCUI.closeRing(); document.querySelectorAll('.pill').forEach((n) => n.remove()); };
  SC.start = (n) => {
    const nd = LC.NIGHTS[n]; let load;
    if (LCUI.picksTonight(n)) load = ['harpoon', 'kelp', 'crabpot', 'bell', 'tidemill', 'mortar', 'net', 'lamppost', 'foghorn'].filter((t) => nd.towers.includes(t)).slice(0, 6);
    LCUI.startRun('night', n, { quiet: true, loadout: load }); SC.quiet();
  };
  SC.coast = (seed) => { LCUI.startRun('uncharted', 0, { seed, loadout: ['harpoon', 'kelp', 'bell', 'mortar', 'net', 'lamppost'] }); App.G.offer = null; SC.quiet(); };
  // the spots only the marks brightened, in tiles, and how many of them stand in a row or a column on the tile pitch
  SC.measure = (on) => {
    const a = SC.frame(OFF), b = SC.frame(on), L = LCR.L, k = L.dpr, S = 24, W = LC.COLS * S, H = LC.ROWS * S, d = new Float32Array(W * H);
    const lum = (im, i) => 0.299 * im.data[i] + 0.587 * im.data[i + 1] + 0.114 * im.data[i + 2];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = Math.round(((x + 0.5) / S * L.T + L.ox) * k), py = Math.round(((y + 0.5) / S * L.T - L.cy + L.oy) * k);
      if (px < 0 || py < 0 || px >= a.width || py >= a.height) continue;
      const i = (py * a.width + px) * 4; d[y * W + x] = Math.max(0, lum(b, i) - lum(a, i));
    }
    const soft = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += d[(y + j) * W + x + i]; soft[y * W + x] = s / 9; }
    const marks = [], seen = new Uint8Array(W * H), stack = [];
    for (const level of [14, 28, 45, 70]) { // a faint halo may join its neighbours; its bright heart does not
      seen.fill(0);
      for (let at = 0; at < W * H; at++) {
        if (seen[at] || soft[at] < level) continue;
        let n = 0, sx = 0, sy = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; stack.push(at); seen[at] = 1;
        while (stack.length) {
          const p = stack.pop(), x = p % W, y = (p / W) | 0; n++; sx += x; sy += y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
          for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < W * H && !seen[q] && soft[q] >= level) { seen[q] = 1; stack.push(q); }
        }
        if (n < 12 || x1 - x0 + 1 > 0.8 * S || y1 - y0 + 1 > 0.8 * S) continue; // a speck, or a broad shape
        const m = { x: (sx / n + 0.5) / S, y: (sy / n + 0.5) / S };
        if (!marks.some((q) => Math.hypot(q.x - m.x, q.y - m.y) < 0.3)) marks.push(m);
      }
    }
    const inLine = new Set();
    for (const [ux, uy] of [[1, 0], [0, 1]]) {
      const next = (m) => marks.find((q) => Math.abs(q.x - m.x - ux) < 0.13 && Math.abs(q.y - m.y - uy) < 0.13);
      for (const m of marks) { const run = [m]; for (let q = next(m); q; q = next(q)) run.push(q); if (run.length >= 3) run.forEach((q) => inLine.add(q)); }
    }
    return { marks: marks.length, aligned: inLine.size };
  };
}

const browser = await playwright.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2, serviceWorkers: 'block', reducedMotion: 'reduce' });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
const won = {}; for (let i = 1; i <= 28; i++) won[i] = 3;
await ctx.addInitScript(([won, look]) => {
  if (look) window.__marks = look;
  const seen = { firstTower: true, tideSwept: true, tideSpots: true, haultip: true, tidehint: true, bellHint: true, beam1: true, 1: true, 2: true, 3: true };
  localStorage.setItem('lantern-coast-v1', JSON.stringify({ pearls: 0, upgrades: {}, perks: {}, tree: {}, tutorialDone: true, muted: true, musicOff: true, analyticsOff: true, seen, runs: 30, normalWins: 1, campaign: { won, log: { enemies: {}, towers: {} }, v: 1 }, v: 2 }));
}, [won, LOOK]);
const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL_); await page.waitForFunction(() => window.App && window.App.G && !document.getElementById('boot'), null, { timeout: 30000 });
await page.evaluate(helpers);
const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
let bad = 0, worst = 0, shots = 0;
for (const night of [...NIGHTS, ...SEEDS.map((s) => ({ seed: s }))]) {
  const name = typeof night === 'number' ? 'Night ' + night : 'Uncharted ' + night.seed;
  await page.evaluate((n) => (typeof n === 'number' ? SC.start(n) : SC.coast(n.seed)), night); await frame();
  const states = [['at rest', { overlayOpen: false, hint: null, padFlash: 0, ring: null, placing: null, selected: null, suggest: null }],
    ['after a wrong tap', { overlayOpen: false, hint: null, padFlash: 1e12, padAt: { x: 8, y: 4.5 }, ring: null, placing: null, selected: null, suggest: null }]];
  for (const [state, ui] of states) {
    // ask once, so that a light that breathes in by itself has started, then look
    await page.evaluate((ui) => { if (window.LCMarks && LCMarks.forget) LCMarks.forget(); SC.frame(ui); }, ui); await page.waitForTimeout(600);
    const r = await page.evaluate((ui) => SC.measure(ui), ui);
    worst = Math.max(worst, r.aligned);
    const ok = r.aligned <= MAX_ALIGNED; if (!ok) bad++;
    console.log((ok ? 'ok    ' : 'FAIL  ') + name + ', ' + state + ': ' + r.marks + ' separate bright marks, ' + r.aligned + ' of them in rows or columns a tile apart');
    if (!ok && shots < 6) { await page.evaluate((ui) => SC.frame(ui), ui); await page.screenshot({ path: OUT + '/pattern-' + (++shots) + '.png' }); }
  }
}
if (errors.length) { bad++; console.log('FAIL  page errors: ' + errors.slice(0, 3).join(' | ')); }
console.log(bad ? bad + ' states make a pattern (worst: ' + worst + ' marks in line)' : 'pattern check: no rows or columns of marks (worst: ' + worst + ' in line, up to ' + MAX_ALIGNED + ' allowed)');
await browser.close();
process.exit(bad ? 1 : 0);
