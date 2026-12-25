// Night map check: every boat has its own water, and nothing on the painting covers anything else.
//   node tools/build.mjs && node tools/map-check.mjs [--shots dir]
// Controls, lanterns, stars, Pip and the card are measured from the page itself, not from the layout's own estimates.
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const { chromium } = playwright;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = 'file://' + path.join(process.env.LC_OUT || path.join(root, 'dist'), 'lantern-coast.html');
const SIZES = [[1920, 1080, 0], [844, 390, 0], [667, 375, 0], [932, 430, 0], [844, 390, 59], [932, 430, 59], [667, 375, 59], [1280, 800, 0], [852, 393, 0], [852, 393, 59]];
const MIN_AIR = 4, MAX_STEP = 6; // px of clear water between boats; px between a villager and their own building
const PROGRESS = [0, 1, 3, 5, 7, 8, 11, 12, 16, 20, 25, 27, 28];
const browser = await chromium.launch();
async function check([W, H, notch]) {
  const tag = W + 'x' + H + (notch ? ' notch' : ''), bad = new Set();
  let sizes = null;
  for (const won of PROGRESS) {
    const w = {}; for (let i = 1; i <= won; i++) w[i] = i % 4 === 0 ? 2 : 3;
    const save = { pearls: 60, upgrades: won % 2 ? {} : { chapel: 1, netloft: 1, lamp: 1, seawall: 1, shipwright: 1 }, tutorialDone: true, seen: {}, runs: won, campaign: { won: w, log: { enemies: {}, towers: {} }, v: 1 }, dailyBest: {}, v: 2, analyticsOff: true };
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await ctx.addInitScript(([s, n]) => { if (n) window.__lcInsets = { t: 0, r: n, b: 21, l: n }; localStorage.setItem('lantern-coast-v1', JSON.stringify(s)); }, [save, notch]);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => bad.add('page error: ' + e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.App && window.App.G && !document.getElementById('boot'), null, { timeout: 30000 }); // the opening lies over everything until it has gone
    await page.evaluate(() => LCUI.showNights());
    for (let ci = 0; ci < 3; ci++) {
      await page.evaluate((ci) => {
        for (let i = 0; i < 2; i++) { const c = +document.querySelector('.ns-coast.on').dataset.c; if (c === ci) break; document.querySelector(c < ci ? '.ns-arrow.nxt' : '.ns-arrow.prev').click(); }
        const on = +document.querySelector('.ns-coast.on').dataset.c; if (on !== ci) document.querySelector(on < ci ? '.ns-arrow.nxt' : '.ns-arrow.prev').click();
      }, ci);
      await page.waitForTimeout(340);
      const r = await page.evaluate(([ci, W, H, MIN_AIR, MAX_STEP]) => {
        const K = LCUI.mapKit, g = K.geom(), o = K.layout(ci, g), L = K.land(ci, g), C = K.coasts[ci], out = [];
        const box = (e) => { const q = e.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; };
        const over = (a, b, t = 0.5) => a[0] < b[2] - t && a[2] > b[0] + t && a[1] < b[3] - t && a[3] > b[1] + t;
        const pane = document.querySelector('.ns-coast.on');
        const solid = [];
        pane.querySelectorAll('.nc .node').forEach((e) => solid.push(['lantern ' + e.parentNode.dataset.n, box(e)]));
        pane.querySelectorAll('.nc .ms, .nc .emb, .nc .tz').forEach((e) => solid.push([e.getAttribute('class') + ' ' + e.parentNode.dataset.n, box(e)]));
        // stars hang under a lantern once it's won, so their place is kept from the start
        const k = g.k; K.frameOf(C, g).nodes.forEach((p, i) => solid.push(['stars-to-be ' + (C.first + i), [p.x - 21 * k, p.y + 18 * k, p.x + 21 * k, p.y + 35 * k]]));
        const hud = [];
        document.querySelectorAll('.ns-top h1, .ns-top .boats, .ns-chips, #ns-set, .ns-bar, .ns-bar .streak, .ns-arrow:not([hidden]), .ns-dots').forEach((e) => hud.push([e.className || e.tagName, box(e)]));
        // every card this coast can show (the tallest matters)
        const cards = [];
        const nodes = [...pane.querySelectorAll('.nc')];
        nodes.concat(nodes[0]).forEach((b) => { if (b.classList.contains('sel')) return; b.click(); cards.push(['card ' + b.dataset.n, box(document.getElementById('ns-card'))]); });
        const all = solid.concat(hud, cards);
        // the Settings gear: there, 40px to the finger, and clear of the title, the boat count and the coast dots
        const gear = document.getElementById('ns-set');
        if (!gear) out.push(`coast ${ci}: no Settings gear`);
        else {
          const q = box(gear), x = (q[0] + q[2]) / 2, y = (q[1] + q[3]) / 2;
          if (![[0, -19.5], [0, 19.5], [-19.5, 0], [19.5, 0]].every(([a, b]) => { const e = document.elementFromPoint(x + a, y + b); return e && e.closest('#ns-set'); })) out.push(`coast ${ci}: the gear's tap area is under 40px (${[[0, -19.5], [0, 19.5], [-19.5, 0], [19.5, 0]].map(([a, b]) => { const e = document.elementFromPoint(x + a, y + b); return e ? e.id || e.getAttribute('class') || e.tagName : 'none'; }).join('|')} at ${Math.round(q[0])},${Math.round(q[1])},${Math.round(q[2])})`);
          if (q[2] > W || q[1] < 0) out.push(`coast ${ci}: the gear is off screen`);
          document.querySelectorAll('.ns-top h1, .ns-top .boats, .ns-dots').forEach((e) => { if (over(q, box(e))) out.push(`coast ${ci}: the gear is on ${e.className || e.tagName}`); });
        }
        const spots = K.spots(ci, g), bb = (b) => [b.x - 0.54 * b.size, b.y - 0.78 * b.size, b.x + 0.58 * b.size, b.y + 0.13 * b.size];
        if (spots.length !== C.at.length) out.push(`coast ${ci}: ${spots.length} of ${C.at.length} moorings`);
        const wet = (x, y) => { const row = L.rows[Math.floor(y / g.T)], ch = row && row.charAt(Math.floor(x / g.T)); return ch === 'W' || ch === 'D'; };
        const things = o.houses.map((h) => [h.id, [h.x - h.s * 0.42, h.y - h.s * 0.42, h.x + h.s * 0.42, h.y + h.s * 0.4]])
          .concat(o.folk.map((p) => [p.name, [p.x - p.h * 0.34, p.y - p.h, p.x + p.h * 0.34, p.y]]))
          .concat([['lighthouse', [o.light.x - o.light.s * 0.3, o.light.y - o.light.s * 0.6, o.light.x + o.light.s * 0.3, o.light.y + o.light.s * 0.4]]])
          .concat(o.pier ? [['pier lamp', o.pier.box]] : []);
        const decks = o.pier ? o.pier.deck.map((q) => ['pier planks', q]) : [];
        spots.forEach((s, i) => {
          const a = bb(s), name = `coast ${ci} boat ${s.k}`;
          if (s.size < 23) out.push(`${name}: only ${s.size}px long`);
          if (a[0] < 0 || a[1] < 0 || a[2] > W || a[3] > H) out.push(`${name}: off screen`);
          if (!wet(s.x - 0.48 * s.size, s.y) || !wet(s.x, s.y) || !wet(s.x + 0.5 * s.size, s.y)) out.push(`${name}: on land`);
          spots.slice(i + 1).forEach((t) => {
            const q = bb(t), air = Math.max(Math.max(a[0], q[0]) - Math.min(a[2], q[2]), Math.max(a[1], q[1]) - Math.min(a[3], q[3]));
            if (air < MIN_AIR) out.push(`${name} only ${Math.round(air)}px from boat ${t.k}`);
          });
          all.concat(things, decks).forEach(([n, q]) => { if (over(a, q)) out.push(`${name} overlaps ${n}`); });
          L.road.forEach((q) => { if (q.x > a[0] && q.x < a[2] && q.y > a[1] && q.y < a[3]) out.push(`${name} on the road`); });
        });
        // buildings and people: all there, all in the open
        const named = o.houses.filter((h) => h.id !== 'cottage').map((h) => h.id);
        if (new Set(named).size !== 5 || named.length !== 5) out.push(`coast ${ci}: buildings ${named.join(',')}`);
        if (ci === 0 && o.folk.length !== 5) out.push(`villagers: ${o.folk.length} of 5`);
        if (ci === 2 && (o.folk.length !== 1 || !o.pier)) out.push('Nan or her pier is missing');
        things.forEach(([n, q], i) => {
          if (q[0] < 0 || q[1] < 0 || q[2] > W || q[3] > H) out.push(`coast ${ci} ${n} is off screen`);
          all.forEach(([m, b]) => { if (over(q, b, 2) && !(n === 'lighthouse' && /emb|lantern|stars/.test(m))) out.push(`coast ${ci} ${n} covered by ${m}`); });
          things.slice(i + 1).forEach(([m, b]) => { if (over(q, b, 3)) out.push(`coast ${ci} ${n} overlaps ${m}`); });
        });
        // every house and villager stands on land (Nan has her own planks). A rock in the sea with fewer than two land
        // neighbours is painted as water.
        const at = (c, r) => L.rows[Math.max(0, Math.min(L.rows.length - 1, r))].charAt(Math.max(0, Math.min(L.rows[0].length - 1, c)));
        const dryCell = (c, r) => !'WDR'.includes(at(c, r));
        const sea = (x, y) => { const c = Math.floor(x / g.T), r = Math.floor(y / g.T); return !dryCell(c, r) && (at(c, r) !== 'R' || [[0, -1], [0, 1], [-1, 0], [1, 0]].filter(([a, b]) => dryCell(c + a, r + b)).length < 2); };
        o.houses.forEach((h) => { if ([[-0.33, 0.38], [0, 0.38], [0.33, 0.38], [0, 0.1]].some(([x, y]) => sea(h.x + x * h.s, h.y + y * h.s))) out.push(`coast ${ci} ${h.id} stands in the sea`); });
        o.folk.forEach((p) => { if (p.name !== 'nan' && sea(p.x, p.y - 2)) out.push(`coast ${ci} ${p.name} stands in the sea`); });
        // villagers stand right by their own building, Nan by the last lighthouse, and the seawall holds back the water
        const step = (p, q) => Math.max(q[0] - (p.x + p.h * 0.36), p.x - p.h * 0.36 - q[2], q[1] - p.y, p.y - p.h - q[3]);
        o.folk.forEach((p) => {
          const home = p.name === 'nan' ? things.find((t) => t[0] === 'lighthouse')[1] : (() => {
            const h = o.houses.find((h) => h.id === LCStory.VILLAGERS[p.night].building);
            return h && [h.x - h.s * 0.47, h.y - h.s * 0.46, h.x + h.s * 0.47, h.y + h.s * 0.44];
          })();
          if (!home || step(p, home) > MAX_STEP) out.push(`coast ${ci} ${p.name} stands away from home`);
        });
        o.houses.filter((h) => h.id === 'seawall').forEach((h) => {
          const r = h.s * 0.5 + g.T * 0.5;
          if (![[0, -1], [-1, 0], [1, 0], [0, 1], [-0.7, -0.7], [0.7, -0.7]].some(([x, y]) => wet(h.x + x * r, h.y + y * r))) out.push(`coast ${ci} seawall is away from the water`);
        });
        const pip = pane.querySelector('.pip');
        if (pip) {
          const p = box(pip);
          spots.filter((s) => LCUI.camp.won(s.k)).forEach((s) => { if (over(p, bb(s), 3)) out.push(`Pip on boat ${s.k}`); });
          things.forEach(([n, q]) => { if (over(p, q, 5)) out.push(`Pip on ${n}`); });
          solid.filter((q) => !q[0].startsWith('stars-to-be') && !/tz/.test(q[0])).forEach(([n, q]) => { if (!n.endsWith(' ' + pip.parentNode.dataset.n) && over(p, q, 3)) out.push(`Pip on ${n}`); });
          hud.forEach(([n, q]) => { if (over(p, q, -3)) out.push(`Pip touches ${n}`); });
          // the reward badge, his own lantern's too: both are round
          pane.querySelectorAll('.nc .tz').forEach((e) => {
            const q = box(e), d = Math.hypot((p[0] + p[2] - q[0] - q[2]) / 2, (p[1] + p[3] - q[1] - q[3]) / 2);
            if (d < (p[2] - p[0] + q[2] - q[0]) / 2 - 1) out.push(`Pip covers the reward badge on ${e.parentNode.dataset.n}`);
          });
        }
        const fog = pane.querySelector('.ns-oldfog');
        if (fog) {
          const q = box(fog), in_ = [q[0] + (q[2] - q[0]) * 0.14, q[1], q[2] - (q[2] - q[0]) * 0.14, q[3]];
          all.forEach(([n, b]) => { if (over(in_, b, 2)) out.push(`coast ${ci} Old Fog covers ${n}`); });
        }
        return { out, size: spots.length ? spots[0].size : 0 };
      }, [ci, W, H, MIN_AIR, MAX_STEP]);
      r.out.filter((m) => H < 500 || /stands in the sea/.test(m)).forEach((m) => bad.add(`won ${won}: ${m}`));
      sizes = sizes || []; sizes[ci] = r.size;
    }
    await ctx.close();
  }
  // the same complaint at several points of progress is one line
  const lines = new Map();
  bad.forEach((m) => { const [at, ...rest] = m.split(': '); const t = rest.join(': '); lines.set(t, (lines.get(t) || []).concat(at.replace('won ', ''))); });
  const report = [`${lines.size ? 'FAIL' : 'ok  '} ${tag}: boat lengths ${sizes.join(', ')}px`]
    .concat([...lines].slice(0, 30).map(([t, at]) => '     ' + t + ' (won ' + at.slice(0, 4).join(', ') + (at.length > 4 ? ', ...' : '') + ')'));
  return { report: report.join('\n'), ok: !lines.size };
}
const done = await Promise.all(SIZES.map(check));
done.forEach((r) => console.log(r.report));
const fail = done.filter((r) => !r.ok).length;
await browser.close();
process.exit(fail ? 1 : 0);
