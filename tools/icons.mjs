// Renders the PWA icons, favicon and share image into pwa/ from the game art. Run: node tools/icons.mjs
// The share image is a shot of the built game, so run node tools/build.mjs first (and again after, to copy the results into dist/).
// It needs network access for the Fredoka font.
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import http from 'http';
import { fileURLToPath } from 'url';
import { BG, lighthouse } from './icon-art.mjs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'pwa');
fs.mkdirSync(out, { recursive: true });

// icon: lighthouse on a night-sea square
const iconHtml = (size, fill, drop) => `<body style="margin:0;width:${size}px;height:${size}px;background:${BG};overflow:hidden;position:relative">${lighthouse(size, fill, drop)}</body>`;

const jobs = [
  ['icon-192.png', 192, 0.86, 0.025],
  ['icon-512.png', 512, 0.86, 0.025],
  ['icon-maskable-512.png', 512, 0.70, 0.015], // art inside the centre 80% safe zone, full-bleed background
  ['apple-touch-icon.png', 180, 0.86, 0.025], // iOS rounds it itself
  ['favicon-32.png', 32, 0.96, 0.01], // larger at tab size, so it still reads
  ['favicon-64.png', 64, 0.93, 0.015],
];
const browser = await playwright.chromium.launch();
for (const [name, size, fill, drop] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(iconHtml(size, fill, drop)); await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(out, name), omitBackground: false });
  await page.close();
}

// ---------- share image: a staged battle on the game's own coast, with the title over the sea ----------
const built = path.join(root, 'dist', 'lantern-coast.html');
if (!fs.existsSync(built)) throw new Error('dist/lantern-coast.html is missing: run node tools/build.mjs first');
// For this picture only, the lighthouse is drawn larger, grown around its lamp so the burst still starts there.
const BIG = 2.8;
let gameHtml = fs.readFileSync(built, 'utf8');
for (const [from, to] of [
  ["raster('tower-lighthouse', P * 2, P * 2)", `raster('tower-lighthouse', P * ${BIG}, P * ${BIG})`],
  ["spr('tower-lighthouse', lhp[0] * T, lhp[1] * T, T * 2, T * 2)", `spr('tower-lighthouse', (lhp[0] + 1 - ${BIG} / 2) * T, (lhp[1] + 0.4 - ${BIG} * 0.2) * T, T * ${BIG}, T * ${BIG})`],
]) {
  if (!gameHtml.includes(from)) throw new Error('lighthouse drawing code changed, update tools/icons.mjs: ' + from);
  gameHtml = gameHtml.replace(from, () => to);
}
const sheet = '<!doctype html><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&display=block"><body style="margin:0">';
const server = http.createServer((req, res) => { // fonts and saves don't work on file://
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(req.url === '/share' ? sheet : gameHtml);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = 'http://127.0.0.1:' + server.address().port;

// a save with all 28 nights won and every building rebuilt
const won = {}; for (let i = 1; i <= 28; i++) won[i] = 3;
const seen = { beam1: true }; for (const t of ['wisp', 'puff', 'crawler', 'snuffer', 'fogwhale', 'drifter', 'shellback']) seen['pv-' + t] = true;
const save = { pearls: 86, upgrades: { chapel: 1, netloft: 1, lamp: 1, seawall: 1, shipwright: 1 }, tutorialDone: true, seen, runs: 28,
  campaign: { won, log: { enemies: {}, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true };

const ctx = await browser.newContext({ viewport: { width: 956, height: 440 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
await ctx.addInitScript((s) => {
  // Seeded random and a clock that only moves when stepped, so every run gives the same picture.
  let seed = 12345, now = 0, id = 0, frames = [];
  const timers = new Map();
  Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  performance.now = () => now; Date.now = () => 1766700000000 + now;
  window.requestAnimationFrame = (f) => { frames.push({ id: ++id, f }); return id; };
  window.cancelAnimationFrame = (i) => { frames = frames.filter((r) => r.id !== i); };
  window.setTimeout = (f, ms, ...a) => { timers.set(++id, { at: now + (ms || 0), f, a }); return id; };
  window.setInterval = (f, ms, ...a) => { timers.set(++id, { at: now + ms, f, a, every: Math.max(1, ms) }); return id; };
  window.clearTimeout = window.clearInterval = (i) => { timers.delete(i); };
  window.stepFrames = (n) => {
    for (; n > 0; n--) {
      now += 1000 / 60;
      for (const [k, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now && timers.has(k)) { if (t.every) t.at += t.every; else timers.delete(k); t.f(...t.a); }
      const q = frames; frames = []; q.forEach((r) => r.f(now));
    }
  };
  localStorage.setItem('lantern-coast-v1', JSON.stringify(s));
}, save);
const game = await ctx.newPage();
game.on('pageerror', (e) => { throw e; });
await game.goto(url + '/');
for (let i = 0; !(await game.evaluate(() => { stepFrames(1); return !!(window.App && App.G); })); i++) {
  if (i > 600) throw new Error('the game did not start');
  await new Promise((ok) => setTimeout(ok, 50));
}
await game.addStyleTag({ content: '#big,#bubble,#rules,#pvg,.pill,#pill,#hud,#bottom,#tops,#pv,#held{visibility:hidden!important}' });
await game.evaluate(() => document.fonts.ready.then(() => {}));
const stage = await game.evaluate(() => {
  const quiet = () => { LCUI.messagesReset(); LCUI.hideBubble(); App.G.countdown = 999; App.G.offer = null; App.G.lives = 20; };
  LCUI.startRun('night', 9);
  const go = document.getElementById('lo-go'); if (go) go.click();
  quiet(); stepFrames(30);
  const G = App.G;
  G.shells = 99999;
  for (const [type, c, r] of [['harpoon', 6, 5], ['mortar', 8, 5], ['net', 8, 6], ['harpoon', 10, 4], ['lamppost', 10, 6], ['net', 11, 6], ['harpoon', 12, 4]]) {
    if (!LC.place(G, type, c, r)) throw new Error('could not place ' + type + ' at ' + c + ',' + r);
  }
  stepFrames(90); // the towers land

  // Call a wave, let enough fog arrive, then line it up along the stretch of lane in the picture.
  // Positions are distances along the low-tide route; the group around 25-28 is the one the burst hits.
  G.wave = 6; LC.startWave(G);
  const spots = [31.4, 29.2, 27.4, 26.6, 25.9, 25.1, 23.2, 21.0, 19.0];
  const alive = () => G.enemies.filter((e) => !e.dead);
  for (let i = 0; alive().length < spots.length; i++) {
    if (i > 3600) throw new Error('not enough fog arrived');
    G.towers.forEach((t) => { t.cd = 1; }); G.lives = 20; LC.step(G, 1 / 60); G.ev.length = 0;
  }
  const fog = alive().sort((a, b) => b.s - a.s);
  fog.forEach((e, i) => { if (i < spots.length) e.s = spots[i]; else e.dead = true; });
  G.towers.forEach((t) => { t.cd = 0; });
  quiet(); stepFrames(20);
  G.ab.charges = 2;
  LC.castSpot(G, 9.5, 5.7);
  stepFrames(10); // the cone and its circle are on screen
  quiet();
  const q = document.getElementById('cv').getBoundingClientRect(), T = LCR.L.T;
  return { x: q.left + (LCR.L.cx || 0), y: q.top - (LCR.L.cy || 0), T, lampX: LC.LAMP_POS.x, lampY: LC.LAMP_POS.y };
});
const coast = 'data:image/png;base64,' + (await game.screenshot()).toString('base64');
await ctx.close();

// Crop to the battle and the lighthouse, in map tiles: the sea above stays free for the title.
const CROP = { col: 3.45, row: 1.31, cols: 13.3 };
const k = 1200 / (CROP.cols * stage.T);
const left = -(stage.x + CROP.col * stage.T) * k, top = -(stage.y + CROP.row * stage.T) * k;
const lamp = { x: left + (stage.x + stage.lampX * stage.T) * k, y: top + (stage.y + stage.lampY * stage.T) * k };

const pg = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await pg.goto(url + '/share');
await pg.evaluate(({ coast, left, top, width, height, lamp }) => {
  const line = (y, font, color, extra, text) => `<div style="position:absolute;left:0;right:0;top:${y}px;text-align:center;white-space:nowrap;font:${font} Fredoka;color:${color};${extra}">${text}</div>`;
  document.body.innerHTML = '<div style="width:1200px;height:630px;position:relative;overflow:hidden;background:#0A1226">' +
    `<img src="${coast}" style="position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px">` +
    '<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(11,21,48,.9) 0%,rgba(11,21,48,.72) 24%,rgba(11,21,48,.36) 37%,rgba(11,21,48,0) 48%)"></div>' +
    '<div style="position:absolute;left:60px;top:126px;width:1080px;height:146px;background:radial-gradient(ellipse closest-side,rgba(9,17,40,.82),rgba(9,17,40,.74) 58%,rgba(9,17,40,0))"></div>' +
    `<div style="position:absolute;left:${lamp.x - 110}px;top:${lamp.y - 110}px;width:220px;height:220px;mix-blend-mode:screen;background:radial-gradient(circle closest-side,rgba(255,190,95,.24),rgba(255,190,95,.13) 45%,rgba(255,190,95,0))"></div>` +
    line(6, '700 122px/1.1', '#FFE3A0', 'text-shadow:0 7px 0 #0B1530,0 0 48px rgba(255,200,110,.45)', 'Lantern Coast') +
    line(139, '600 40px/1.2', '#fff', 'text-shadow:0 3px 0 #0B1530,0 2px 14px #0B1530', 'Keep the light on. Bring the lost boats home.') +
    line(188, '600 37px/1.2', '#FFE3A0', 'text-shadow:0 3px 0 #0B1530,0 2px 12px #0B1530', 'A cozy tower defense game') +
    '</div>';
}, { coast, left, top, width: 956 * k, height: 440 * k, lamp });
const fontOk = await pg.evaluate(async () => {
  const faces = await Promise.all(['600 40px Fredoka', '700 122px Fredoka'].map((f) => document.fonts.load(f)));
  await document.images[0].decode();
  return faces.every((f) => f.length > 0);
});
if (!fontOk) throw new Error('Fredoka did not load from Google Fonts: share.png not written');
await pg.waitForTimeout(200);
await pg.screenshot({ path: path.join(out, 'share.png') });
await browser.close();
server.close();
console.log('wrote', fs.readdirSync(out).join(', '));
