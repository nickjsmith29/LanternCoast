// Film the game's flows with real taps, so transitions can be judged frame by frame.
//   node tools/build.mjs && (cd dist && python3 -m http.server 8000) &
//   node tools/critic/flows.mjs http://localhost:8000/ OUTDIR [--size 852x393] [--notch 59] [--only open,map,pause,daily,play,boss,village]
//   node tools/critic/flows.mjs URL OUTDIR --open            the opening only: cold cache, at full speed and on slow 4G (CDP)
//   node tools/critic/flows.mjs URL OUTDIR --taps            taps every 50 ms after each change: none lost, none fired twice
// Writes OUTDIR/<flow>.jpg: one row per tap, one column per moment (ms after the tap, printed on each frame).
// Look at them: no white, no broken pictures, no hard cut, nothing half lit.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }

const [URL_, OUT] = process.argv.slice(2);
if (!URL_ || !OUT) { console.log('usage: node tools/critic/flows.mjs URL OUTDIR [options]'); process.exit(1); }
const opt = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const [W, H] = opt('size', '852x393').split('x').map(Number), NOTCH = +opt('notch', W < 1000 ? 59 : 0);
const ONLY = opt('only', '').split(',').filter(Boolean);
fs.mkdirSync(OUT, { recursive: true });
const browser = await playwright.chromium.launch();

const save = (nights) => {
  const won = {}, seen = { beam1: true };
  for (let i = 1; i <= nights; i++) won[i] = 3;
  ['wisp', 'puff', 'crawler', 'snuffer', 'drifter', 'shellback'].forEach((t) => (seen['pv-' + t] = true));
  return { pearls: 90, upgrades: { netloft: 1 }, tutorialDone: true, analyticsOff: true, seen, runs: nights, campaign: { won, log: { enemies: { wisp: true, puff: true }, towers: {} } } };
};

async function open(data) {
  const touch = W < 1000;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' });
  await ctx.addInitScript(([s, n]) => {
    if (n) window.__lcInsets = { t: 0, r: n, b: 21, l: n };
    if (s && !localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', JSON.stringify(s));
  }, [data, NOTCH]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  const tap = (sel) => (touch ? page.tap(sel, { timeout: 5000 }) : page.click(sel, { timeout: 5000 }));
  return { ctx, page, tap };
}
const finish = (page, won) => page.evaluate((won) => { const G = App.G; G.enemies.length = 0; G.queue.length = 0; G.wavesCleared = G.total; G.wave = G.total; G.lives = won ? 20 : 0; G.phase = won ? 'victory' : 'defeat'; LCUI.showResults(); }, won);

// lay the chosen frames out as one picture: a row per step
async function sheet(name, rows) {
  const cw = 280, ch = Math.round(cw * H / W), cols = Math.max(...rows.map((r) => r.cells.length));
  const page = await browser.newPage({ viewport: { width: cols * (cw + 3), height: rows.length * (ch + 17) } });
  await page.setContent('<body style="margin:0;background:#f0f;font:11px monospace;color:#000">' + rows.map((r) =>
    '<div style="display:flex;gap:3px;height:' + (ch + 17) + 'px">' + r.cells.map((c) => '<div style="width:' + cw + 'px">' + r.label + ' ' + c.at + 'ms<img style="display:block;width:' + cw + 'px;height:' + ch + 'px" src="data:image/jpeg;base64,' + c.data + '"></div>').join('') + '</div>').join(''));
  await page.screenshot({ path: OUT + '/' + name + '.jpg', type: 'jpeg', quality: 80 });
  await page.close();
}

async function film(name, data, steps, net) {
  if (ONLY.length && !ONLY.includes(name)) return;
  const s = await open(data), { page, ctx } = s;
  const cdp = await ctx.newCDPSession(page), frames = [], rows = [];
  if (net) { await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true }); await cdp.send('Network.emulateNetworkConditions', net); }
  cdp.on('Page.screencastFrame', (e) => { frames.push([Date.now(), e.data]); cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: W, maxHeight: H });
  const act = async (label, f, wait = 1100, at = [-30, 40, 100, 160, 250, 350, 500, 900]) => {
    let t = Date.now(), failed = false;
    await page.evaluate(() => { window.__tapAt = 0; document.addEventListener('click', () => { window.__tapAt = Date.now(); }, { capture: true, once: true }); }).catch(() => {});
    try { await f(); } catch (e) { failed = true; console.log(name, label, 'FAILED', e.message.split('\n')[0]); }
    await page.waitForTimeout(wait);
    t = (await page.evaluate(() => window.__tapAt).catch(() => 0)) || t; // count from the click itself, not from the tool's call
    rows.push({ label: label + (failed ? ' FAILED' : ''), t, at });
  };
  const tap = (label, sel, wait, at) => act(label, () => s.tap(sel), wait, at);
  await act('open', () => page.goto(URL_, { waitUntil: 'commit' }), net ? 16000 : 3200,
    net ? [100, 400, 1000, 2000, 4000, 8000, 11000, 15000] : [60, 200, 500, 900, 1100, 1300, 1600, 3000]);
  if (net) console.log(name, await page.evaluate(() => ({ firstPaint: Math.round((performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime), ready: Math.round((window.LCBoot || {}).readyAt), gone: Math.round((window.LCBoot || {}).goneAt) })));
  try { await steps({ page, tap, act }); } catch (e) { console.log(name, 'STOPPED', e.message.split('\n')[0]); }
  await cdp.send('Page.stopScreencast').catch(() => {});
  await sheet(name, rows.map((r) => ({ label: r.label, cells: r.at.map((w) => { let best = frames[0]; for (const f of frames) if (f[0] <= r.t + w) best = f; return { at: w, data: best ? best[1] : '' }; }) })));
  console.log(OUT + '/' + name + '.jpg');
  await ctx.close();
}

const playBtn = '#ns-play';
if (process.argv.includes('--open')) {
  const cold = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
  const slow4g = { offline: false, latency: 562, downloadThroughput: 180000, uploadThroughput: 84000 }; // DevTools' "Slow 4G"
  for (const [name, data] of [['open-new', null], ['open-returning', save(9)]]) {
    await film(name + '-cold', data, async () => {});
    await film(name + '-cold-nocache', data, async () => {}, cold);
    await film(name + '-slow4g', data, async () => {}, slow4g);
  }
} else if (process.argv.includes('--taps')) {
  await taps();
} else {
  await film('map', save(9), async ({ page, tap }) => {
    await tap('village', '#ns-vil'); await tap('village-back', '#o-back'); await tap('log', '#ns-log'); await tap('log-back', '#lg-back');
    await tap('next-coast', '.ns-arrow.nxt'); await tap('coast-back', '.ns-arrow.prev');
  });
  await film('daily', save(9), async ({ tap }) => {
    await tap('daily', '#m-daily', 1300); await tap('pick-start', '#lo-go', 1400);
    await tap('pause', '#b-pause'); await tap('resume', '#o-res');
  });
  await film('pause', save(9), async ({ page, tap }) => {
    await tap('play', playBtn, 1300); if (await page.$('#lo-go')) await tap('pick-start', '#lo-go', 1400);
    await tap('pause', '#b-pause'); await tap('all-nights', '#o-nights'); await tap('back', '#ns-back');
    await tap('village', '#o-vil'); await tap('village-back', '#o-back'); await tap('log', '#o-log'); await tap('log-back', '#lg-back');
  });
  await film('play', save(9), async ({ page, tap, act }) => {
    await tap('play', playBtn, 1300); await tap('start-night', '#lo-go', 1500);
    await act('lose', () => finish(page, false)); await tap('try-again', '#o-again', 1300); if (await page.$('#lo-go')) await tap('start-again', '#lo-go', 1300);
    await act('win', () => finish(page, true)); await tap('see-won', '#o-next'); await tap('play-next', '#rv-go', 5200, [-30, 40, 100, 160, 250, 350, 900, 2800, 3600, 3900, 4200]);
  });
  await film('back', save(9), async ({ page, tap, act }) => {
    await tap('play', playBtn, 1300); await tap('pick-back', '#lo-back'); await tap('play-again', playBtn, 1300); await tap('start', '#lo-go', 1500);
    await tap('pause', '#b-pause'); await tap('restart', '#o-rst', 700); await tap('sure', '#o-rst', 1300); await tap('pick-back', '#lo-back');
    await tap('resume', '#o-res', 600, [-30, 20, 50, 80, 110, 160, 250, 500]); await tap('pause2', '#b-pause');
    await act('outside', () => page.touchscreen.tap(20, 196), 600, [-30, 20, 50, 80, 110, 160, 250, 500]);
    await act('lose', () => finish(page, false)); await tap('try-again', '#o-again', 1300); await tap('pick-back', '#lo-back');
  });
  await film('settings', save(9), async ({ page, tap, act }) => {
    await tap('gear', '#ns-set'); await tap('backup', '#o-save'); await tap('sc-back', '#sc-back'); await tap('back', '#o-sback', 600, [-30, 20, 50, 80, 110, 160, 250, 500]);
    await tap('gear2', '#ns-set'); await act('outside', () => page.touchscreen.tap(20, 196), 600, [-30, 20, 50, 80, 110, 160, 250, 500]);
  });
  await film('boss', save(11), async ({ page, tap, act }) => {
    await tap('play', playBtn, 1300); if (await page.$('#lo-go')) await tap('start-night', '#lo-go', 1500);
    await act('win', () => finish(page, true)); await tap('see-won', '#o-next'); await tap('to-map', '#rv-go', 8500, [-30, 40, 100, 160, 250, 900, 3000, 5000, 7000, 8400]);
  });
  await film('village', save(9), async ({ page, tap, act }) => {
    await act('lose', async () => { await s0(page); }); await tap('village', '#o-vil'); await tap('village-back', '#o-back'); await tap('all-nights', '#o-nights');
  });
}
async function s0(page) { await page.evaluate(() => LCUI.startRun('night', 3)); await page.waitForTimeout(400); await finish(page, false); }

// ---- tap testing: the second tap arrives d ms after the first, d = 0, 50 ... 500
async function taps() {
  // [label, how to get there, button tapped, what is tapped on the new screen]
  const CASES = [
    ['map > village > back', async () => {}, '#ns-vil', '#o-back', '.vg'],
    ['village > map > log', async (t) => { await t('#ns-vil'); }, '#o-back', '#ns-log', '.ns'],
    ['map > log > back', async () => {}, '#ns-log', '#lg-back', '.log'],
    ['log > map > village', async (t) => { await t('#ns-log'); }, '#lg-back', '#ns-vil', '.ns'],
    ['map > pick > start', async () => {}, '#ns-play', '#lo-go', '.lo'],
    ['pick > battle > pause', async (t) => { await t('#ns-play'); }, '#lo-go', '#b-pause', null],
    ['pause > map > back', async (t) => { await t('#ns-play'); await t('#lo-go'); await t('#b-pause'); }, '#o-nights', '#ns-back', '.ns'],
    ['results > pick > start', async (t, p) => { await t('#ns-play'); await t('#lo-go'); await finish(p, false); }, '#o-again', '#lo-go', '.lo'],
    // after a first win the map plays its scene, so the first thing there to take a tap is the scene's skip shield
    ['unlock > map (scene)', async (t, p) => { await t('#ns-play'); await t('#lo-go'); await finish(p, true); await t('#o-next'); }, '#rv-nights', '.mx-catch', '.ns'],
  ];
  let bad = 0;
  const only = opt('case', '');
  for (const [label, setup, first, second] of CASES) {
    if (only && !label.includes(only)) continue;
    // a fresh game taken to where the first button is
    const ready = async () => {
      const s = await open(save(9)), p = s.page;
      await p.goto(URL_); await p.waitForFunction(() => window.LCBoot && !document.getElementById('boot'), null, { timeout: 20000 });
      await setup(async (sel) => { await s.tap(sel); await p.waitForTimeout(600); }, p);
      s.press = (xy) => (W < 1000 ? p.touchscreen.tap(xy[0], xy[1]) : p.mouse.click(xy[0], xy[1]));
      s.centre = (sel) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
      return s;
    };
    const probe = await ready(), a = await probe.centre(first);
    await probe.press(a); await probe.page.waitForTimeout(900);
    const b = await probe.centre(second); // where the second button will be
    await probe.ctx.close();
    const out = [];
    for (let d = 0; d <= 500; d += 50) {
      // the same button twice, d ms apart: one change only
      const s = await ready(), p = s.page;
      await p.evaluate(() => {
        window.__n = 0;
        ['startRun', 'showNights', 'showVillage', 'showLog'].forEach((k) => { const o = LCUI[k]; LCUI[k] = function (m, n, op) { if (!(op && (op.loadout || op.quiet))) window.__n++; return o.apply(this, arguments); }; });
      });
      await s.press(a); await p.waitForTimeout(d); await s.press(a); await p.waitForTimeout(800);
      const n = await p.evaluate(() => window.__n), veil = await p.evaluate(() => !!document.querySelector('.vl'));
      await s.ctx.close();
      // a tap on the new screen's button d ms after the change: is it heard?
      const z = await ready();
      await z.page.evaluate((sel) => { window.__hit = false; document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest(sel)) window.__hit = true; }, true); }, second);
      await z.press(a); await z.page.waitForTimeout(d); await z.press(b); await z.page.waitForTimeout(150);
      const heard = await z.page.evaluate(() => window.__hit);
      await z.ctx.close();
      if (n > 1 || veil) bad++;
      out.push(d + ':' + (heard ? 'heard' : '-') + (n > 1 ? ' FIRED ' + n : '') + (veil ? ' VEIL STUCK' : ''));
    }
    console.log(label.padEnd(24), out.join('  '));
  }
  console.log(bad ? bad + ' PROBLEMS' : 'no double fires, no stuck veil');
}
await browser.close();
