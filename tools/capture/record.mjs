// Opens the packed page under a virtual clock, restores a preset and films it.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { HERE } from './packed.mjs';
import { FORMATS, SHOTS, CAMERAS } from './shots.mjs';
import { CAM_TILE, CAM_DPR, camAt, margins, grabInPage, paintedInPage, focusInPage } from './camera.mjs';
import { FILM_PATCHES } from './film-patches.mjs';

const require = createRequire(import.meta.url);
export const { chromium } = require('playwright');
export const ARGS = ['--disable-threaded-animation', '--disable-threaded-scrolling', '--disable-checker-imaging', '--force-color-profile=srgb', '--disable-lcd-antialiasing', '--font-render-hinting=none'];
const FRAME_MS = 16.6667; // a hair over 1/60 s, so the game's fixed step runs exactly once a frame

// The served page: the packed file plus one switch inside three of its drawing functions, for the towers' extra
// markers (level pips, the "will be slowed" drop, the Lamp Post glow). The file on disk is not touched.
export function served(build, { film = false } = {}) {
  let html = build.html;
  for (const head of ['function drawPips(t) {', 'function drawDrops(G, now) {', 'function drawBuff(t, now) {']) {
    if (!html.includes(head)) throw new Error(`this build has no "${head}": the marker switch needs updating`);
    html = html.replace(head, `${head} if (window.__lccapHide && window.__lccapHide.marks) return;`);
  }
  // the painted coast stops 8 tiles past the board; a 9:16 band needs about 10, or the frame ends in flat colour
  const cap = 'Math.min(8, Math.ceil((gap + L.spare) / T))';
  if (!html.includes(cap)) throw new Error('this build pads the coast differently: record.mjs needs updating');
  html = html.replace(cap, 'Math.min(14, Math.ceil((gap + L.spare) / T))');
  // a lost life's "-1" is placed inside the game's frame, side buttons included; with those hidden, keep it on the board
  const frame = "app = document.getElementById('app').getBoundingClientRect();";
  if (!html.includes(frame)) throw new Error('this build places the lost-life number differently: record.mjs needs updating');
  html = html.replace(frame, "app = document.getElementById(window.__lccapHide && window.__lccapHide.ui ? 'stage' : 'app').getBoundingClientRect();");
  // shots with `film` set also get the filming page's presentation patches (bare board, thick coming lane)
  if (film) for (const [line, to] of FILM_PATCHES) {
    if (html.split(line).length !== 2) throw new Error(`this build does not have exactly one "${line}": film-patches.mjs needs updating`);
    html = html.replace(line, () => to);
  }
  return html;
}
export async function serve(html) {
  const server = http.createServer((req, res) => {
    if (req.url.split('?')[0] !== '/') { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(html);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }) };
}

export function layoutFor(shot, format, plan) {
  // a camera shot has no framing of its own; without its camera (same-game.mjs reads the state only) it gets the board
  const by = shot.frame ? shot.frame[format] : { t: 64, cx: 8 };
  if (!by) throw new Error(`this shot has no ${format} framing`);
  const [W, H] = FORMATS[format], f = typeof by === 'function' ? by(plan) : by, dpr = f.t >= 90 ? 2 : 1, tile = f.t / dpr;
  const vh = H / dpr, cropW = W / dpr, vw = Math.ceil(Math.max(16 * tile + 160, cropW, vh + 2));
  return { W, H, dpr, tile, cropW, cropH: vh, cx: f.cx, viewport: { width: vw, height: vh } };
}

export function loadPreset(out, name, build) {
  const file = path.join(out, 'presets', `${name}.json`);
  if (!fs.existsSync(file)) throw new Error(`no preset ${file} (run: capture.mjs bake)`);
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (p.build.sha256 !== build.sha256) throw new Error(`preset ${name} was saved from another build (${p.build.version}); bake again`);
  return p;
}

// A camera page is laid out once for all its pictures: a large tile, the board in the middle of a painted surround.
const cameraLayout = () => ({ dpr: CAM_DPR, tile: CAM_TILE, viewport: { width: 16 * CAM_TILE + 160, height: 8 * CAM_TILE + 300 } });

// A page showing the preset, at frame 0, under virtual time. With a camera (a preset name from shots.mjs, or the
// shot's own) the pictures are cut from the painting (camera.mjs); one page then serves all of `formats`.
export async function open({ browser, server, preset, format, formats = [format], camera, quickTide, hideUI = true, hideMarks = false }) {
  const shot = SHOTS[preset.name], cam = camera ?? shot.camera, hurry = quickTide ?? !!shot.quickTide;
  if (cam && !CAMERAS[cam]) throw new Error(`no camera "${cam}"; cameras: ${Object.keys(CAMERAS).join(' ')}`);
  if (!cam && formats.length > 1) throw new Error('without a camera a page films one format');
  const L = cam ? cameraLayout() : layoutFor(shot, formats[0], preset.plan);
  const context = await browser.newContext({ viewport: L.viewport, deviceScaleFactor: L.dpr, serviceWorkers: 'block', reducedMotion: 'no-preference', locale: 'en-US', timezoneId: 'UTC' });
  const external = [], errors = [];
  await context.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith(server.url) || /^(data|blob):/.test(u)) return r.continue(); external.push(u); return r.abort('blockedbyclient'); });
  const won = {}; for (let n = 1; n < preset.night; n++) won[n] = 3;
  // a player this far in has seen the tide: no first-time sweep or teaching
  const seen = shot.film ? { tideSwept: true, tideSpots: true, haultip: true, tidehint: true, moved: true } : {};
  const save = { v: 2, pearls: 0, upgrades: {}, seen, muted: true, runs: preset.night, installId: '000000000000000000000000', tutorialDone: true, campaign: { won, log: { enemies: {}, towers: {} }, v: 1 } };
  await context.addInitScript(`window.__lccapBoot = ${JSON.stringify({ seed: preset.seed, save })};`);
  await context.addInitScript({ path: path.join(HERE, 'inject.js') });
  await context.addInitScript({ path: path.join(HERE, 'state.js') });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.url, { waitUntil: 'load' });
  const advance = (ms = FRAME_MS) => page.evaluate((ms) => window.__lccap.advance(ms), ms);
  let ready = false;
  for (let i = 0; i < 600 && !ready; i++) {
    await advance();
    ready = await page.evaluate(() => !!(window.App && window.App.G && !document.getElementById('boot')));
    if (!ready) await new Promise((ok) => setTimeout(ok, 15));
  }
  if (!ready) throw new Error(`the game did not start: ${errors.join(' | ')}`);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(({ hide, tile }) => {
    window.__lccapHide = hide;
    window.LCR.fit = () => ({ T: tile, bw: 16 * tile, bh: 8 * tile });
    window.dispatchEvent(new Event('resize'));
    if (!hide.ui) return;
    const css = document.createElement('style');
    css.textContent = '*{cursor:none!important} body *{visibility:hidden!important} body canvas, body #leakfx{visibility:visible!important}' + (hide.ring ? ' body #ring.on, body #ring.on *{visibility:visible!important}' : '');
    document.head.appendChild(css);
  }, { hide: { ui: hideUI, marks: hideMarks, ring: !!shot.ring, keepLeak: !!shot.keepLeak }, tile: L.tile });
  // the same virtual moment every time, whatever loading took
  await page.evaluate(() => window.__lccap.advance(100000 - window.__lccap.now()));
  await advance(); await advance();
  await page.evaluate((p) => {
    const { App, LC, LCUI, LCR } = window;
    LCUI.startRun('night', p.night, { quiet: true, loadout: (LC.NIGHTS[p.night].towers || []).slice(0, 6) });
    const lit = App.G.lit;
    window.__lccapState.apply(LC, App.G, p.state);
    App.G.lit = lit;
    Object.assign(App.ui, { speed: 1, paused: false, selected: null, placing: null, hauling: null, hover: null, hint: null, ask: null, slow: null, reduceMotion: false });
    LCR.clearFx(); LCUI.messagesReset(); LCUI.hideBubble();
    window.__lccap.reseed(p.seed);
  }, { night: preset.night, seed: preset.seed, state: preset.state });
  if (shot.film) await page.evaluate((lane) => { if (window.__lccapHide.ui) { window.__filmBare = true; window.__filmThick = true; window.__filmLane = lane; if (lane === 'off') window.LCUI.holdArrows = () => true; } }, shot.lane);
  let tracks = null, painted = null;
  if (cam) {
    if (!hideUI) throw new Error('a camera films the painted scene only: --show-ui does not apply');
    const focus = preset.plan.focus || await page.evaluate(focusInPage);
    // margins over every format, not only the ones asked for: a format filmed alone is then the same picture
    tracks = Object.fromEntries(Object.keys(FORMATS).map((f) => [f, CAMERAS[cam](f, focus, shot, preset.plan)]));
    const { mx, my } = margins(tracks, FORMATS, shot.to);
    await page.evaluate(({ mx, my }) => {
      const R = window.LCR, resize = R.resize;
      R.resize = (T, dpr) => resize(T, dpr, { w: (16 + 2 * mx) * T, h: (8 + 2 * my) * T, ox: mx * T, oy: my * T });
      window.dispatchEvent(new Event('resize'));
    }, { mx, my });
    await page.evaluate(() => window.__lccap.advance(0)); // painted once at the new size before anything is read
  }
  const stage = await page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
  if (Math.abs(stage.w - 16 * L.tile) > 1) throw new Error(`layout did not take the tile size: board ${stage.w}, wanted ${16 * L.tile}`);
  const board = 16 * L.tile;
  let x = 0;
  if (!cam) {
    x = board >= L.cropW ? Math.min(Math.max(stage.x + L.cx * L.tile - L.cropW / 2, stage.x), stage.x + board - L.cropW) : stage.x + (board - L.cropW) / 2;
    x = Math.min(Math.max(Math.round(x), 0), L.viewport.width - L.cropW);
  }
  const actions = new Map(); for (const [f, a] of shot.actions?.(preset.plan) || []) actions.set(f, [...(actions.get(f) || []), a]);
  const tilePx = ([c, r]) => [stage.x + (c + 0.5) * L.tile, stage.y + (r + 0.5) * L.tile];

  async function act(a) {
    if (a.tap) { const [px, py] = tilePx(a.tap); await page.mouse.move(px, py); await page.mouse.down(); await page.mouse.up(); }
    else if (a.hover) { const [px, py] = tilePx(a.hover); await page.mouse.move(px, py); }
    else if (a.button) await page.evaluate((s) => document.querySelector(s).click(), a.button);
    else if (a.ring) { const b = await page.locator(`#ring .rb[data-type="${a.ring}"]`).boundingBox(); if (!b) throw new Error('the build ring is not open'); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
    else if (a.cast) { if (!(await page.evaluate(([x, y]) => window.LC.castSpot(window.App.G, x, y), a.cast))) throw new Error('no Burst charge for the cast'); }
  }
  // a player's tap off the board while the water is sweeping hurries it (ui.js): a real press, on nothing else
  async function tapAside() {
    const on = await page.evaluate(() => document.elementFromPoint(4, 4)?.tagName);
    if (on !== 'HTML' && on !== 'BODY') throw new Error(`the tide tap would land on ${on}`);
    await page.mouse.move(4, 4); await page.mouse.down(); await page.mouse.up();
  }
  let frame = 0, sweeping = false, tapNext = false;
  const hurried = [];
  return {
    page, shot, L, errors, external, tracks, hurried,
    get frame() { return frame; },
    async step() {
      for (const a of actions.get(frame) || []) await act(a);
      if (tapNext) { await tapAside(); hurried.push(frame); tapNext = false; }
      await advance();
      // the card a tide turn washes up is picked at once (it would cover the board and hold the game)
      await page.evaluate(() => { const G = window.App.G; if (G.offer) { const i = G.offer.cards.findIndex((c) => c.id === 'salvage'); window.LC.pickFlotsam(G, Math.max(0, i)); } });
      if (hurry) { const now = await page.evaluate(() => window.LCR.sweeping()); tapNext = now && !sweeping; sweeping = now; }
      frame++;
    },
    // every format's picture of the last frame, from one painting
    async pngs() {
      if (!cam) return [await this.png()];
      const wanted = formats.map((f) => ({ format: f, W: FORMATS[f][0], H: FORMATS[f][1], ...camAt(tracks[f], frame - 1) }));
      return (await page.evaluate(grabInPage, wanted)).map((b) => Buffer.from(b, 'base64'));
    },
    // tower type -> painted width in tiles
    painted: async () => (painted = painted || await page.evaluate(paintedInPage)),
    async png() {
      if (cam) return (await this.pngs())[0];
      const png = await page.screenshot({ scale: 'device', animations: 'allow', caret: 'initial', clip: { x, y: 0, width: L.cropW, height: L.cropH } });
      if (png.readUInt32BE(16) !== L.W || png.readUInt32BE(20) !== L.H) throw new Error(`picture is ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}, wanted ${L.W}x${L.H}`);
      return png;
    },
    // the game state as the tool saves it, to compare with the preset
    stateText: () => page.evaluate(() => window.__lccapState.text(window.LC, window.App.G)),
    gameTime: () => page.evaluate(() => window.App.G.t),
    close: () => context.close(),
  };
}

export function encoder(file, { crf = 18, preset = 'medium' } = {}) {
  const proc = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'png', '-i', '-', '-an',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-r', '60',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', file], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = ''; proc.stderr.on('data', (d) => (err += d)); proc.stdin.on('error', () => {});
  const done = new Promise((ok) => proc.on('close', ok));
  return {
    async write(b) { if (proc.exitCode !== null) throw new Error(`ffmpeg stopped: ${err}`); if (!proc.stdin.write(b)) await Promise.race([once(proc.stdin, 'drain'), done]); },
    async finish() { proc.stdin.end(); if ((await done) !== 0) throw new Error(`ffmpeg failed: ${err}`); },
    abort() { proc.kill(); },
  };
}

// Plays a preset from its state; records frames [from, to) into `video` (or only hashes them), and writes the stills asked for.
export async function film({ server, preset, format, video, from, to, still, hideUI, hideMarks, camera, quickTide }) {
  const browser = await chromium.launch({ args: ARGS }); // a fresh browser for every run, so runs share nothing
  let enc = null, done = false;
  try {
    const s = await open({ browser, server, preset, format, hideUI, hideMarks, camera, quickTide });
    const start = from ?? s.shot.from, end = to ?? s.shot.to;
    if (video) enc = encoder(video);
    const hashes = []; const t0 = Date.now(); let t = await s.gameTime(), uneven = 0, recStart = 0;
    while (s.frame < end) {
      if (s.frame === start) recStart = Date.now();
      await s.step();
      const now = await s.gameTime(); if (Math.abs(now - t - 1 / 60) > 1e-6) uneven++; t = now;
      if (s.frame - 1 < start) continue;
      if (still && s.frame - 1 === still.frame) fs.writeFileSync(still.file, await s.png());
      if (still && !video) continue;
      const png = await s.png();
      hashes.push(createHash('sha256').update(png).digest('hex'));
      await enc?.write(png);
    }
    await enc?.finish(); done = true;
    return { hashes, uneven, errors: s.errors, external: s.external, seconds: (Date.now() - t0) / 1000, recordSeconds: recStart ? (Date.now() - recStart) / 1000 : 0 };
  } finally {
    if (!done) enc?.abort();
    await browser.close();
  }
}
