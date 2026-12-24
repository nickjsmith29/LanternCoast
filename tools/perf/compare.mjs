// Draws the same battle moments with the classic canvas and with WebGL, on a fake clock and a fixed random seed, and writes
// side-by-side pictures plus the share of pixels that differ.   node tools/perf/compare.mjs --out DIR [--w 852 --h 393 --scale 2] [--fx 0|1]
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import http from 'http';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg('w', 852), H = +arg('h', 393), SCALE = +arg('scale', 2), OUT = arg('out', '/tmp/cmp'), FX = arg('fx', '0'), NOTCH = +arg('notch', 0);
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dist = path.join(root, 'dist');
const srv = http.createServer((q, s) => { const f = path.join(dist, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { 'content-type': 'text/html' }); s.end(d); } }); }).listen(0);
const port = srv.address().port;
const browser = await playwright.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const camp = (upTo) => { const won = {}; for (let i = 1; i <= upTo; i++) won[i] = i % 4 === 0 ? 2 : 3; const seen = {}; ['wisp', 'puff', 'crawler', 'snuffer', 'fogwhale', 'drifter', 'shellback'].forEach((t) => { seen['pv-' + t] = true; }); seen.beam1 = true; return { pearls: 60, upgrades: {}, tutorialDone: true, seen, runs: upTo, campaign: { won, log: { enemies: { wisp: true, puff: true, crawler: true, snuffer: true }, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true }; };
async function open(mode) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await ctx.addInitScript(([save, notch]) => {
    if (notch) window.__lcInsets = { t: 0, r: notch, b: 21, l: notch };
    if (!localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(save));
    let seed = 12345; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    window.__t = 0; window.__q = []; window.requestAnimationFrame = (f) => { window.__q.push(f); return 1; };
    window.__tick = (dt, n) => { for (let i = 0; i < n; i++) { window.__t += dt; const q = window.__q; window.__q = []; q.forEach((f) => f(window.__t * 1000)); } };
  }, [camp(27), NOTCH]);
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/font|ERR_/.test(m.text())) errs.push(m.text()); });
  await page.goto('http://localhost:' + port + '/?gl=' + (mode === 'gl' ? '1' : '0') + '&fx=' + FX);
  await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 });
  await page.evaluate(() => window.__tick(1 / 60, 5)); await sleep(500); await page.evaluate(() => window.__tick(1 / 60, 5));
  page.errs = errs; return page;
}
const tick = (p, n) => p.evaluate((n) => window.__tick(1 / 60, n), n);
const start = (p, night) => p.evaluate((k) => { LCUI.startRun('night', k); const b = document.getElementById('lo-go'); if (b) b.click(); }, night);
const build = (p, count) => p.evaluate((count) => {
  const G = App.G, keep = G.shells; G.shells = 99999;
  const lane = []; for (const k in LC.ROUTE[G.tide].cells) if (LC.ROUTE[G.tide].cells[k]) lane.push([k % LC.COLS, Math.floor(k / LC.COLS)]);
  const types = LC.TOWER_ORDER.filter((t) => LC.hasTower(G, t)); let made = 0;
  for (let i = 0; i < count * 6 && made < count; i++) { const t = types[i % types.length]; let best = null;
    for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) { if (!LC.canPlace(G, t, c, r).ok) continue; const near = lane.filter((q) => Math.abs(q[0] - c) <= 1 && Math.abs(q[1] - r) <= 1).length, crowd = G.towers.filter((q) => Math.hypot(q.x - c - .5, q.y - r - .5) < 2).length; const s = near - crowd * 1.5; if (!best || s > best[0]) best = [s, c, r]; }
    if (best && LC.place(G, t, best[1], best[2])) made++; }
  G.shells = 400; G.lives = 40; LCUI.messagesReset(); LCUI.hideBubble(); G.countdown = 999; return made;
}, count);
const states = [
  ['n4-quiet', 4, async (p) => { await build(p, 5); await tick(p, 30); }],
  ['n4-ring', 4, async (p) => { await build(p, 4); await p.evaluate(() => { const G = App.G; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (!G.grid[r][c] && LC.canPlace(G, 'harpoon', c, r).ok && c > 5) { LCUI.openRing(c, r); return; } }); await tick(p, 40); }],
  ['n4-selected', 4, async (p) => { await build(p, 4); await p.evaluate(() => { App.ui.selected = App.G.towers[1]; }); await tick(p, 40); }],
  ['n4-placing', 4, async (p) => { await build(p, 3); await p.evaluate(() => { App.ui.placing = 'harpoon'; App.ui.hover = { c: 7, r: 3 }; }); await tick(p, 40); }],
  ['n12-wave-a', 12, async (p) => { await build(p, 9); await p.evaluate(() => { LC.startWave(App.G); }); await p.evaluate(() => { for (let i = 0; i < 60 * 6; i++) { LC.step(App.G, 1 / 60); App.G.lives = 40; } App.G.ev.length = 0; }); await tick(p, 20); }],
  ['n12-wave-b', 12, async (p) => { await build(p, 12); await p.evaluate(() => { const G = App.G; G.wave = G.total - 3; G.phase = 'prep'; LC.startWave(G); for (let i = 0; i < 60 * 9; i++) { if (G.offer) LC.pickFlotsam(G, 0); LC.step(G, 1 / 60); G.lives = 40; } G.ev.length = 0; }); await tick(p, 20); }],
  ['n12-boss', 12, async (p) => { await build(p, 12); await p.evaluate(() => { const G = App.G; G.wave = G.total - 1; G.phase = 'prep'; LC.startWave(G); for (let i = 0; i < 60 * 14; i++) { if (G.offer) LC.pickFlotsam(G, 0); LC.step(G, 1 / 60); G.lives = 40; } G.ev.length = 0; }); await tick(p, 20); }],
  ['kelp-wave', 14, async (p) => { await build(p, 8); await p.evaluate(() => { LC.startWave(App.G); for (let i = 0; i < 60 * 8; i++) { LC.step(App.G, 1 / 60); App.G.lives = 40; } App.G.ev.length = 0; }); await tick(p, 20); }],
  ['ice-wave', 22, async (p) => { await build(p, 8); await p.evaluate(() => { LC.startWave(App.G); for (let i = 0; i < 60 * 8; i++) { LC.step(App.G, 1 / 60); App.G.lives = 40; } App.G.ev.length = 0; }); await tick(p, 20); }],
  ['hint-burst', 5, async (p) => { await build(p, 4); await p.evaluate(() => { LC.startWave(App.G); for (let i = 0; i < 60 * 5; i++) { LC.step(App.G, 1 / 60); App.G.lives = 40; } App.G.ev.length = 0; App.ui.hint = 'beam'; App.ui.aim = { tx: 5, ty: 4 }; }); await tick(p, 40); }],
];
const pa = await open('2d'), pb = await open('gl');
const diffs = [];
for (const [name, night, fn] of states) {
  for (const p of [pa, pb]) { await start(p, night); await tick(p, 20); await fn(p); await tick(p, 3); }
  const A = await pa.screenshot(), B = await pb.screenshot();
  fs.writeFileSync(path.join(OUT, name + '-2d.png'), A); fs.writeFileSync(path.join(OUT, name + '-gl.png'), B);
  // difference measured in the page (decodes both pictures)
  const d = await pa.evaluate(async ([a, b]) => { const im = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
    const da = await im(a), db = await im(b); let big = 0, sum = 0, n = da.length / 4; for (let i = 0; i < da.length; i += 4) { const e = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])); sum += e; if (e > 40) big++; } return { meanDiff: +(sum / n).toFixed(2), pctBig: +(100 * big / n).toFixed(2) }; }, [A.toString('base64'), B.toString('base64')]);
  diffs.push({ name, ...d }); console.log(name, JSON.stringify(d));
}
console.log('errors 2d:', pa.errs, 'gl:', pb.errs);
await browser.close(); srv.close();
