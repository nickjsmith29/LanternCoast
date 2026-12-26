// Switch between classic and WebGL drawing from the real menu, resize while in WebGL, and check nothing throws.
import { createRequire } from 'module'; import path from 'path'; import fs from 'fs'; import http from 'http'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch (e) { pw = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const OUT = process.argv[2] || '/tmp/switch'; fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = http.createServer((q, s) => { const f = path.join(root, 'dist', q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { 'content-type': 'text/html' }); s.end(d); } }); }).listen(0);
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
const won = {}; for (let i = 1; i <= 12; i++) won[i] = 3;
await ctx.addInitScript((save) => { if (!localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(save)); }, { pearls: 60, upgrades: {}, tutorialDone: true, seen: {}, runs: 12, campaign: { won, log: { enemies: {}, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/font|ERR_/.test(m.text())) errs.push(m.text()); });
await p.goto('http://localhost:' + srv.address().port + '/'); await p.waitForFunction(() => window.App && window.App.G); await sleep(1000);
await p.evaluate(() => { LCUI.startRun('night', 3); const g = document.getElementById('lo-go'); if (g) g.click(); }); await sleep(800);
const st = () => p.evaluate(() => LCR.backend());
console.log('start', await st());
await p.locator('#b-pause').click({ force: true }); await sleep(500);
await p.screenshot({ path: OUT + '/menu.png' });
await p.locator('#o-set').click(); await sleep(300);
await p.locator('#o-drw').click(); await sleep(300); console.log('after tap', await st(), 'switch on:', await p.locator('#o-drw').getAttribute('aria-checked'));
await p.screenshot({ path: OUT + '/settings.png' });

await p.locator('#o-sback').click(); await sleep(300);
await p.locator('#o-res').click(); await sleep(1500); await p.screenshot({ path: OUT + '/gl-852.png' });
for (const [w, h] of [[1280, 800], [1920, 1080], [667, 375]]) { await p.setViewportSize({ width: w, height: h }); await sleep(1500); await p.screenshot({ path: OUT + '/gl-' + w + '.png' }); console.log(w, await p.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => c.id + ':' + c.width + 'x' + c.height).join(' '))); }
await p.setViewportSize({ width: 852, height: 393 }); await sleep(800);
await p.locator('#b-pause').click({ force: true }); await sleep(400); await p.locator('#o-set').click(); await sleep(400); await p.locator('#o-drw').click(); await sleep(500); await p.screenshot({ path: OUT + '/after-off.png' }); await p.locator('#o-sback').click({ timeout: 3000 }).catch(() => console.log('NO BACK BTN')); await sleep(300); console.log('toggled back', await st()); await p.locator('#o-sback').click(); await sleep(300); await p.locator('#o-res').click(); await sleep(1000);
console.log('reload keeps choice:'); await p.reload(); await p.waitForFunction(() => window.App && window.App.G); console.log(await st());
console.log('errors', errs); await b.close(); srv.close(); process.exit(0);
