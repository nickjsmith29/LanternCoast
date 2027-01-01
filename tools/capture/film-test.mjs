#!/usr/bin/env node
// Tests the filming page against the game it was made from: node film-test.mjs <packed index.html> <film page.html>
// Time is the recorder's virtual clock (inject.js), so the checks are the same on any computer. About 4 minutes.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { serve } from './record.mjs';
import { HERE } from './packed.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [gameFile, filmFile] = process.argv.slice(2);
if (!filmFile) { console.error('usage: film-test.mjs <packed index.html> <film page.html>'); process.exit(2); }

let failed = 0;
const say = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`); };
const game = await serve(fs.readFileSync(gameFile, 'utf8')), film = await serve(fs.readFileSync(filmFile, 'utf8'));
const browser = await chromium.launch();
const errors = [], outside = [];
const KEY = 'lantern-coast-v1';
const SAVE = { v: 2, pearls: 77, upgrades: {}, seen: {}, muted: true, runs: 3, installId: '000000000000000000000000', tutorialDone: true, campaign: { won: { 1: 3, 2: 3 }, log: { enemies: {}, towers: {} }, v: 1 } };

async function open(server, query = '', { save, size = [1280, 720], before } = {}) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, serviceWorkers: 'block' });
  await context.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith(server.url) || /^(data|blob):/.test(u)) return r.continue(); outside.push(u); return r.abort(); });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  if (before) { await page.goto(server.url + 'blank'); await page.evaluate(before); } // a 404 page of the same origin: no game, real storage
  await page.addInitScript(`window.__lccapBoot = ${JSON.stringify({ seed: 5, save })};`);
  await page.addInitScript({ path: path.join(HERE, 'inject.js') });
  await page.goto(server.url + query, { waitUntil: 'load' });
  const advance = (frames) => page.evaluate(async (n) => { for (let i = 0; i < n; i++) await window.__lccap.advance(16.6667); }, frames);
  for (let i = 0; ; i++) {
    await advance(1);
    if (await page.evaluate((film) => (film ? window.__film.ready : !!(window.App && window.App.G && !document.getElementById('boot'))), query.includes('capture='))) break;
    if (i > 900) throw new Error(`${query || 'page'} did not start: ${errors.join(' | ')}`);
    await new Promise((ok) => setTimeout(ok, 5));
  }
  return { page, context, advance, state: () => page.evaluate(() => window.__film.state()) };
}
const rawStorage = async (context, url) => { const p = await context.newPage(); await p.goto(url + 'blank'); const s = await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())); await p.close(); return s; };

// ---- no parameter: the game ----
{
  const runs = [];
  for (const server of [game, film]) {
    const s = await open(server, '', { save: SAVE });
    await s.advance(100000 / 16.6667 - 900 | 0); await s.advance(1);
    const now = await s.page.evaluate(() => window.__lccap.now());
    await s.page.evaluate((t) => window.__lccap.advance(100000 - t), now); // the same virtual moment for both, whatever loading took
    await s.advance(60);
    runs.push({
      png: await s.page.screenshot(), title: await s.page.title(), pearls: await s.page.evaluate(() => window.LCS.data.pearls), storage: await rawStorage(s.context, server.url),
      film: await s.page.evaluate(() => ({ cfg: !!window.__filmCfg, bare: !!window.__filmBare, cls: document.documentElement.className })),
    });
    await s.context.close();
  }
  const [a, b] = runs, strip = (s) => s.replace(/\d{10,}/g, '#');
  say(a.title === b.title, `no parameter: the tab title is the game's own (${b.title})`);
  say(a.pearls === 77 && b.pearls === 77, 'no parameter: the saved game is read');
  say(/lantern-coast-v1/.test(b.storage) && /installId/.test(b.storage) && strip(a.storage) === strip(b.storage), 'no parameter: the save is written as the game writes it');
  say(!b.film.cfg && !b.film.bare && !/film-/.test(b.film.cls) && a.png.equals(b.png), 'no parameter: same picture as the unmodified game, nothing of the filming page switched on');
}

// ---- capture=flood ----
const SENTINEL = `localStorage.setItem('${KEY}', '{"pearls":123}'); localStorage.setItem('untouched', '1')`;
{
  const s = await open(film, '?capture=flood', { before: SENTINEL });
  const before = await rawStorage(s.context, film.url);
  say(await s.page.title() === 'Lantern Coast filming page (staged scene)', 'title says it is a staged scene');

  // record every fog's place on every frame
  await s.page.evaluate(() => {
    const seen = new Map(), m = (window.__m = { step: 0, turn: 0, turned: 0, low: null, onLane: new Set() });
    window.__go = async (frames) => {
      for (let i = 0; i < frames; i++) {
        await window.__lccap.advance(16.6667);
        for (const e of window.App.G.enemies) {
          const p = seen.get(e.id);
          if (p) {
            const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
            m.step = Math.max(m.step, d);
            if (d > 1e-5) {
              if (p.dx !== undefined) {
                const a = Math.abs(Math.atan2(p.dx * dy - p.dy * dx, p.dx * dx + p.dy * dy)) * 180 / Math.PI;
                m.turn = Math.max(m.turn, a);
                if (m.low && m.low.has(e.id) && e.route === 'high') m.turned = Math.max(m.turned, a); // from the moment it is rerouted
              }
              p.dx = dx; p.dy = dy;
            }
            p.x = e.x; p.y = e.y;
          } else seen.set(e.id, { x: e.x, y: e.y });
          if (m.low && m.low.has(e.id) && e.x > 6 && e.y < 2) m.onLane.add(e.id);
        }
      }
    };
  });
  const go = (n) => s.page.evaluate((n) => window.__go(n), n);
  await go(180);
  let st = await s.state();
  say(st.fog.total >= 12 && st.fog.high === 0 && st.tide === 'low' && st.lane === null, `before the flood: ${st.fog.total} fog on the sand road, low tide`);
  await s.page.evaluate(() => { window.__m.low = new Set(window.App.G.enemies.map((e) => e.id)); });
  await s.page.keyboard.press('f');
  await go(150);
  await s.page.keyboard.press('b'); await go(60);
  const casts = () => s.page.evaluate(() => window.App.G.st.casts);
  const one = await casts();
  await s.page.keyboard.press('b'); await go(60);
  await s.page.keyboard.press('b'); await go(420);
  say(one === 1 && await casts() === 3, `B casts three times (${await casts()})`);
  st = await s.state();
  const m = await s.page.evaluate(() => ({ step: window.__m.step, turn: window.__m.turn, turned: window.__m.turned, onLane: window.__m.onLane.size }));
  say(st.tide === 'high' && st.turned >= 10 && m.onLane >= 10, `after: ${st.turned} fog turned, ${m.onLane} of the fog from before the flood seen out on the water lane`);
  say(m.step > 0 && m.step < 0.03, `no teleport: the longest move in one frame is ${m.step.toFixed(4)} tiles`);
  say(m.turn < 95 && m.turned < 30, `no reversal: the sharpest change of heading in one frame is ${m.turned.toFixed(1)} degrees for the fog that turned, ${m.turn.toFixed(1)} for any fog (the game's own square corners)`);
  say(st.fog.total > 0 && st.phase === 'wave', `the scene is still going after ${st.seconds.toFixed(1)} s (${st.fog.total} fog)`);

  // B at the mouse, once it has moved
  await s.page.mouse.move(400, 200); await s.page.mouse.move(960 * 1280 / 1920, 360);
  await s.page.keyboard.press('b');
  const spot = await s.page.evaluate(() => window.App.G.spot);
  say(!!spot && Math.abs(spot.x - 8) < 0.05 && Math.abs(spot.y - 4) < 0.05, `B casts at the mouse when it has just moved (${spot && [spot.x, spot.y].join(', ')})`);
  await s.advance(60);
  // pause, then restart
  await s.page.keyboard.press('p'); const held = (await s.state()).seconds; await s.advance(30);
  say((await s.state()).seconds === held, 'P pauses');
  await s.page.keyboard.press('p');
  const at = () => s.page.evaluate(async () => {
    while (window.__film.state().seconds < 2 - 1e-6) await window.__lccap.advance(16.6667);
    return window.__lccapState.text(window.LC, window.App.G);
  });
  await s.page.keyboard.press('r'); const a = await at();
  await s.page.keyboard.press('f'); await s.advance(200);
  await s.page.keyboard.press('r'); const b = await at();
  say(a === b && (await s.state()).tide === 'low', `R restores the same state (${a.length} bytes after 2 s)`);
  await s.page.keyboard.press('p'); await s.page.keyboard.press('r'); await s.advance(30);
  say((await s.state()).seconds === 0, 'R while paused restarts and stays paused');
  await s.page.keyboard.press('p');
  await s.page.keyboard.press('h');
  say(await s.page.locator('#b-next').isVisible() || await s.page.locator('#stats').isVisible(), 'H shows the interface');
  await s.page.keyboard.press('h');
  say(!(await s.page.locator('#stats').isVisible()), 'H hides it again');
  say(before === await rawStorage(s.context, film.url), 'capture: the player\'s own storage is untouched');
  await s.context.close();
}
// however long the scene idles: the crowd stays the same size, and the flood leaves nobody on the old road
for (const wait of [3, 60]) {
  const s = await open(film, '?capture=flood', { size: [960, 540] });
  const counts = [];
  for (let i = 0; i < wait * 2; i++) { await s.advance(30); counts.push((await s.state()).fog.total); }
  if (wait === 60) say(Math.min(...counts) >= 24 && Math.max(...counts) <= 30, `crowd over ${wait} s of idling: ${Math.min(...counts)} to ${Math.max(...counts)} fog`);
  const there = (await s.state()).list.map((e) => e.id);
  await s.page.keyboard.press('f');
  for (let i = 0; i < 30 && (i < 2 || (await s.state()).sweeping); i++) await s.advance(30);
  const st = await s.state(), stayed = st.list.filter((e) => there.includes(e.id) && !e.turned).length;
  say(!st.sweeping && st.fog.low === 0 && stayed === 0 && st.turned >= 10, `flood after ${wait} s: ${there.length} fog there, ${st.turned} turned, ${st.fog.low} left on the sand road after the sweep`);
  await s.context.close();
}
// a tap must not shorten the sweep, with the interface up so the taps reach the game
{
  const lengths = [];
  for (const tap of [false, true]) {
    const s = await open(film, '?capture=flood&hud=1&auto=1');
    let frames = 0, started = false;
    for (let i = 0; i < 400; i++) {
      await s.advance(1);
      if ((await s.state()).sweeping) { started = true; frames++; if (tap && frames % 10 === 1) await s.page.mouse.click(900, 120); } else if (started) break;
    }
    lengths.push(frames);
    await s.context.close();
  }
  say(lengths[0] > 100 && lengths[0] === lengths[1], `taps do not speed the sweep up (${lengths[0]} frames without, ${lengths[1]} with)`);
}
// upright: zoomed on the turn, or the whole board with &wide=1
for (const [query, tile] of [['?capture=flood', 108], ['?capture=flood&wide=1', 67.5]]) {
  const s = await open(film, query, { size: [1080, 1920] });
  await s.advance(60);
  const r = await s.page.evaluate(() => ({ held: window.LCHold.held(), rotate: getComputedStyle(document.getElementById('rotate')).display, T: window.LCR.L.T, ox: window.LCR.L.ox }));
  say(!r.held && r.rotate === 'none' && r.T === tile && r.ox === 0 && (await s.state()).seconds > 0.5, `upright${query.includes('wide') ? ' &wide=1' : ''}: ${r.T} px tiles, no "turn your phone" hold`);
  await s.context.close();
}
// ---- capture=real: nothing staged ----
{
  const s = await open(film, '?capture=real', { before: SENTINEL });
  const before = await rawStorage(s.context, film.url);
  let st = await s.state();
  say(st.wave === 3 && st.tide === 'low' && st.fog.total > 2, `real: starts in wave 3 at low tide with ${st.fog.total} fog on the road`);
  let frames = 0;
  for (; frames < 3600 && !(st.wave === 4 && st.fog.high > 2); frames += 60) { await s.advance(60); st = await s.state(); }
  say(st.wave === 4 && st.tide === 'high' && st.fog.high > 0 && st.fog.low === 0 && st.turned === 0, `real: the tide turns by the game's rule and wave 4 takes the water lane (${st.fog.high} fog, none rerouted)`);
  const ab = () => s.page.evaluate(() => ({ charges: window.App.G.ab.charges, casts: window.App.G.st.casts, card: !!window.App.G.offer }));
  const had = await ab();
  for (let i = 0; i < 5; i++) { await s.page.keyboard.press('b'); await s.advance(40); }
  const has = await ab();
  say(!has.card && has.casts - had.casts <= had.charges, `real: no card, and B only spends the game's own charges (${had.charges} held, ${has.casts - had.casts} cast in five presses)`);
  say(before === await rawStorage(s.context, film.url), 'real: the player\'s own storage is untouched');
  await s.context.close();
}
say(!errors.length, `no page errors${errors.length ? `: ${errors.slice(0, 5).join(' | ')}` : ''}`);
say(!outside.length, `no outside requests${outside.length ? `: ${outside.slice(0, 5).join(' ')}` : ''}`);
await browser.close(); await game.close(); await film.close();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exitCode = failed ? 1 : 0;
