// Battle-board screenshots (landscape 16x8 board) for art review: node tools/art/board-shots.mjs <outdir> [--scale 2] [--w 844 --h 390]
// With no --w/--h it shoots both iPhone landscape sizes: 844x390 (full screen) and 750x342 (Safari).
// One mid-wave shot per map (Harbor, Kelp Cove, Ice Pier) plus Harbor at high tide.
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.resolve(process.argv[2] || path.join(root, 'shots', 'board'));
const si = process.argv.indexOf('--scale'); const scale = si > 0 ? +process.argv[si + 1] : 2;
const ai = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? +process.argv[i + 1] : d; };
const SIZES = process.argv.indexOf('--w') > 0 ? [[ai('--w', 844), ai('--h', 390)]] : [[844, 390], [750, 342]];
const only = process.argv.indexOf('--only') > 0 ? process.argv[process.argv.indexOf('--only') + 1] : null;
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
for (const [VW, VH] of SIZES) {
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: scale, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('file://' + path.join(root, 'dist/lantern-coast.html'));
await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
await sleep(400);
await page.evaluate(() => { const d = LCS.data; d.campaign = d.campaign || {}; d.campaign.won = {}; for (let i = 1; i <= 28; i++) d.campaign.won[i] = 3; LCS.save(); });
const scenes = [['harbor-low', 8, 'low'], ['harbor-high', 8, 'high'], ['kelp', 15, 'low'], ['ice', 22, 'low']];
for (const [name, night, tide] of scenes) {
  if (only && !only.split(',').includes(name)) continue;
  await page.evaluate(([night, tide]) => {
    LCUI.startRun('night', night, { quiet: true }); LCUI.closeOverlay(); LCUI.messagesReset && LCUI.messagesReset();
    const G = App.G; G.shells = 99999; G.lives = 99;
    if (tide === 'high') { G.tide = 'high'; G.tideAnim = 1; }
    const want = ['harpoon', 'net', 'mortar', 'lamppost', 'foghorn', 'bell', 'crabpot', 'kelp', 'harpoon', 'mortar', 'tidemill'];
    const cells = []; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) cells.push([c, r]);
    let k = 0;
    for (const t of want) {
      for (let j = 0; j < cells.length; j++) {
        const [c, r] = cells[(j * 7 + k * 11) % cells.length];
        const ok = LC.canPlace(G, t, c, r); if (ok && ok.ok === false) continue;
        if (LC.place(G, t, c, r)) { k++; break; }
      }
    }
    G.towers.forEach((t, i) => { if (i % 2) LC.upgrade(G, t); });
    LC.startWave(G);
    G.queue = []; ['wisp', 'puff', 'crawler', 'snuffer', 'drifter', 'shellback', 'wisp', 'puff', 'wisp', 'crawler'].forEach((ty, i) => G.queue.push({ t: i * 0.3, type: ty }));
    App.ui.speed = 2;
  }, [night, tide]);
  await page.evaluate(() => { const c = document.querySelectorAll('#shop .card'); for (let i = 6; i < c.length; i++) c[i].remove(); });
  await page.evaluate(() => { const b = document.getElementById('bubble'); if (b) b.style.display = 'none'; });
  await sleep(3600);
  await page.screenshot({ path: path.join(out, name + '-' + VW + 'x' + VH + '.png') }); console.log(name, await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return JSON.stringify({ T: LCR.L.T, cw: r.width, ch: r.height, vw: innerWidth, vh: innerHeight, rail: document.getElementById('bottom').getBoundingClientRect().width }); }));
}
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no page errors');
await ctx.close();
}
await browser.close();
