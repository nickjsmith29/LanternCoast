// Position of the last fog on every frame of the slow beat, on a fake 60 fps clock: smooth motion shows even steps, a stutter shows 0 0 d 0 0 d.
//   node tools/perf/slowmo-trace.mjs [--dist dist|/tmp/base]
import { createRequire } from 'module'; import path from 'path'; import fs from 'fs'; import http from 'http'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch (e) { pw = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const dist = arg('dist', path.join(root, 'dist')); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = http.createServer((q, s) => { fs.readFile(path.join(dist, 'index.html'), (e, d) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(d); }); }).listen(0);
const b = await pw.chromium.launch(); const ctx = await b.newContext({ viewport: { width: 852, height: 393 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
const won = {}; for (let i = 1; i <= 27; i++) won[i] = 3;
await ctx.addInitScript((save) => { if (!localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(save));
  window.__t = 0; window.__q = []; window.requestAnimationFrame = (f) => { window.__q.push(f); return 1; }; performance.now = () => window.__t * 1000;
  window.__tick = (n) => { for (let i = 0; i < n; i++) { window.__t += 1 / 60; const q = window.__q; window.__q = []; q.forEach((f) => f(window.__t * 1000)); } }; },
  { pearls: 60, upgrades: {}, tutorialDone: true, seen: {}, runs: 27, campaign: { won, log: { enemies: {}, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:' + srv.address().port + '/'); await p.waitForFunction(() => window.App && window.App.G); await p.evaluate(() => __tick(30));
const out = await p.evaluate(() => {
  LCUI.startRun('night', 12); const g = document.getElementById('lo-go'); if (g) g.click(); __tick(30);
  const G = App.G; G.shells = 99999; const types = LC.TOWER_ORDER.filter((t) => LC.hasTower(G, t)); let made = 0;
  for (let i = 0; i < 80 && made < 6; i++) { const t = types[i % types.length]; const cs = []; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.canPlace(G, t, c, r).ok) cs.push([c, r]); const c = cs[(i * 7) % Math.max(1, cs.length)]; if (c && LC.place(G, t, c[0], c[1])) made++; }
  G.lives = 99; LCUI.messagesReset(); LCUI.hideBubble(); G.countdown = 999; G.wave = G.total - 1; G.phase = 'prep'; LC.startWave(G);
  for (let i = 0; i < 60 * 120; i++) { LC.step(G, 1 / 60); G.lives = 99; if (G.offer) LC.pickFlotsam(G, 0); G.ev.length = 0; const alive = G.enemies.filter((e) => !e.dead).length; if (!G.queue.length && alive === 2) break; }
  const setDmg = (v) => { for (const k in LC.TOWER_DEFS) LC.TOWER_DEFS[k].levels.forEach((l) => { l.dmg = v; }); };
  setDmg(0.0001); { const e0 = G.enemies.filter((e) => !e.dead)[0]; e0.dead = true; G.kills++; G.ev.push({ k: 'kill', x: e0.x, y: e0.y, reward: 1, type: e0.type, boss: false }); } // one falls (that starts the slow beat), the last one walks on so there is motion to watch
  const rows = []; let prev = null;
  for (let f = 0; f < 240; f++) { __tick(1); const al = G.enemies.filter((e) => !e.dead); const e = al[0]; const slow = !!(App.ui.slow || (App.ui.slowUntil && performance.now() < App.ui.slowUntil));
    if (al.length === 1 && e) { const x = e.x, y = e.y; rows.push({ f, slow, d: prev ? +Math.hypot(x - prev[0], y - prev[1]).toFixed(4) : 0 }); prev = [x, y]; } else prev = null; }
  return rows; });
const sl = out.filter((r) => r.slow).map((r) => r.d), nr = out.filter((r) => !r.slow).map((r) => r.d);
console.log('dist', dist, 'frames normal', nr.length, 'slow', sl.length); console.log('slow-beat step per frame:', sl.slice(0, 48).join(' ')); console.log('normal step per frame  :', nr.slice(0, 20).join(' '));
const zeros = sl.filter((d) => d === 0).length; const mx = Math.max(...sl), mn = Math.min(...sl.filter((d) => d > 0)); console.log('slow frames with no movement:', zeros, 'of', sl.length, 'largest/smallest step', mx, mn);
console.log(JSON.stringify(await p.evaluate(() => window.__dbg)), errs); await b.close(); srv.close(); process.exit(0);
