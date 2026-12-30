// The free itch.io edition, the one strangers play. Every other daily tool looks at the full game only.
//   LC_EDITION=demo LC_TARGET=itch LC_CODE_SALT=test-salt LC_BUY_URL=https://x.itch.io/y LC_OUT=/tmp/demo node tools/build.mjs
//   serve /tmp/demo ; node tools/critic/demo-check.mjs URL_OF_DEMO [OUTDIR] [--full URL_OF_PAID_BUILD] [--salt test-salt] [--sizes 640x360,...]
// With real taps, at each size: win Night 4, what you won, the map, Night 5's card, the full-game card in all its states,
// on into Uncharted Coast; Settings; the cards after a replayed and a lost Night 4; a restored save with every night won.
// Each screen is measured (measure.mjs: labels wider than their button, tap size, overlap, off screen, contrast).
// Once: nights 5 to 28, Storm Tide and Endless cannot be started by any route, and what the card says about the download
// is true (with --full: a save code made here restores there, every night starts, and it runs with the network off).
// Neither edition asks another company for anything, and both draw their own typefaces (fonts.mjs).
// 960x540 runs inside a frame on another origin, as itch.io shows it. Exit 1 on any problem.
import { createRequire } from 'module';
import fs from 'fs';
import http from 'http';
import { execFileSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { measure, contrast } from './measure.mjs';
import { fontProblems } from './fonts.mjs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv.splice(i, 2)[1]; };
const SIZES = flag('sizes', '640x360,667x375,734x343,852x393,960x540,1280x800').split(',');
const FULL = flag('full', ''), SALT = flag('salt', process.env.LC_CODE_SALT || 'test-salt');
const [DEMO, OUT] = argv;
if (!DEMO) { console.log('usage: node tools/critic/demo-check.mjs URL_OF_DEMO [OUTDIR] [--full URL] [--salt S] [--sizes ...]'); process.exit(2); }
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const found = new Map();
const add = (screen, kind, text, size) => { const k = screen + '|' + kind + '|' + text.replace(/\d+x\d+ px|contrast [\d.]+:1|\d+ px of words in \d+ px/, ''); let f = found.get(k); if (!f) found.set(k, (f = { screen, kind, text, sizes: [] })); if (!f.sizes.includes(size)) f.sizes.push(size); };
const want = (ok, screen, text, size) => { if (!ok) add(screen, 'wrong', text, size); return ok; };

const SEEN = { uncharted: 1, unchartedLine: 1, cast: true, beam1: true, tideSwept: true, tideSpots: true, tidehint: true, haultip: true, bellHint: true };
const saveWith = (won, extra) => Object.assign({ pearls: 40, runs: 6, tutorialDone: true, seen: SEEN, campaign: { won, log: { enemies: {}, towers: {} }, v: 1 }, v: 2, analyticsOff: true, muted: true, musicOff: true }, extra);
const upTo = (n) => { const w = {}; for (let i = 1; i <= n; i++) w[i] = i === 1 ? 3 : 2; return w; };

// the page another origin's frame sits in (itch.io shows the free game this way)
const framer = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<!doctype html><body style="margin:0;background:#222"><iframe src="' + DEMO + '" allow="fullscreen" style="display:block;border:0;width:960px;height:540px"></iframe>'); });
await new Promise((r) => framer.listen(0, '127.0.0.1', r));
const browser = await playwright.chromium.launch();

// a fresh visitor with this save; `f` is the game's frame (the page itself unless framed)
async function open(size, save, url = DEMO) {
  const [W, H] = size.split('x').map(Number), notch = W === 852 ? 59 : 0, phone = W < 940, framed = W === 960 && url === DEMO;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: phone, isMobile: phone, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript(([save, notch]) => {
    if (notch) window.__lcInsets = { t: 0, r: notch, b: 21, l: notch };
    window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; };
    if (save && !localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(save)); // a fresh browser only, never a reload
  }, [save, notch]);
  let page = null, f = null, s = null;
  const errors = [];
  const ready = async () => { await f.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 }); await f.waitForFunction(() => { const b = document.getElementById('boot'); return !b || getComputedStyle(b).display === 'none'; }, null, { timeout: 20000 }); await sleep(250); };
  // A busy machine can miss a page load, which says nothing about the game: the load gets a long limit and one more try on a
  // fresh page (the save stays with the browser context). A page that fails twice is still a finding.
  const load = async () => {
    for (let go = 0; ; go++) {
      if (page) await page.close().catch(() => {});
      page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => errors.push(e.message));
      try {
        await page.goto(framed ? 'http://localhost:' + framer.address().port + '/' : url, { timeout: 30000 });
        f = framed ? await (await page.waitForSelector('iframe')).contentFrame() : page.mainFrame();
        await ready(); if (s) { s.page = page; s.f = f; }
        return;
      } catch (e) { if (go) throw e; }
    }
  };
  await load();
  s = {
    page, f, size, notch, errors, ready,
    async reload() { try { await page.reload({ timeout: 30000 }); await ready(); } catch (e) { await load(); } },
    // a real tap or click on what is there; a screen that isn't ready for it in time is a finding
    async tap(sel) { await f.waitForSelector(sel, { state: 'visible' }); if (phone) await f.tap(sel); else await f.click(sel); await sleep(650); },
    has: (sel) => f.$(sel).then(async (e) => !!e && e.isVisible()),
    text: (sel) => f.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => ''),
    async look(screen) {
      await sleep(350);
      await f.evaluate(() => { App.G.countdown = 999; App.G.countdownOn = false; if (LCUI.settle) LCUI.settle(); });
      const m = await f.evaluate(measure, notch);
      for (const [k, t] of m.out) add(screen, k, t, size);
      if (OUT) await page.screenshot({ path: OUT + '/' + size + '-' + screen.replace(/ /g, '-') + '.png' });
      const veil = await f.addStyleTag({ content: '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; -webkit-text-stroke: 0 !important; caret-color: transparent !important; transition: none !important; }' });
      await sleep(80);
      const png = (await page.screenshot({ scale: 'css' })).toString('base64');
      for (const [k, t] of await f.evaluate(contrast, [png, m.lines])) add(screen, k, t, size);
      await veil.evaluate((e) => e.remove());
    },
    async close() { for (const e of errors) add('page', 'error', e, size); await ctx.close(); }
  };
  return s;
}
// the last wave with no fog left: the game itself then ends the night, with its scene, cards and pay
const winNow = (s) => s.f.evaluate(() => { const G = App.G; G.wave = G.total; G.phase = 'wave'; G.queue.length = 0; G.enemies.length = 0; G.offer = null; });
async function toResults(s) {
  for (let i = 0; i < 60; i++) {
    if (await s.has('.modal.res')) return true;
    for (const sel of ['#bt-on', '.cine-pass']) if (await s.has(sel)) { await sleep(500); await s.tap(sel).catch(() => {}); }
    await sleep(300);
  }
  return false;
}
async function toMapCard(s) { // the map plays the win before its card can be tapped
  await s.f.waitForFunction(() => { const b = document.getElementById('ns-play'), m = LCUI.mapScene; return b && !(m && m.active) && !document.querySelector('.ns.mx, .vl.on:not(.gone)'); }, null, { timeout: 25000 });
  await sleep(600);
}

async function walk(size) {
  let s, step = 'start';
  const at = (x) => (step = x);
  try {
    // ---- the real path: win Night 4, and on to the card ----
    at('night 4'); s = await open(size, saveWith(upTo(3)));
    await toMapCard(s); want(/Play/.test(await s.text('#ns-play')), 'map', 'Night 4 does not say Play', size);
    await s.tap('#ns-play');
    await s.f.waitForFunction(() => App.G.night === 4 && !document.querySelector('#overlay.show'));
    await winNow(s);
    at('results'); want(await toResults(s), 'results', 'Night 4 never reached its results card', size);
    await s.look('results first win');
    await s.tap('#o-next');
    at('what you won'); await s.f.waitForSelector('#rv-go'); await sleep(1200); await s.look('what you won');
    const bell = await s.text('.rv-coast'); want(bell === 'Ring it on Uncharted Coast now. The story has it from Night 5, in the full game.', 'what you won', 'the Storm Bell card does not say where it rings: "' + bell + '"', size);
    const go = await s.text('#rv-go'); want(go === 'Back to the map', 'what you won', 'the button says "' + go + '", not where it goes', size);
    await s.tap('#rv-go');
    at('map'); await toMapCard(s); await s.look('map night 5');
    const card = await s.text('#ns-play'); want(card === 'Full game', 'map', 'Night 5\'s button says "' + card + '"', size);
    await s.tap('#ns-play');
    at('full game card'); want(await s.has('.modal.wall'), 'card', 'the map button does not open the full-game card', size);
    await sleep(400); await s.look('card');
    // ---- on into the free coast ----
    at('into uncharted'); await s.tap('#gt-free');
    want(await s.has('.modal.un-in'), 'card', 'Play Uncharted Coast does not open its card', size);
    await s.look('uncharted card');
    await s.tap('#un-new');
    await s.f.waitForFunction(() => App.G.un && !document.querySelector('#overlay.show'), null, { timeout: 30000 }).catch(() => add('uncharted', 'wrong', 'Sail to a new coast did not start one', size));
    await s.close();

    // ---- every state of the card, from the map ----
    at('card states'); s = await open(size, saveWith(upTo(4)));
    await toMapCard(s); await s.tap('#ns-play');
    await s.tap('#gt-buy');
    want((await s.f.evaluate(() => window.__opened.length)) === 1, 'card', 'the buy button opened nothing', size);
    await s.look('card after buy');
    await s.tap('#gt-have'); await s.look('card code');
    const golds = await s.f.$$eval('.wall button.btn:not(.alt)', (l) => l.filter((b) => b.offsetParent).length);
    want(golds === 1, 'card code', golds + ' gold buttons at once', size);
    await s.tap('#gt-go'); await s.look('card empty code');
    want(/Type your unlock code first/.test(await s.text('#gt-msg')), 'card', 'an empty code is not asked for', size);
    await s.f.fill('#gt-in', 'LANT-1234'); await s.tap('#gt-go'); want(/too short/.test(await s.text('#gt-msg')), 'card', 'a short code is not called short', size);
    await s.f.fill('#gt-in', 'LANT-AAAA-BBBB-CCCC'); await s.tap('#gt-go'); await s.look('card wrong code');
    want(/isn.t a code/.test(await s.text('#gt-msg')), 'card', 'a wrong code is not refused', size);
    await s.tap('#gt-cancel'); want(await s.has('#gt-buy'), 'card', 'Cancel does not bring the buttons back', size);
    await s.tap('#gt-back'); await s.f.waitForSelector('#ns-play');
    // ---- Settings ----
    at('settings'); await s.tap('#ns-set'); await s.look('settings');
    await s.tap('#o-full'); await s.look('card from settings');
    await s.tap('#gt-have');
    const code = execFileSync('node', [path.join(root, 'tools/make-codes.mjs'), '1'], { env: { ...process.env, LC_CODE_SALT: SALT } }).toString().trim();
    await s.f.fill('#gt-in', code.toLowerCase().replace(/-/g, ' ')); await s.tap('#gt-go'); await s.look('card right code');
    await sleep(1800); want(await s.f.evaluate(() => LCE.owned()), 'card', 'a good code from before does not unlock', size);
    await s.close();

    // ---- Night 4 again, won and lost ----
    at('replay'); s = await open(size, saveWith(upTo(4)));
    await toMapCard(s);
    await s.f.evaluate(() => LCUI.startRun('night', 4)); await sleep(500); await winNow(s);
    want(await toResults(s), 'results', 'no results card on a replay', size);
    await s.look('results replay');
    await s.tap('#o-next'); want(await s.has('.modal.wall'), 'results replay', 'the gold button does not open the full-game card', size);
    await s.close();
    at('defeat'); s = await open(size, saveWith(upTo(3)));
    await toMapCard(s);
    await s.f.evaluate(() => LCUI.startRun('night', 4)); await sleep(500);
    await s.f.evaluate(() => { const G = App.G; G.enemies.length = 0; G.queue.length = 0; G.wave = 3; G.lives = 0; G.phase = 'defeat'; G.rewound = true; G.leakBy = { puff: 12 }; LCUI.messagesReset(); document.querySelectorAll('#tops .pill').forEach((p) => p.remove()); LCUI.showResults(); });
    await s.look('defeat');
    const goal = await s.text('.modal.res .goal'); want(!/Win Night 4 to unlock/.test(goal), 'defeat', 'promises Night 5 for winning: "' + goal + '"', size);
    await s.close();

    // ---- before Night 4 is won the card has no coast to offer; and a restored save with every night won ----
    at('early'); s = await open(size, saveWith(upTo(2)));
    await toMapCard(s); await s.tap('#ns-set'); await s.tap('#o-full'); await s.look('card early');
    want(/Play the free nights/.test(await s.text('#gt-free')), 'card early', 'offers Uncharted Coast before it is open', size);
    await s.tap('#gt-free'); want(await s.has('#ns-play'), 'card early', 'its second button does not reach the map', size);
    await s.close();
    at('every coast'); s = await open(size, saveWith(upTo(27)));
    await toMapCard(s);
    for (let c = 2; c >= 0; c--) {
      await s.f.waitForSelector('#ns-card .cd-t');
      await s.look('map coast ' + (c + 1));
      if (c) await s.tap('.ns-arrow.prev');
    }
    await s.close();
    at('locked card'); s = await open(size, saveWith(upTo(4)));
    await toMapCard(s); await s.f.evaluate(() => document.querySelector('.nc[data-n="6"]').click()); await sleep(300);
    await s.look('map night 6');
    const lock = await s.text('#ns-card .cd-go'); want(lock === 'In the full game', 'map night 6', 'says "' + lock + '"', size);
    await s.close();
  } catch (e) { add(step, 'could not check', e.message.split('\n')[0], size); if (s) { if (OUT) await s.page.screenshot({ path: OUT + '/' + size + '-failed.png' }).catch(() => {}); await s.close().catch(() => {}); } }
}

// ---------- nights 5-28, Storm Tide and Endless: no way in ----------
async function locked() {
  const size = '844x390';
  let s = await open(size, saveWith(upTo(28), { stormWins: 1, stormWon: { 12: 1 } }));
  const leaked = () => s.f.evaluate(() => { const G = App.G; return !G.un && !LCUI.mapScene?.active && (G.night > 4 || G.storm || G.endless) && !document.querySelector('.ns') ? 'night ' + G.night + (G.storm ? ' storm' : '') + (G.endless ? ' endless' : '') : ''; });
  const ran = () => s.f.evaluate(() => (!App.G.un && (App.G.night > 4 || App.G.storm || App.G.endless)) ? 'night ' + App.G.night + (App.G.storm ? ' storm' : '') + (App.G.endless ? ' endless' : '') : '');
  want(!(await ran()), 'locks', 'the board behind the map is ' + (await ran()), size);
  const bad = await s.f.evaluate(() => {
    const out = [], run = (what, fn) => { fn(); const G = App.G; if (!G.un && (G.night > 4 || G.storm || G.endless)) out.push(what); };
    for (let n = 1; n < LC.NIGHTS.length; n++) {
      if (n > 4) { run('startRun night ' + n, () => LCUI.startRun('night', n)); run('loadout night ' + n, () => LCUI.startRun('night', n, { loadout: ['harpoon'] })); run('sailTo ' + n, () => LCUI.sailTo(n)); }
      run('startRun storm ' + n, () => LCUI.startRun('storm', n));
    }
    run('endless', () => LCUI.startRun('endless')); run('normal', () => LCUI.startRun('normal'));
    return out;
  });
  for (const b of bad) add('locks', 'wrong', b + ' starts in the free version', size);
  // every button on the map that starts something, twice over
  await s.f.evaluate(() => LCUI.showNights()); await sleep(600);
  const taps = await s.f.evaluate(async () => {
    const out = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const check = (what) => { const G = App.G; if (!G.un && (G.night > 4 || G.storm || G.endless)) out.push(what); };
    const map = async () => { if (!document.querySelector('.ns')) { LCUI.showNights(); await wait(50); } };
    for (let n = 5; n < LC.NIGHTS.length; n++) {
      for (const sel of ['#ns-play', '#ns-card .stm[data-n]']) {
        await map(); document.querySelector('.nc[data-n="' + n + '"]').click(); await map();
        const b = document.querySelector(sel); if (b) { b.click(); check(sel + ' on night ' + n); }
      }
      await map(); const l = document.querySelector('.nc[data-n="' + n + '"]'); l.click(); l.click(); check('two taps on lantern ' + n);
    }
    for (const id of ['#m-storm', '#m-endless']) { await map(); document.querySelector(id).click(); check(id); }
    return out;
  });
  for (const b of taps) add('locks', 'wrong', b + ' starts in the free version', size);
  want(!(await leaked()), 'locks', 'a locked run is on the board: ' + (await leaked()), size);
  await s.close();
  // a night kept from before (a code since removed, or a save moved over) is not resumed
  s = await open(size, saveWith(upTo(11)));
  const code = execFileSync('node', [path.join(root, 'tools/make-codes.mjs'), '1'], { env: { ...process.env, LC_CODE_SALT: SALT } }).toString().trim();
  await s.f.evaluate((c) => { LCE.redeem(c); LCUI.startRun('night', 6); const G = App.G; G.shells = 999; for (let r = 0; r < LC.ROWS; r++) for (let q = 0; q < LC.COLS; q++) if (!G.towers.length && LC.canPlace(G, 'harpoon', q, r).ok) LC.place(G, 'harpoon', q, r); LCUI.callWave(); }, code);
  await sleep(1500);
  const had = await s.f.evaluate(() => !!localStorage.getItem('lantern-coast-night-v1'));
  want(had, 'locks', 'the test could not make a kept night', size);
  await s.f.evaluate(() => { LCS.data.fullGame = ''; LCS.save(); });
  await s.reload(); await sleep(500);
  want(!(await ran()), 'locks', 'a kept night resumes without the full game: ' + (await ran()), size);
  await s.close();
}

// ---------- what the card says about the download ----------
async function download() {
  const size = '844x390';
  let s = await open(size, saveWith(upTo(4), { pearls: 77 }));
  await toMapCard(s); await s.tap('#ns-play');
  const said = await s.text('.wall .gt-text'), nights = await s.f.evaluate(() => LC.NIGHTS.length - 1), price = await s.f.evaluate(() => LCE.price);
  want(said.includes('all ' + nights + ' nights') && said.includes(price), 'card', 'does not name all ' + nights + ' nights and ' + price + ': "' + said + '"', size);
  if (!FULL) { await s.close(); console.log('(no --full build given: the download\'s side of the card was not checked)'); return; }
  // the way the card says: Back up your progress in Settings
  await s.tap('#gt-back'); await s.f.waitForSelector('#ns-play'); await s.tap('#ns-set'); await s.tap('#o-save');
  const code = await s.f.$eval('#sc-out', (e) => e.value);
  await s.close();
  s = await open(size, null, FULL);
  // a first visit to the download starts Night 1: pause, Settings, Back up your progress
  await s.tap('#b-pause'); await s.tap('#o-set'); await s.tap('#o-save');
  await s.f.fill('#sc-in', code); await s.tap('#sc-go');
  await Promise.all([s.page.waitForNavigation(), s.tap('#sc-go')]); await s.ready();
  const got = await s.f.evaluate(() => ({ won: Object.keys(LCS.data.campaign.won).length, pearls: LCS.data.pearls, demo: LCE.demo }));
  want(got.won === 4 && got.pearls === 77 && !got.demo, 'download', 'the save code did not restore in the full download: ' + JSON.stringify(got), size);
  await toMapCard(s); const b = await s.text('#ns-play'); want(b === 'Play', 'download', 'Night 5 says "' + b + '" after restoring', size);
  await s.look('download map after restore');
  const shut = await s.f.evaluate(() => {
    const out = [];
    for (let n = 1; n < LC.NIGHTS.length; n++) { LCUI.startRun('night', n, { loadout: LC.NIGHTS[n].towers.slice(0, 6) }); if (App.G.night !== n || document.querySelector('.modal.gate')) out.push('night ' + n); }
    LCUI.startRun('storm', 12, { loadout: ['harpoon'] }); if (!App.G.storm) out.push('Storm Tide');
    LCUI.startRun('endless'); if (!App.G.endless) out.push('Endless');
    return out;
  });
  want(!shut.length, 'download', 'not open in the full download: ' + shut.join(', '), size);
  await s.page.context().setOffline(true);
  want(await s.f.evaluate(() => { LCUI.startRun('night', 28, { loadout: LC.NIGHTS[28].towers.slice(0, 6) }); return App.G.night === 28; }), 'download', 'does not play with the network off', size);
  await s.close();
}

const queue = SIZES.slice();
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await walk(queue.shift()); }));
// The Village sells the full game's upgrades: the ones with nothing to do on the free nights say so, no others do,
// the building picked first is a useful one, and the download says it of none.
const IDLE = ['chapel:a', 'chapel:b', 'lamp:b', 'k_bell', 'k_keeper', 'k_stun'];
async function village() {
  const size = '640x360', perks = ['chapel', 'netloft', 'lamp', 'seawall', 'shipwright'];
  for (const [url, idle] of [[DEMO, IDLE], [FULL, []]]) {
    if (!url) continue;
    const edition = url === DEMO ? 'free village' : 'download village';
    // 180 pearls buys the Chapel, the first building along the lane, and it must still not be the one picked
    let s = await open(size, saveWith(upTo(4), { pearls: 180 }), url);
    await s.f.evaluate(() => LCUI.showVillage(() => LCUI.showNights())); await sleep(900);
    const first = await s.f.$eval('.vs.sel', (e) => e.getAttribute('data-spot'));
    want(first === (idle.length ? 'netloft' : 'chapel'), edition, 'the building picked first is ' + first, size);
    const notes = {};
    for (const id of perks) { await s.f.evaluate((id) => document.querySelector('.vs[data-spot="' + id + '"]').click(), id); await sleep(250); notes[id] = await s.text('.vc-side .vc-full'); if (id === 'chapel' || id === 'lamp') await s.look(edition + ' ' + id); }
    want(notes.chapel === (idle.length ? 'Both of these only help in the full game.' : ''), edition, 'Chapel note: "' + notes.chapel + '"', size);
    want(notes.lamp === (idle.length ? 'The second one only helps in the full game.' : ''), edition, 'Lamplighters note: "' + notes.lamp + '"', size);
    for (const id of ['netloft', 'seawall', 'shipwright']) want(!notes[id], edition, id + ' says "' + notes[id] + '"', size);
    await s.f.evaluate(() => document.querySelector('.vs[data-spot="light"]').click()); await sleep(600);
    await s.f.addStyleTag({ content: '.vg.panel .vs, .vg.panel .vg-top { visibility: hidden !important }' }); // behind the panel, out of reach
    await s.look(edition + ' lighthouse');
    const lamps = await s.f.$$eval('.kn', (els) => els.filter((e) => e.querySelector('.vc-full')).map((e) => e.getAttribute('data-k')).sort());
    want(lamps.join() === idle.filter((k) => /^k_/.test(k)).sort().join(), edition, 'lighthouse upgrades marked: ' + lamps.join(), size);
    await s.close();
    s = await open(size, saveWith(upTo(4), { upgrades: { chapel: 1, netloft: 1, lamp: 1, seawall: 1, shipwright: 1 } }), url);
    await s.f.evaluate(() => LCUI.showVillage(() => LCUI.showNights())); await sleep(900);
    const got = [];
    for (const id of perks) { await s.f.evaluate((id) => document.querySelector('.vs[data-spot="' + id + '"]').click(), id); await sleep(250); got.push(...await s.f.$$eval('.vc-perk', (els) => els.filter((e) => e.querySelector('.vc-full')).map((e) => e.getAttribute('data-p')))); if (id === 'chapel' || id === 'lamp') await s.look(edition + ' ' + id + ' rebuilt'); }
    want(got.join() === idle.filter((k) => !/^k_/.test(k)).join(), edition, 'perks marked: ' + got.join(), size);
    await s.close();
  }
}
// both editions draw their own typefaces and ask nothing of anyone else
async function fonts() { for (const [name, url] of [['free', DEMO], ['download', FULL]]) if (url) for (const t of await fontProblems(browser, url)) add(name + ' fonts', 'wrong', t, '844x390'); }
for (const [name, fn] of [['locks', locked], ['download', download], ['fonts', fonts], ['village', village]]) try { await fn(); } catch (e) { add(name, 'could not check', e.message.split('\n')[0], '844x390'); }
await browser.close(); framer.close();
for (const f of [...found.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.screen.localeCompare(b.screen) || a.text.localeCompare(b.text))) console.log('FAIL [' + f.screen + '] ' + f.kind + ': ' + f.text + '  (' + f.sizes.sort().join(', ') + ')');
console.log(found.size ? found.size + ' problems in the free edition' : 'demo check: clean (' + SIZES.length + ' sizes)');
process.exit(found.size ? 1 : 0);
