// Art review screenshots at landscape phone size: node tools/art/shots.mjs <outdir> [--scale 1] [--w 844 --h 390]
// Drives the built game (dist/lantern-coast.html) into the screens that show the most art.
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.resolve(process.argv[2] || path.join(root, 'shots', 'art'));
const si = process.argv.indexOf('--scale'); const scale = si > 0 ? +process.argv[si + 1] : 1;
const ai = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? +process.argv[i + 1] : d; };
const VW = ai('--w', 844), VH = ai('--h', 390);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: scale, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('file://' + path.join(root, 'dist/lantern-coast.html'));
await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
await sleep(500);
const shot = async (n) => { await sleep(250); await page.screenshot({ path: path.join(out, n + '.png') }); console.log(n); };
// unlock everything so every icon shows
await page.evaluate(() => {
  const d = LCS.data; d.pearls = 400; d.upgrades = { seawall: 1, lamp: 1 }; d.tree = { k_flash3: 1, k_bell: 1 };
  d.campaign = d.campaign || {}; d.campaign.won = {}; for (let i = 1; i <= 12; i++) d.campaign.won[i] = 3; LCS.save();
});

// 1. battle: every tower, every fog, effects firing
await page.evaluate(() => {
  LCUI.startRun('night', 12, { quiet: true }); LCUI.closeOverlay(); LCUI.messagesReset && LCUI.messagesReset();
  const G = App.G; G.shells = 99999; G.lives = 99;
  const tries = { harpoon: [[11, 5], [10, 4], [12, 4]], net: [[10, 5]], mortar: [[12, 5]], lamppost: [[13, 4]], foghorn: [[11, 6]], tidemill: [[0, 2]], kelp: [[1, 3], [1, 4], [1, 5]], crabpot: [[9, 2], [10, 2], [8, 2]], bell: [[10, 1], [9, 1], [11, 1], [12, 1]] };
  for (const t in tries) for (const [c, r] of tries[t]) { if (LC.canPlace(G, t, c, r).ok !== false && LC.place(G, t, c, r)) break; }
  G.towers.forEach((t, i) => { LC.upgrade(G, t); if (i % 2) LC.upgrade(G, t); });
  G.wave = 14; G.phase = 'prep'; LC.startWave(G);
  G.queue = []; const types = ['wisp', 'puff', 'crawler', 'snuffer', 'drifter', 'shellback', 'wisp', 'puff', 'fogwhale', 'oldfog'];
  types.forEach((ty, i) => G.queue.push({ t: i * 0.35, type: ty }));
});
await page.evaluate(() => { App.ui.speed = 2; });
await sleep(4200);
await shot('01-battle');
await page.evaluate(() => { LCUI && document.getElementById('b-bell') && !document.getElementById('b-bell').classList.contains('hide') && document.getElementById('b-bell').click(); });
await sleep(450);
await shot('02-battle-bell');
await page.evaluate(() => { const G = App.G; const t = G.towers.find((q) => q.type === 'harpoon'); App.ui.selected = t; });
await sleep(200);
await shot('03-tower-panel');
// 2. capstone chooser
await page.evaluate(() => { LCUI.startRun('night', 6, { quiet: true }); LCUI.closeOverlay(); const G = App.G; G.shells = 2000; App.ui.placing = 'mortar'; LCUI.tryPlace(11, 5); const t = G.towers[0]; LC.upgrade(G, t); App.ui.selected = t; });
await sleep(150);
await page.evaluate(() => document.getElementById('b-up').click());
await shot('04-capstone');
// 3. flotsam
await page.evaluate(() => { LCUI.closeOverlay(); LCUI.startRun('night', 10, { quiet: true }); LCUI.closeOverlay(); const G = App.G; G.shells = 500; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); App.ui.placing = 'net'; LCUI.tryPlace(10, 5); App.ui.placing = 'mortar'; LCUI.tryPlace(12, 5); G.wave = 2; G.phase = 'wave'; G.queue = []; G.enemies = []; });
await sleep(1000);
await shot('05-flotsam');
// 4. village + keeper lens
await page.evaluate(() => { LCUI.closeOverlay(); LCUI.showVillage(); });
await shot('06-village');
await page.evaluate(() => { const m = document.querySelector('#overlay .modal'); const k = document.querySelector('#overlay .kt'); (m.scrollHeight > m.clientHeight ? m : document.getElementById('overlay')).scrollTop = k.offsetTop - 40; });
await shot('07-keeper-lens');
// 5. night select bottom: mode buttons
await page.evaluate(() => { LCUI.closeOverlay(); LCUI.showNights(); });
await sleep(200);
await page.evaluate(() => { document.querySelectorAll('#overlay *').forEach((e) => { if (e.scrollHeight > e.clientHeight + 20) e.scrollTop = e.scrollHeight; }); });
await shot('08-modes');
// 6. menu ability reveal
await page.evaluate(() => { LCUI.closeOverlay(); });
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no page errors');
await browser.close();
