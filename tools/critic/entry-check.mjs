// Coming in upright, turning mid-play, leaving the tab: nothing the player should see may start, move on or run out unseen.
//   node tools/build.mjs ; serve the build ; node tools/critic/entry-check.mjs URL OUTDIR
// Every review began with the phone already sideways. A phone visitor starts upright.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const [URL_, OUT] = process.argv.slice(2);
if (!URL_ || !OUT) { console.log('usage: node tools/critic/entry-check.mjs URL OUTDIR'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const UP = { width: 393, height: 745 }, SIDE = { width: 734, height: 343 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const browser = await playwright.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

const won = (n) => { const w = {}; for (let i = 1; i <= n; i++) w[i] = 3; return w; };
const save = (upTo, extra) => {
  const seen = { beam1: true, tideSwept: true, tideSpots: true, tidehint: true, haultip: true, bellHint: true };
  ['wisp', 'puff', 'crawler'].forEach((t) => { seen['pv-' + t] = true; });
  ['net', 'mortar', 'lamppost', 'bell'].forEach((t) => { seen['t-' + t] = true; });
  return Object.assign({ pearls: 50, upgrades: {}, tutorialDone: true, seen, runs: upTo, campaign: { won: won(upTo), log: { enemies: { wisp: true, puff: true, crawler: true }, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true }, extra || {});
};
async function open(viewport, data) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { // a test can hide the tab
    let hidden = false;
    Object.defineProperty(document, 'hidden', { get: () => hidden, configurable: true });
    window.__hide = (h) => { hidden = h; document.dispatchEvent(new Event('visibilitychange')); };
  });
  if (data) await ctx.addInitScript((s) => { if (!localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(s)); }, data);
  const page = await ctx.newPage(); page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message));
  await page.goto(URL_); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 60000 });
  return page;
}
async function done(page, name) { check(!page.errs.length, name + ': no page errors' + (page.errs.length ? ' (' + page.errs[0] + ')' : '')); await page.context().close(); }
// what a player could see right now
const look = (page) => page.evaluate(() => {
  const G = App.G, up = document.getElementById('rotate').classList.contains('show');
  const covered = up || !!document.getElementById('boot') || !!document.hidden;
  const pill = document.querySelector('#tops .pill'), b = document.getElementById('bubble');
  return {
    up, boot: !!document.getElementById('boot'), pill: pill ? pill.textContent : '', tip: b.classList.contains('show') ? document.getElementById('bubble-t').textContent : '',
    bright: !covered && App.ui.hint === 'build' && !!App.ui.suggest, covered, G: [G.t, G.phase, G.wave, G.enemies.map((e) => (e.s === undefined ? e.x + e.y : e.s)).join()].join('|')
  };
});
// poll until fn(state) holds, for at most ms; returns the time it took, or -1
async function until(page, fn, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn(await look(page))) return Date.now() - t0; await sleep(80); }
  return -1;
}
const say = (ms) => (ms < 0 ? 'never' : (ms / 1000).toFixed(1) + ' s');
// taps must work: the pause button opens the menu and Resume closes it
async function tapsWork(page, name) {
  await page.tap('#b-pause', { timeout: 4000 }).catch(() => {}); await sleep(500);
  const menu = await page.evaluate(() => !!document.querySelector('#overlay.show #o-res'));
  check(menu, name + ': a tap on Pause opens the menu');
  if (menu) { await page.tap('#o-res', { timeout: 4000 }).catch(() => {}); await sleep(500); check(await page.evaluate(() => !App.ui.paused && !App.ui.overlayOpen), name + ': Resume carries on'); }
}
// keep a long message up, take the screen away for `away` ms, bring it back: it is still there and stays for its time again
async function heldMessage(page, name, hide, show) {
  const TEXT = 'A message that should still be here when you come back.';
  await page.evaluate((t) => { LCUI.messagesReset(); LCUI.hideBubble(); LCUI.toast(t, 'tide hold', 4000); }, TEXT);
  await sleep(1500);
  await hide(); await sleep(200);
  const a = await look(page); await sleep(7000); const b = await look(page);
  check(a.G === b.G, name + ': the battle stands still while away');
  check(b.pill === TEXT, name + ': the message is not used up while away');
  await show();
  const gone = await until(page, (s) => s.pill !== TEXT, 9000);
  check(gone < 0 || gone >= 3300, name + ': back again, the message gets its whole time (stayed ' + say(gone) + ' of 4.0 s)');
  check((await look(page)).G !== b.G, name + ': the battle carries on afterwards');
}
const battle = async (page) => {
  await page.evaluate(() => { LCUI.startRun('night', 5); });
  await sleep(1500);
  await page.evaluate(() => { const G = App.G; let n = 0; for (let r = 0; r < LC.ROWS && n < 2; r++) for (let c = 0; c < LC.COLS && n < 2; c++) if (LC.place(G, 'harpoon', c, r)) n++; G.lives = 99; LC.startWave(G); });
  await page.mouse.click(5, 5); // the first tap: sound may start
  await sleep(2500);
};
const sections = {
  // a new phone visitor: upright for ten seconds, then turned
  async first() {
    const page = await open(UP);
    await sleep(10000);
    const up = await look(page);
    check(up.up, 'upright: the "turn your phone" screen is up');
    check(/\|prep\|0\|/.test(up.G) && +up.G.split('|')[0] === 0, 'upright: the game has not started');
    await page.screenshot({ path: OUT + '/1-upright.png' });
    // recorded inside the page, so a slow screenshot or a busy machine can't miss or shorten anything
    await page.evaluate(() => {
      const seen = window.__seen = {}; let t0 = 0;
      addEventListener('resize', () => { if (!t0 && innerWidth > innerHeight) t0 = performance.now(); });
      setInterval(() => {
        if (!t0 || document.getElementById('rotate').classList.contains('show')) return;
        const t = performance.now() - t0, mark = (k) => { if (seen[k] === undefined) seen[k] = t; };
        if (document.getElementById('boot')) { mark('opening'); return; }
        const pill = document.querySelector('#tops .pill');
        if (pill && /fleet is lost/.test(pill.textContent)) { mark('story'); seen.storyEnd = t; }
        if (document.getElementById('bubble').classList.contains('show')) mark('tip');
        if (App.ui.hint === 'build' && App.ui.suggest) mark('bright');
      }, 40);
    });
    await page.setViewportSize(SIDE);
    await page.screenshot({ path: OUT + '/2-opening.png' });
    await page.waitForFunction(() => window.__seen.story !== undefined, null, { timeout: 8000 }).then(() => page.screenshot({ path: OUT + '/3-story.png' }), () => {});
    await page.waitForFunction(() => window.__seen.bright !== undefined, null, { timeout: 12000 }).catch(() => {});
    await sleep(600); await page.screenshot({ path: OUT + '/4-tip.png' });
    const seen = await page.evaluate(() => window.__seen);
    console.log('     after turning: opening ' + say(seen.opening ?? -1) + ', story line ' + say(seen.story ?? -1) + ' to ' + say(seen.storyEnd ?? -1) + ', tip ' + say(seen.tip ?? -1) + ', bright light ' + say(seen.bright ?? -1));
    check(seen.opening !== undefined, 'turned: the opening scene plays');
    check(seen.story !== undefined && seen.storyEnd - seen.story >= 1900, 'turned: the story line is read out in full');
    check(seen.tip !== undefined, 'turned: the first tip follows');
    check(seen.bright !== undefined, 'turned: the bright first light is there');
    await done(page, 'first visit');
  },
  async midwave() {
    const page = await open(SIDE, save(6));
    await battle(page);
    await heldMessage(page, 'turned upright mid-wave', async () => {
      await page.setViewportSize(UP); await sleep(300);
      check(await page.evaluate(() => LCA.musicState().ctx !== 'running'), 'upright: sound is quiet');
    }, () => page.setViewportSize(SIDE));
    check(await page.evaluate(() => LCA.musicState().ctx !== 'suspended'), 'turned back: sound returns');
    await done(page, 'mid-wave');
  },
  async tab() {
    const page = await open(SIDE, save(6));
    await battle(page);
    await heldMessage(page, 'tab hidden', () => page.evaluate(() => window.__hide(true)), async () => {
      await page.evaluate(() => window.__hide(false)); await sleep(300);
      await page.evaluate(() => { if (App.ui.paused) document.getElementById('paused').click(); });
    });
    await done(page, 'hidden tab');
  },
  // a finger held on the fog with Burst armed, the phone turned upright, the finger lifted there: nothing is spent unseen
  async finger() {
    const page = await open(SIDE, save(6));
    await battle(page);
    await page.waitForFunction(() => { App.G.enemies.forEach((e) => { e.hp = e.maxHp = 1e9; }); return App.G.enemies.length > 0; }, null, { timeout: 15000 }); // kept alive from the first sight: a slow driver finds them popped
    const at = await page.evaluate(() => {
      App.ui.burstArmed = true; App.G.ab.charges = App.G.ab.max; App.G.enemies.forEach((e) => { e.hp = e.maxHp = 1e9; });
      const r = document.getElementById('cv').getBoundingClientRect(), T = LCR.L.T, e = App.G.enemies[0];
      return { x: r.left + e.x * T, y: r.top + e.y * T - (LCR.L.cy || 0), casts: App.G.st.casts };
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
    await sleep(150);
    check(await page.evaluate(() => !!App.ui.aim), 'a finger down on the fog aims the Burst');
    await page.setViewportSize(UP); await sleep(500);
    check(await page.evaluate(() => !App.ui.aim), 'turned upright with the finger down: the aim is dropped');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(300); await page.setViewportSize(SIDE); await sleep(500);
    check(await page.evaluate((n) => App.G.st.casts === n, at.casts), 'the finger lifted while upright spends no Burst');
    await done(page, 'finger held over a turn');
  },
  // the scene on the map after a first win
  async scene() {
    const page = await open(SIDE, save(4, { pendingScene: 4 }));
    const on = () => page.evaluate(() => !!(LCUI.mapScene && LCUI.mapScene.active));
    await page.waitForFunction(() => LCUI.mapScene && LCUI.mapScene.active && !document.getElementById('boot'), null, { timeout: 20000 }).catch(() => {});
    check(await on(), 'map after a win: the scene is playing');
    await sleep(500);
    await page.setViewportSize(UP); await sleep(10000);
    check(await on(), 'upright during the map scene: it waits');
    await page.setViewportSize(SIDE);
    const t0 = Date.now(); await sleep(600);
    check(await on(), 'turned back: the scene is still to be seen');
    await page.screenshot({ path: OUT + '/5-scene.png' });
    while ((await on()) && Date.now() - t0 < 15000) await sleep(100);
    check(!(await on()), 'the scene ends by itself (' + say(Date.now() - t0) + ' after turning)');
    await page.tap('#ns-play', { timeout: 4000 }).catch(() => {}); await sleep(1500);
    check(await page.evaluate(() => !document.querySelector('#overlay .ns') || !!document.querySelector('#overlay .lo, .mx-hand')), 'after the scene: Play takes a tap');
    await done(page, 'map scene');
  },
  // turned quickly several times, on a card, at a win, in a narrow desktop window: nothing sticks
  async stuck() {
    const page = await open(SIDE, save(6));
    await battle(page);
    const flip = async (n, gap) => { for (let i = 0; i < n; i++) { await page.setViewportSize(UP); await sleep(gap); await page.setViewportSize(SIDE); await sleep(gap); } };
    await flip(5, 60); await sleep(800);
    const a = await look(page); await sleep(900);
    check(!a.up && (await look(page)).G !== a.G, 'turned five times quickly: the battle runs');
    await tapsWork(page, 'turned five times quickly');
    await page.evaluate(() => { LCUI.toast('One more message after all that turning.', 'tide', 2200); });
    check((await until(page, (s) => /after all that turning/.test(s.pill), 8000)) >= 0, 'turned five times quickly: messages still show');
    await page.tap('#b-pause'); await sleep(500); await flip(2, 120); await sleep(600);
    await page.tap('#o-res', { timeout: 4000 }).catch(() => {}); await sleep(500);
    check(await page.evaluate(() => !App.ui.overlayOpen), 'turned while a card is up: its button still works');
    await page.evaluate(() => { const G = App.G; G.wave = G.total; G.queue.length = 0; if (G.spawnQ) G.spawnQ.length = 0; G.enemies.length = 0; });
    await sleep(300); await page.setViewportSize(UP); await sleep(5000);
    check(await page.evaluate(() => !document.querySelector('#overlay .modal')), 'upright at a win: the card waits');
    await page.setViewportSize(SIDE);
    check((await page.waitForSelector('#overlay.show .modal', { timeout: 12000 }).then(() => 1, () => 0)) === 1, 'turned back at a win: the card comes');
    await page.setViewportSize({ width: 500, height: 800 }); await sleep(700); await page.setViewportSize({ width: 1280, height: 720 }); await sleep(900);
    check(await page.evaluate(() => !document.getElementById('rotate').classList.contains('show') && !document.documentElement.classList.contains('held')), 'desktop window made narrow and wide again: nothing is left covering or held');
    await done(page, 'quick turns');
  }
};
await Promise.all(Object.entries(sections).map(([n, f]) => f().catch((e) => check(false, n + ': the check could not finish (' + e.message.split('\n')[0] + ')'))));
await browser.close();
console.log(fails ? fails + ' failed' : 'entry-check: all good');
process.exit(fails ? 1 : 0);
