// Every screen at every size, measured: off screen, under the notch, on top of each other, cut off, hard to read, too small to tap.
//   LC_OUT=/tmp/b node tools/build.mjs ; serve /tmp/b over http ; node tools/critic/layout-check.mjs URL [OUTDIR] [--sizes 640x360,667x375] [--screens a,b]
// Sizes: 640x360, 667x375, 852x393 with a 59 px notch, 960x540, 1280x800. Screens are reached the way tour.mjs reaches them.
// Contrast is read from the pixels behind each line of text (the text is hidden for a second picture); tap size by asking
// what sits 19 px around each button's middle, so hit areas drawn with ::after count. One line per problem, with its sizes.
// Not judged: looks, anything painted on the canvas, pictures. Exit 1 on any problem.
import { createRequire } from 'module';
import fs from 'fs';
import { measure, contrast } from './measure.mjs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf('--' + n); if (i < 0) return null; return argv.splice(i, 2)[1]; };
const SIZES = (flag('sizes') || '640x360,667x375,852x393,960x540,1280x800').split(',');
const SCREENS = (flag('screens') || '').split(',').filter(Boolean);
const [URL_, OUT] = argv;
if (!URL_) { console.log('usage: node tools/critic/layout-check.mjs URL [OUTDIR] [--sizes ...] [--screens ...]'); process.exit(2); }
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const save = (() => {
  const won = {}; for (let i = 1; i <= 27; i++) won[i] = 3;
  const seen = { beam1: true, tideSwept: true, tideSpots: true, tidehint: true, haultip: true, bellHint: true, oldfogPass: true };
  ['wisp', 'puff', 'crawler', 'snuffer', 'fogwhale', 'drifter', 'shellback'].forEach((t) => { seen['pv-' + t] = true; });
  return { pearls: 140, upgrades: { netloft: 1, lamp: 1 }, tutorialDone: true, seen, runs: 27, campaign: { won, log: { enemies: { wisp: true, puff: true, crawler: true, snuffer: true, drifter: true, shellback: true, fogwhale: true }, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true, muted: true, musicOff: true };
})();

const calm = (p) => p.evaluate(() => { LCUI.messagesReset(); LCUI.hideBubble(); App.G.countdown = 999; });
const start = async (p, night) => { await p.evaluate((n) => { LCUI.startRun('night', n); const b = document.getElementById('lo-go'); if (b) b.click(); }, night); await sleep(350); await calm(p); };
// towers of one kind, on the first free spots, at a level
const put = (p, type, level, branch = 0) => p.evaluate(([type, level, branch]) => {
  const G = App.G; G.shells = 9999; App.ui.selected = null;
  for (let r = 3; r < LC.ROWS; r++) for (let c = 5; c < LC.COLS; c++) if (LC.cellAllows(G, type, c, r) && !G.grid[r][c]) { const t = LC.place(G, type, c, r); if (!t) continue; for (let k = 0; k < level; k++) LC.upgrade(G, t, branch); App.ui.selected = t; return true; }
  for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.cellAllows(G, type, c, r) && !G.grid[r][c]) { const t = LC.place(G, type, c, r); for (let k = 0; k < level; k++) LC.upgrade(G, t, branch); App.ui.selected = t; return true; }
  return false;
}, [type, level, branch]);
const finish = async (p, won) => { await p.evaluate((won) => { const G = App.G; G.enemies.length = 0; G.queue.length = 0; G.offer = null; G.wave = won ? G.total : 3; G.lives = won ? 20 : 0; G.phase = won ? 'victory' : 'defeat'; G.rewound = true; if (!won) G.leakBy = { puff: 12, crawler: 8 }; LCUI.showResults(); }, won); await sleep(500); };
// the night with the longest name: where a name can be cut off
const longest = (p) => p.evaluate(() => { let b = 1; for (let n = 1; n < LC.NIGHTS.length; n++) if (n <= 27 && LC.NIGHTS[n].name.length > LC.NIGHTS[b].name.length) b = n; return b; });

const S = [
  ['battle', async (p) => { await start(p, 9); await put(p, 'harpoon', 0); await p.evaluate(() => { App.ui.selected = null; App.G.shells = 9999; }); }],
  ['battle with a tip', async (p) => { await start(p, 4); await p.evaluate(() => LCUI.showBubble('Tap a tower, then Move, to shift it for free. You get 2 moves each time the tide turns.', 'tide')); }],
  ['battle with a tip and a message', async (p) => { await start(p, 4); await p.evaluate(() => { LCUI.showBubble('Towers on wet sand fire slower until the water goes out. Grass stays dry.', 'tide'); LCUI.toast('You can\'t build there. Tap one of the glowing lights.', 'warn', 30000); }); await sleep(200); }], // held up long: a message that leaves between the two pictures moves the tip, and its words are then measured against the sea
  // a tower low on the board puts its panel at the top, where the tip is
  ['tower panel over a tip', async (p) => { await start(p, 4); await p.evaluate(() => { LCUI.showBubble('Towers on wet sand fire slower until the water goes out. Grass stays dry.', 'tide'); App.G.shells = 400; for (let r = LC.ROWS - 1; r > 0; r--) for (let c = 4; c < LC.COLS - 3; c++) if (LC.cellAllows(App.G, 'harpoon', c, r)) { App.ui.selected = LC.place(App.G, 'harpoon', c, r); return; } }); await sleep(400); }],
  // banners up together: what a tap says while a tip is showing, and a long line with the held cards, fog chips and a big word
  ['star line over a tip', async (p) => { await start(p, 4); await p.evaluate(() => { App.G.wave = 1; LCUI.showBubble('Towers on wet sand fire slower until the water goes out. Grass stays dry.', 'tide'); }); await sleep(300); await p.click('#pvstar'); }],
  ['banners over the top row', async (p) => { await start(p, 12); await p.evaluate(() => { const G = App.G; G.wave = 3; G.held = [{ id: 'lampoil' }, { id: 'tar' }, { id: 'fuse' }]; LCUI.toast('The tide goes out after the next wave. The dotted line shows the new route the fog will take.', 'tide', 9000); }); await sleep(400); await p.evaluate(() => LCUI.big('Only one left!')); }],
  ['banner over a tip', async (p) => { await start(p, 12); await p.evaluate(() => { App.G.wave = 3; LCUI.showBubble('Towers on wet sand fire slower until the water goes out. Grass stays dry.', 'tide'); }); await sleep(400); await p.evaluate(() => { LCUI.big('A fog bank rolls in'); setInterval(() => document.body.classList.add('bigon'), 30); }); }], // the tip stays stepped down: moving back between the two pictures, its words were measured against the sea
  ['build ring', async (p) => { await start(p, 12); await p.evaluate(() => { App.G.shells = 400; for (let r = 3; r < LC.ROWS; r++) for (let c = 6; c < LC.COLS; c++) if (LC.TOWER_ORDER.some((t) => LC.hasTower(App.G, t) && LC.cellAllows(App.G, t, c, r))) { LCUI.openRing(c, r); return; } }); }],
  ...['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'].map((t) => ['tower panel ' + t, async (p) => { await start(p, 12); await p.evaluate((t) => { if (App.G.towerSet.indexOf(t) < 0) App.G.towerSet.push(t); }, t); await put(p, t, 1); }]),
  ...['tidemill', 'kelp', 'crabpot'].map((t) => ['tower panel ' + t, async (p) => { await start(p, 12); await p.evaluate((t) => { App.G.towerSet.push(t); }, t); await put(p, t, 1); }]),
  ['upgrade choice', async (p) => { await start(p, 12); await put(p, 'foghorn', 1); await p.evaluate(() => { const t = App.ui.selected; App.ui.selected = null; LCUI.showBranch(t); }); }],
  ['washed ashore', async (p) => { await start(p, 12); await p.evaluate(() => { App.G.offer = { cards: [{ id: 'driftwood' }, { id: 'bellmetal' }, { id: 'thick' }] }; LCUI.showOffer(); }); }],
  ['tower pick', async (p) => { await p.evaluate(() => LCUI.startRun('night', 24)); }],
  ['pause menu', async (p) => { await start(p, await longest(p)); await p.click('#b-pause'); }],
  ['settings', async (p) => { await start(p, 8); await p.click('#b-pause'); await sleep(400); await p.click('#o-set'); }],
  ['save code', async (p) => { await p.evaluate(() => LCUI.showSaveCode(() => {})); }],
  ['log', async (p) => { await p.evaluate(() => LCUI.showLog(() => {})); }],
  ['village', async (p) => { await p.evaluate(() => LCUI.showVillage(() => {})); await sleep(600); }],
  ['village card', async (p) => { await p.evaluate(() => LCUI.showVillage(() => {})); await sleep(700); await p.evaluate(() => document.querySelector('.vs[data-spot="chapel"]').click()); }],
  ['map', async (p) => { await p.evaluate(() => LCUI.showNights()); await sleep(700); }],
  ['victory', async (p) => { await start(p, await longest(p)); await finish(p, true); }],
  ['defeat', async (p) => { await start(p, await longest(p)); await finish(p, false); }]
];


const found = new Map();
const add = (screen, kind, text, size) => { const k = screen + '|' + kind + '|' + text.replace(/\d+x\d+ px|contrast [\d.]+:1/, ''); let f = found.get(k); if (!f) found.set(k, (f = { screen, kind, text, sizes: [] })); if (!f.sizes.includes(size)) f.sizes.push(size); };
const t0 = Date.now();
const browser = await playwright.chromium.launch();
async function oneSize(size) {
  const [W, H] = size.split('x').map(Number), notch = W === 852 ? 59 : 0, phone = W < 1000;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: phone, isMobile: phone, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.addInitScript(([save, notch]) => { if (notch) window.__lcInsets = { t: 0, r: notch, b: 21, l: notch }; localStorage.setItem('lantern-coast-v1', JSON.stringify(save)); localStorage.removeItem('lantern-coast-night-v1'); }, [save, notch]); // each screen starts clean: no night kept from the screen before
  const page = await ctx.newPage(); page.setDefaultTimeout(5000);
  const list = S.filter(([n]) => !SCREENS.length || SCREENS.includes(n));
  for (const [screen, go] of list) {
    try {
      await page.goto(URL_); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 }); await page.waitForFunction(() => { const b = document.getElementById('boot'); return !b || getComputedStyle(b).display === 'none'; }, null, { timeout: 15000 }); await sleep(150); // the opening scene has gone
      await go(page); await sleep(650);
      await page.evaluate(() => { App.G.countdown = 999; App.G.countdownOn = false; if (LCUI.settle) LCUI.settle(); });
      const m = await page.evaluate(measure, notch);
      for (const [k, t] of m.out) add(screen, k, t, size);
      if (OUT) await page.screenshot({ path: OUT + '/' + size + '-' + screen.replace(/ /g, '-') + '.png' });
      await page.addStyleTag({ content: '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; -webkit-text-stroke: 0 !important; caret-color: transparent !important; transition: none !important; }' });
      await sleep(80);
      const png = (await page.screenshot()).toString('base64');
      for (const [k, t] of await page.evaluate(contrast, [png, m.lines])) add(screen, k, t, size);
    } catch (e) { add(screen, 'could not check', e.message.split('\n')[0], size); }
  }
  await ctx.close();
}
const queue = SIZES.slice();
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await oneSize(queue.shift()); }));
await browser.close();
for (const f of [...found.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.screen.localeCompare(b.screen) || a.text.localeCompare(b.text))) console.log('FAIL [' + f.screen + '] ' + f.kind + ': ' + f.text + '  (' + f.sizes.sort().join(', ') + ')');
console.log((found.size ? found.size + ' layout problems' : 'layout check: clean') + ' (' + SIZES.length + ' sizes, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)');
process.exit(found.size ? 1 : 0);
