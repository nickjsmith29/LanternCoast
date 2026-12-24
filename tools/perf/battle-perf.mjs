// Frame cost of the battle drawing in a busy fight (Night 12, boss, many towers and fog).
//   node tools/perf/battle-perf.mjs [--w 1280 --h 800] [--scale 1] [--gl 0|1] [--secs 6] [--night 12] [--out file.png]
// Serves dist/ over http. Headless Chromium has no GPU (software GL), so absolute numbers say little about a phone:
// the CPU ms per frame (JS time to issue the drawing) is the portable part, the rest is only for comparing old and new here.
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
const W = +arg('w', 1280), H = +arg('h', 800), SCALE = +arg('scale', 1), GL = arg('gl', '0'), SECS = +arg('secs', 6), NIGHT = +arg('night', 12), OUT = arg('out', '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dist = path.join(root, 'dist');
const srv = http.createServer((q, s) => { const f = path.join(dist, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); s.end(d); } }); }).listen(0);
const port = srv.address().port;
const browser = await playwright.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, hasTouch: false, serviceWorkers: 'block' });
const camp = (upTo) => { const won = {}; for (let i = 1; i <= upTo; i++) won[i] = i % 4 === 0 ? 2 : 3; const seen = {}; ['wisp', 'puff', 'crawler', 'snuffer', 'fogwhale', 'drifter', 'shellback'].forEach((t) => { seen['pv-' + t] = true; }); seen.beam1 = true; return { pearls: 60, upgrades: {}, tutorialDone: true, seen, runs: upTo, campaign: { won, log: { enemies: { wisp: true, puff: true, crawler: true, snuffer: true }, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true }; };
await ctx.addInitScript((save) => { if (!localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(save)); }, camp(27));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto('http://localhost:' + port + '/' + (GL === '1' ? '?gl=1&fx=1' : GL === 'nofx' ? '?gl=1&fx=0' : ''));
await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 });
await sleep(1200);
await page.evaluate((n) => { LCUI.startRun('night', n); const b = document.getElementById('lo-go'); if (b) b.click(); }, NIGHT);
await sleep(600);
await page.evaluate(() => {
  const G = App.G, keep = G.shells; G.shells = 99999;
  const lane = []; for (const k in LC.ROUTE[G.tide].cells) if (LC.ROUTE[G.tide].cells[k]) lane.push([k % LC.COLS, Math.floor(k / LC.COLS)]);
  const types = LC.TOWER_ORDER.filter((t) => LC.hasTower(G, t)); let made = 0;
  for (let i = 0; i < 80 && made < 9; i++) { const t = types[i % types.length]; let best = null;
    for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) { if (!LC.canPlace(G, t, c, r).ok) continue; const near = lane.filter((q) => Math.abs(q[0] - c) <= 1 && Math.abs(q[1] - r) <= 1).length, crowd = G.towers.filter((q) => Math.hypot(q.x - c - .5, q.y - r - .5) < 2).length; const s = near - crowd * 1.5; if (!best || s > best[0]) best = [s, c, r]; }
    if (best && LC.place(G, t, best[1], best[2])) made++; }
  G.shells = 400; G.lives = 99; LCUI.messagesReset && LCUI.messagesReset(); LCUI.hideBubble && LCUI.hideBubble();
  G.wave = Math.max(G.wave, G.total - 2); G.phase = 'prep'; LC.startWave(G);
  for (let i = 0; i < 60 * 9; i++) { if (G.offer) LC.pickFlotsam(G, 0); LC.step(G, 1 / 60); G.lives = 99; if (G.ev.length > 60) G.ev.length = 0; } G.ev.length = 0;
});
if (arg('prof','0')==='1') await page.evaluate(()=>{LCR.prof={};LCR.profSync=true;});
await sleep(800);
const res = await page.evaluate(async (secs) => {
  const frames = []; let last = performance.now(), t0 = last, jsMs = [];
  const orig = LCR.draw; LCR.draw = function () { const a = performance.now(); const r = orig.apply(this, arguments); jsMs.push(performance.now() - a); return r; };
  await new Promise((done) => { function f(ts) { const n = performance.now(); frames.push(n - last); last = n; if (n - t0 < secs * 1000) requestAnimationFrame(f); else done(); } requestAnimationFrame(f); });
  LCR.draw = orig; const prof = LCR.prof ? Object.fromEntries(Object.entries(LCR.prof).map(([k,v])=>[k,+(v/jsMs.length).toFixed(2)])) : null;
  const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
  return { n: frames.length, fps: +(1000 / (frames.reduce((a, b) => a + b, 0) / frames.length)).toFixed(1), frameMedian: +q(frames, .5).toFixed(1), frameP95: +q(frames, .95).toFixed(1), frameWorst: +Math.max(...frames).toFixed(1), drawJsMedian: +q(jsMs, .5).toFixed(2), drawJsP95: +q(jsMs, .95).toFixed(2), prof, enemies: App.G.enemies.length, towers: App.G.towers.length, gl: LCR.backend(), st: window.LCGL && LCGL.stats, canvas: [...document.querySelectorAll('canvas')].map((c) => c.id + ':' + c.width + 'x' + c.height) };
}, SECS);
console.log(JSON.stringify({ W, H, SCALE, gl: GL, ...res, errs }));
if (OUT) await page.screenshot({ path: OUT });
await browser.close(); srv.close();
