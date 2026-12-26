// Longest frames in the first seconds of a night (the high-tide ground used to be painted in one 0.4 s piece).
//   node tools/perf/night-start.mjs [--throttle 1] [--dist dist]
import { createRequire } from 'module'; import path from 'path'; import fs from 'fs'; import http from 'http'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch (e) { pw = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const dist = arg('dist', path.join(root, 'dist')), THR = +arg('throttle', 1); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = http.createServer((q, s) => { fs.readFile(path.join(dist, 'index.html'), (e, d) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(d); }); }).listen(0);
const b = await pw.chromium.launch(); const ctx = await b.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
const won = {}; for (let i = 1; i <= 27; i++) won[i] = 3;
await ctx.addInitScript((save) => { if (!localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(save)); }, { pearls: 60, upgrades: {}, tutorialDone: true, seen: {}, runs: 27, campaign: { won, log: { enemies: {}, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true });
const p = await ctx.newPage(); await p.goto('http://localhost:' + srv.address().port + '/'); await p.waitForFunction(() => window.App && window.App.G); await sleep(1500);
const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THR });
const rows = await p.evaluate(() => new Promise((done) => { LCUI.startRun('night', 12); const g = document.getElementById('lo-go'); if (g) g.click(); const r = []; let last = performance.now(), t0 = last; (function f() { const n = performance.now(); r.push([Math.round(n - t0), +(n - last).toFixed(0)]); last = n; if (n - t0 > 12000) return done(r); requestAnimationFrame(f); })(); }));
const long = rows.filter((x) => x[1] > 60); console.log('dist', dist, 'frames', rows.length, 'frames over 60 ms (time since night start, ms):', JSON.stringify(long)); await b.close(); srv.close(); process.exit(0);
