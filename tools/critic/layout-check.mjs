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
const SIZES = (flag('sizes') || '640x360,640x360+47,667x375,667x375+59,852x393,960x540,1280x800').split(',');
const SCREENS = (flag('screens') || '').split(',').filter(Boolean);
const [URL_, OUT] = argv;
if (!URL_) { console.log('usage: node tools/critic/layout-check.mjs URL [OUTDIR] [--sizes ...] [--screens ...]'); process.exit(2); }
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const MIN_TEXT = Number(process.env.LC_MIN_TEXT || 0); // LC_MIN_TEXT=11 for the CrazyGames edition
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
  ['battle with a tip', async (p) => { await start(p, 4); await p.evaluate(() => LCUI.showBubble('Tap a tower, then Move, to shift it for free. You get 2 moves each time the tide turns.', 'layout')); }],
  ['battle with a tip and a message', async (p) => { await start(p, 4); await p.evaluate(() => { LCUI.showBubble('Towers on wet sand fire slower until the water goes out. Grass stays dry.', 'layout'); const st = window.setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms === 1600 ? 30000 : ms, ...a); LCUI.toast('You can\'t build there. Tap one of the glowing lights.', 'warn', 1600); window.setTimeout = st; if (!document.querySelector('#tops .pill.warn') || !document.getElementById('bubble').classList.contains('show')) throw new Error('no message beside the tip'); }); await sleep(200); }], // a short reply shows at once beside a tip (a longer one waits its turn), held up long: a message that leaves between the two pictures moves the tip, and its words are then measured against the sea
  // a tower low on the board puts its panel at the top, where the tip is
  ['tower panel over a tip', async (p) => { await start(p, 4); await p.evaluate(() => { LCUI.showBubble('Towers on wet sand fire slower until the water goes out. Grass stays dry.', 'layout'); App.G.shells = 400; for (let r = LC.ROWS - 1; r > 0; r--) for (let c = 4; c < LC.COLS - 3; c++) if (LC.cellAllows(App.G, 'harpoon', c, r)) { App.ui.selected = LC.place(App.G, 'harpoon', c, r); return; } }); await sleep(400); }],
  // banners up together: what a tap says while a tip is showing, and a long line with the held cards, fog chips and a big word
  ['star line over a tip', async (p) => { await start(p, 4); await p.evaluate(() => { App.G.wave = 1; LCUI.showBubble('Towers on wet sand fire slower until the water goes out. Grass stays dry.', 'layout'); }); await sleep(300); await p.click('#pvstar'); }],
  ['banners over the top row', async (p) => { await start(p, 12); await p.evaluate(() => { const G = App.G; G.wave = 3; G.held = [{ id: 'lampoil' }, { id: 'tar' }, { id: 'fuse' }]; LCUI.toast('The tide goes out after the next wave. The dotted line shows the new route the fog will take.', 'tide', 9000); }); await sleep(400); await p.evaluate(() => LCUI.big('Only one left!')); }],
  ['banner over a tip', async (p) => { await start(p, 12); await p.evaluate(() => { App.G.wave = 3; LCUI.showBubble('Towers on wet sand fire slower until the water goes out. Grass stays dry.', 'layout'); }); await sleep(400); await p.evaluate(() => { LCUI.big('A fog bank rolls in'); setInterval(() => document.body.classList.add('bigon'), 30); }); }], // the tip stays stepped down: moving back between the two pictures, its words were measured against the sea
  ['build ring', async (p) => { await start(p, 12); await p.evaluate(() => { App.G.shells = 400; for (let r = 3; r < LC.ROWS; r++) for (let c = 6; c < LC.COLS; c++) if (LC.TOWER_ORDER.some((t) => LC.hasTower(App.G, t) && LC.cellAllows(App.G, t, c, r))) { LCUI.openRing(c, r); return; } }); }],
  ...['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'].map((t) => ['tower panel ' + t, async (p) => { await start(p, 12); await p.evaluate((t) => { if (App.G.towerSet.indexOf(t) < 0) App.G.towerSet.push(t); }, t); await put(p, t, 1); }]),
  ...['tidemill', 'kelp', 'crabpot'].map((t) => ['tower panel ' + t, async (p) => { await start(p, 12); await p.evaluate((t) => { App.G.towerSet.push(t); }, t); await put(p, t, 1); }]),
  ['upgrade choice', async (p) => { await start(p, 12); await put(p, 'foghorn', 1); await p.evaluate(() => { const t = App.ui.selected; App.ui.selected = null; LCUI.showBranch(t); }); }],
  ['washed ashore', async (p) => { await start(p, 12); await p.evaluate(() => { App.G.offer = { cards: [{ id: 'driftwood' }, { id: 'bellmetal' }, { id: 'thick' }] }; LCUI.showOffer(); }); }],
  ['washed ashore long', async (p) => { await start(p, 12); await p.evaluate(() => { App.G.offer = { cards: [{ id: 'fuse' }, { id: 'lamps' }, { id: 'swift' }] }; LCUI.showOffer(); }); }],
  ['final upgrade', async (p) => { await start(p, 12); await put(p, 'foghorn', 1); await p.evaluate(() => { const t = App.ui.selected; App.ui.selected = null; App.G.shells = 999; LCUI.showBranch(t); }); }],
  ['tower pick', async (p) => { await p.evaluate(() => LCUI.startRun('night', 24)); }],
  ['uncharted tower pick', async (p) => { await p.evaluate(() => { App.coast = 1234; LCUI.startRun('uncharted', 0); }); }],
  // a night kept waiting: the map card says Resume, and the Village says when its changes start
  ['map with a held night', async (p) => { await start(p, 12); await put(p, 'harpoon', 0); await p.evaluate(() => { App.ui.selected = null; }); await p.click('#b-pause'); await sleep(500); await p.click('#o-nights'); await sleep(900); if (!(await p.$('#ns-over'))) throw new Error('the card does not say Resume'); }],
  ['village with a held night', async (p) => { await start(p, 12); await put(p, 'harpoon', 0); await p.evaluate(() => { App.ui.selected = null; }); await p.click('#b-pause'); await sleep(500); await p.click('#o-vil'); await sleep(800); if (!(await p.$('.vg-tt em'))) throw new Error('the header does not say when changes start'); }],
  ['lighthouse with a held night', async (p) => { await start(p, 12); await put(p, 'harpoon', 0); await p.evaluate(() => { App.ui.selected = null; }); await p.click('#b-pause'); await sleep(500); await p.click('#o-vil'); await sleep(800); await p.evaluate(() => document.querySelector('.vs[data-spot="light"]').click()); await sleep(500); if (!(await p.$('.vg-panel .vp-later'))) throw new Error('the panel does not say when changes start'); }],
  ['moving a tower', async (p) => { await start(p, 4); await p.evaluate(() => { App.G.shells = 400; }); await put(p, 'harpoon', 1); await p.evaluate(() => { App.G.haul = 1; App.G.tideTurns = 1; App.G.phase = 'prep'; document.querySelectorAll('.pill').forEach((e) => e.remove()); LCUI.messagesReset(); }); await sleep(600); await p.click('#b-haul'); await sleep(300); }],
  ['uncharted find', async (p) => { await p.evaluate(() => { LCUI.startRun('uncharted', 0, { seed: 1234, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); }); await sleep(900); await p.evaluate(() => { document.querySelectorAll('.pill').forEach((e) => e.remove()); LCUI.messagesReset(); LCUI.hideBubble(); App.G.offer = { un: true, cards: [{ id: 'fusep' }, { id: 'chain' }, { id: 'sealegs' }] }; LCUI.unchartedFinds(); }); await sleep(900); }],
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


// The night card must leave every lantern number and coast arrow bare. The "map" screen above has every
// night won, which gives the shortest cards, so this one walks the longer ones: the next night's story, its
// challenge and its reward, at several places along all three coasts.
const WINS = [1, 2, 3, 4, 8, 12, 14, 20, 22, 27];
const nightCards = (page) => page.evaluate(async () => {
  const wait = (m) => new Promise((r) => setTimeout(r, m)), bad = [], on = () => +document.querySelector('.ns-coast.on').dataset.c;
  for (let c = 0; c < 3; c++) {
    for (let k = 0; k < 4 && on() !== c; k++) { const a = document.querySelector(on() > c ? '.ns-arrow.prev' : '.ns-arrow.nxt'); if (!a || a.hidden) break; a.click(); await wait(800); }
    if (on() !== c) continue;
    for (const l of document.querySelectorAll('.ns-coast.on .nc')) {
      if (!l.classList.contains('sel')) { l.click(); await wait(30); } // a second tap on the chosen night would play it
      const card = document.getElementById('ns-card').getBoundingClientRect();
      for (const e of document.querySelectorAll('.ns-coast.on .nc .node b, .ns-arrow:not([hidden])')) {
        const q = e.getBoundingClientRect();
        if (q.width > 1 && Math.min(q.right, card.right) - Math.max(q.left, card.left) > 1 && Math.min(q.bottom, card.bottom) - Math.max(q.top, card.top) > 1) bad.push(['card over the map', 'the card for Night ' + l.dataset.n + ' covers ' + (e.tagName === 'B' ? 'lantern ' + e.textContent.trim() : 'a coast arrow')]);
      }
    }
  }
  return bad;
});

const found = new Map();
const add = (screen, kind, text, size) => { const k = screen + '|' + kind + '|' + text.replace(/\d+x\d+ px|contrast [\d.]+:1/, ''); let f = found.get(k); if (!f) found.set(k, (f = { screen, kind, text, sizes: [] })); if (!f.sizes.includes(size)) f.sizes.push(size); };
const t0 = Date.now();
const browser = await playwright.chromium.launch();
// A busy machine can miss a page load ("Timeout 5000ms", "interrupted by another navigation"), which says nothing about the
// game: the load gets a long limit and one more try on a fresh page. A screen that fails twice is still a finding.
async function fresh(ctx, old, timeout, url, ready) {
  for (let go = 0; ; go++) {
    if (old) await old.close().catch(() => {});
    old = await ctx.newPage(); old.setDefaultTimeout(timeout);
    try { await old.goto(url, { timeout: 30000 }); await ready(old); return old; }
    catch (e) { if (go) { await old.close().catch(() => {}); throw e; } }
  }
}
async function oneSize(size) {
  const [W, H] = size.split('+')[0].split('x').map(Number), notch = +size.split('+')[1] || (W === 852 ? 59 : 0), phone = W < 1000; // 667x375+59: a 59 px inset each side
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: phone, isMobile: phone, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.addInitScript(([save, notch]) => { if (notch) window.__lcInsets = { t: 0, r: notch, b: 21, l: notch }; localStorage.setItem('lantern-coast-v1', JSON.stringify(save)); localStorage.removeItem('lantern-coast-night-v1'); }, [save, notch]); // each screen starts clean: no night kept from the screen before
  let page = null;
  const list = S.filter(([n]) => !SCREENS.length || SCREENS.includes(n));
  for (const [screen, go] of list) {
    try {
      const booted = async (p) => { await p.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 }); await p.waitForFunction(() => { const b = document.getElementById('boot'); return !b || getComputedStyle(b).display === 'none'; }, null, { timeout: 15000 }); };
      // the same page from screen to screen, as before; only a load that fails gets a fresh one
      try { if (!page) throw new Error('no page yet'); await page.goto(URL_, { timeout: 30000 }); await booted(page); }
      catch (e) { const old = page; page = null; page = await fresh(ctx, old, 5000, URL_, booted); }
      await sleep(150); // the opening scene has gone
      await go(page); await sleep(650);
      await page.evaluate(() => { App.G.countdown = 999; App.G.countdownOn = false; if (LCUI.settle) LCUI.settle(); });
      const m = await page.evaluate(measure, notch);
      for (const [k, t] of m.out) add(screen, k, t, size);
      if (MIN_TEXT) for (const L of m.lines) if (L.size < MIN_TEXT) add(screen, 'small text', '"' + L.t + '" is ' + L.size + ' px (needs ' + MIN_TEXT + ')', size);
      if (OUT) await page.screenshot({ path: OUT + '/' + size + '-' + screen.replace(/ /g, '-') + '.png' });
      await page.addStyleTag({ content: '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; -webkit-text-stroke: 0 !important; caret-color: transparent !important; transition: none !important; }' });
      await sleep(80);
      const png = (await page.screenshot()).toString('base64');
      for (const [k, t] of await page.evaluate(contrast, [png, m.lines])) add(screen, k, t, size);
    } catch (e) { add(screen, 'could not check', e.message.split('\n')[0], size); }
  }
  await ctx.close();
  if ((SCREENS.length && !SCREENS.includes('night cards'))) return;
  for (const n of WINS) {
    const c = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: phone, isMobile: phone, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const won = {}; for (let i = 1; i <= n; i++) won[i] = 2;
    await c.addInitScript(([save, notch]) => { if (notch) window.__lcInsets = { t: 0, r: notch, b: 21, l: notch }; localStorage.setItem('lantern-coast-v1', JSON.stringify(save)); }, [Object.assign({}, save, { seen: Object.assign({ uncharted: 1, unchartedLine: 1 }, save.seen), campaign: Object.assign({}, save.campaign, { won }) }), notch]);
    try {
      const p = await fresh(c, null, 8000, URL_, (p) => p.waitForSelector('.ns-coast.on .nc', { timeout: 30000 })); await sleep(700);
      for (const [k, t] of await nightCards(p)) add('night cards', k, t, size);
    } catch (e) { add('night cards', 'could not check', 'after ' + n + ' wins: ' + e.message.split('\n')[0], size); }
    await c.close();
  }
}
const queue = SIZES.slice();
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await oneSize(queue.shift()); }));
await browser.close();
for (const f of [...found.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.screen.localeCompare(b.screen) || a.text.localeCompare(b.text))) console.log('FAIL [' + f.screen + '] ' + f.kind + ': ' + f.text + '  (' + f.sizes.sort().join(', ') + ')');
console.log((found.size ? found.size + ' layout problems' : 'layout check: clean') + ' (' + SIZES.length + ' sizes, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)');
process.exit(found.size ? 1 : 0);
