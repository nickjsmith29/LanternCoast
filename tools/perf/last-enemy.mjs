// Frame times through the end of a wave (the "Only one left!" banner, the last-kill slow motion) with the CPU slowed down.
//   node tools/perf/last-enemy.mjs [--throttle 6] [--night 12] [--final 1] [--out file.json] [--url URL]
import { createRequire } from 'module'; import path from 'path'; import fs from 'fs'; import http from 'http'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch (e) { pw = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const THR = +arg('throttle', 6), NIGHT = +arg('night', 12), FINAL = arg('final', '1') === '1', OUT = arg('out', ''), W = +arg('w', 852), H = +arg('h', 393);
const fs0 = fs.readFileSync('/tmp/inst.js', 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = http.createServer((q, s) => { const f = path.join(root, 'dist', q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { 'content-type': 'text/html' }); s.end(d); } }); }).listen(0);
const b = await pw.chromium.launch();
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
const won = {}; for (let i = 1; i <= 27; i++) won[i] = 3;
await ctx.addInitScript((save) => { if (!localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(save)); }, { pearls: 60, upgrades: {}, tutorialDone: true, seen: {}, runs: 27, campaign: { won, log: { enemies: {}, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:' + srv.address().port + '/' + (arg('q', ''))); await p.waitForFunction(() => window.App && window.App.G); await sleep(1500);
if (arg('css', '')) await p.addStyleTag({ content: arg('css', '') });
if (arg('inst','0')==='2') await p.evaluate(fs0);
await p.evaluate((n) => { LCUI.startRun('night', n); const g = document.getElementById('lo-go'); if (g) g.click(); }, NIGHT); await sleep(+arg('settle', 800));
// strong enough defence, then fast-forward to the end of the last wave of the night (or an ordinary wave) when 3 fog are left
await p.evaluate((FINAL) => {
  const G = App.G; G.shells = 99999; const types = LC.TOWER_ORDER.filter((t) => LC.hasTower(G, t)); let made = 0;
  for (let i = 0; i < 80 && made < 9; i++) { const t = types[i % types.length]; const cs = []; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.canPlace(G, t, c, r).ok) cs.push([c, r]); const c = cs[(i * 7) % Math.max(1, cs.length)]; if (c && LC.place(G, t, c[0], c[1])) made++; }
  G.lives = 99; G.shells = 400; LCUI.messagesReset(); LCUI.hideBubble(); G.countdown = 999;
  G.wave = FINAL ? G.total - 1 : 3; G.phase = 'prep'; LC.startWave(G);
  for (let i = 0; i < 60 * 120; i++) { LC.step(G, 1 / 60); G.lives = 99; if (G.offer) LC.pickFlotsam(G, 0); G.ev.length = 0; const alive = G.enemies.filter((e) => !e.dead).length; if (!G.queue.length && alive <= 4 && alive >= 1 && G.t > 5) break; }
  for (const k in LC.TOWER_DEFS) LC.TOWER_DEFS[k].levels.forEach((l) => { l.dmg = 9999; }); // the last fog falls to the next shot
}, FINAL);
if (arg('inst','0')==='1') await p.evaluate(fs0);
const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THR });
if (arg('prof','0')==='1') await cdp.send('Profiler.enable'), await cdp.send('Profiler.setSamplingInterval', { interval: 500 }), await cdp.send('Profiler.start');
if (arg('trace','0')==='1') await b.startTracing(p, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc', 'gpu'], screenshots: false });
const res = await p.evaluate(() => new Promise((done) => {
  const rows = []; let last = performance.now(), t0 = last, over = 0;
  (function f() { const n = performance.now(); const G = App.G, alive = G.enemies.filter((e) => !e.dead).length;
    rows.push({ t: Math.round(n - t0), dt: +(n - last).toFixed(1), alive, banner: document.body.classList.contains('bigon') ? 1 : 0, slow: n < (App.ui.slowUntil || 0) ? 1 : 0, phase: G.phase, cine: document.body.classList.contains('cine') ? 1 : 0, ov: App.ui.overlayOpen ? 1 : 0 }); last = n;
    if (n - t0 > 14000 || (G.phase !== 'wave' && n - t0 > 3000 && !App.ui.overlayOpen && over++ > 120)) return done(rows); requestAnimationFrame(f); })();
}));
if (arg('prof','0')==='1') { const { profile } = await cdp.send('Profiler.stop'); const self = {}; const byId = {}; profile.nodes.forEach((n) => { byId[n.id] = n; }); const dts = profile.timeDeltas; profile.samples.forEach((id, i) => { const n = byId[id], k = n.callFrame.functionName + ' ' + n.callFrame.url.split('/').pop() + ':' + n.callFrame.lineNumber; self[k] = (self[k] || 0) + dts[i] / 1000; });
  console.log(Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => v.toFixed(0).padStart(6) + ' ms  ' + k).join('\n')); }
if (arg('trace','0')==='1') { const buf = await b.stopTracing(); const tr = JSON.parse(buf.toString()); const agg = {}; (tr.traceEvents || tr).filter((e) => e.ph === 'X').forEach((e) => { agg[e.name] = (agg[e.name] || 0) + e.dur / 1000; }); console.log(Object.entries(agg).filter(([k]) => /Layout|Paint|Raster|Style|Composite|Commit|Decode|Image|Recalc|Update|Draw|Gpu|Animation/i.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([k, v]) => v.toFixed(0).padStart(7) + ' ms ' + k).join('\n')); const ev = (tr.traceEvents || tr).filter((e) => e.ph === 'X' && e.dur > 400000).sort((a, b) => b.dur - a.dur).slice(0, 25); console.log(ev.map((e) => (e.dur / 1000).toFixed(0).padStart(5) + 'ms ' + e.name + ' ' + (e.args && e.args.data ? JSON.stringify(e.args.data).slice(0, 110) : '') + ' tid' + e.tid).join('\n')); }
const grp = {}; for (const r of res) { const k = (r.slow ? 'slow ' : '') + (r.banner ? 'banner ' : '') + (r.cine ? 'cine ' : '') + 'alive' + Math.min(r.alive, 3) + ' ' + r.phase + (r.ov ? ' overlay' : ''); (grp[k] = grp[k] || []).push(r.dt); }
const q = (a, f) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * f))]; };
console.log('throttle', THR, 'final', FINAL, 'frames', res.length);
for (const k of Object.keys(grp)) console.log(k.padEnd(40), 'n=' + String(grp[k].length).padStart(4), 'median', q(grp[k], .5), 'p95', q(grp[k], .95), 'max', Math.max(...grp[k]));
if (OUT) fs.writeFileSync(OUT, JSON.stringify(res)); if (arg('inst','0')!=='0') console.log('slow calls', JSON.stringify(await p.evaluate(() => window.__slow)));
console.log(errs); await b.close(); srv.close(); process.exit(0);
