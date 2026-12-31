// Compares what the battle screen SHOWS with what the game ALLOWS, in a real page with real clicks.
//   LC_OUT=/tmp/b node tools/build.mjs ; serve /tmp/b over http ; node tools/critic/shown-check.mjs URL OUTDIR
//   --only lights,ring,range,panel,hud,cards   run some sections only (lights = build lights and move marks)
//   --sabotage NAME                            break one thing in the served page (in memory) to see its check fail
//   --prove                                    run every sabotage and confirm each one adds a FAIL
// Sections:
//   lights  every cell that carries a light (read from the canvas draw calls, checked against pixels) against every cell where a
//           real tap opens the build ring; the same for the marks shown while each tower type is being moved. Every light on a land spot
//           must also change the brightness of its spot by a measured minimum, so a light that is drawn but barely there fails.
//           When they come and go is checked too: Start with no tower, the first run's opening, a tap with too few shells, a tower
//           panel after the flood, and, on an untouched page with real fades, the light level over time
//           Lights are up only when they can help, so each of those times is checked (after a wrong tap, under the open build ring,
//           in the breath as each prep starts on Nights 1-3 and once more after 8 quiet seconds, after 4 quiet seconds for a player with no tower on Nights 1-4, after Night 1's first flood, while a tower is moved), and at rest there
//           must be none
//   ring    towers offered, price shown against shells taken, greyed look against what a tap does, the message on a greyed one
//   range   drawn range circles against the distance at which the tower really acts in the sim
//   panel   tower panel numbers and "next level" line against the sim; Upgrade and Sell against real clicks
//   hud     wave chips, tide count, countdown and call bonus, Burst, Storm Bell, Flotsam and Storm Tide card claims
//   cards   night cards and tower pick screen against the night's data and what a win really pays
// Expected values are measured (run the sim, or click and look), never read from the text or from the constant behind it.
// Exit 1 if any FAIL or MISLEADING line. Screenshots of the first case of each mismatch go to OUTDIR.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf('--' + n); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, v && !v.startsWith('--') ? 2 : 1); return v && !v.startsWith('--') ? v : true; };
const ONLY = flag('only'), SABOTAGE = flag('sabotage'), PROVE = flag('prove');
const [URL_, OUT] = argv;
if (!URL_ || !OUT) { console.log('usage: node tools/critic/shown-check.mjs URL OUTDIR [--only lights,ring,range,panel,hud,cards] [--sabotage NAME] [--prove]'); process.exit(2); }
const SECTIONS = ['lights', 'ring', 'range', 'panel', 'hud', 'cards'];
const want = ONLY ? String(ONLY).split(',') : SECTIONS;
fs.mkdirSync(OUT, { recursive: true });

// ---- known exceptions: still printed, each with the reason it is not counted ----
const KNOWN = [
  // { match: /regex on the line/, why: 'reason' }
];

// ---- sabotages: text replacements in the served page, one per kind of check ----
const S = {
  'hud-thick': { sec: 'hud', add: /Thick fog/, rep: [['G.thickUntil = G.wave + 2;', 'G.thickUntil = G.wave + 3;']] },
  'hud-bounty': { sec: 'hud', add: /Bountiful Sea/, rep: [['rewardMul: rules.bounty ? 1.3 : 1,', 'rewardMul: 1,']] },
  'light-offcentre': { sec: 'lights', add: /off-centre/, rep: [['q.x = q.c * T + T / 2;', 'q.x = q.c * T + T * (i === 3 ? 0.8 : 0.5);']] },
  'light-missing': { sec: 'lights', add: /no light/, rep: [['if (!ok) continue;\n      var kind = spotKind', 'if (!ok || r === 4) continue;\n      var kind = spotKind']] },
  'light-extra': { sec: 'lights', add: /light on a spot where a tap opens no ring/, rep: [['if (!ok) continue;\n      var kind = spotKind', 'if (!ok && r !== 0) continue;\n      var kind = spotKind']] },
  'light-offcell': { sec: 'lights', add: /drawn outside its cell/, rep: [['q.x = q.c * T + T / 2;', 'q.x = q.c * T + T * 1.6;']] },
  'light-invisible': { sec: 'lights', add: /changes no pixels/, rep: [['function drawLights(list, now) {', 'function drawLights(list, now) {\n    ctx.save(); try { ctx.beginPath(); ctx.rect(0, 0, 1, 1); ctx.clip(); drawLights2(list, now); } finally { ctx.restore(); }\n  }\n  function drawLights2(list, now) {']] },
  'light-faint': { sec: 'lights', add: /too faint/, rep: [['q.lv = low + (1 - low) * q.lv;', 'q.lv = 0; q.dim = 0.3;']] },
  'light-rest': { sec: 'lights', add: /lights on the board at rest/, rep: [['else want = nudge(G, ui, t);', 'else want = G.night <= 4 ? 1 : nudge(G, ui, t);']] },
  'light-nobreath': { sec: 'lights', add: /no breath/, rep: [['var len = early && !(G.wave === 0 && G.tutorial && G.night === 1) ? BREATH : 0;', 'var len = 0;']] },
  'light-noring': { sec: 'lights', add: /under the open build ring.*no light/, rep: [['if ((ui.ring && !firstRun(G)) || nope)', 'if (nope)']] },
  'light-nostuck': { sec: 'lights', add: /builds nothing is not shown/, rep: [['BARE = 4', 'BARE = 600']] },
  'light-nostart': { sec: 'lights', add: /Start with no tower/, rep: [['askLights(2.2);', '']] },
  'light-losetip': { sec: 'lights', add: /takes the first tip away/, rep: [["if (bubbleOn() && tut.key !== 'build') {", 'if (bubbleOn()) {']] },
  'light-opening': { sec: 'lights', add: /first run/, rep: [['|| firstRun(G) || G.phase', '|| G.phase']] },
  'light-broke': { sec: 'lights', add: /too few shells/, rep: [['nope = ui.padFlash > now && money', 'nope = ui.padFlash > now']] },
  'light-panel': { sec: 'lights', add: /under an open tower panel/, rep: [['!ui.selected ? ui.ask : null', 'true ? ui.ask : null']] },
  'light-won': { sec: 'lights', add: /night already won/, rep: [['wonNight(G) || firstRun(G)', 'firstRun(G)']] },
  'light-firstonly': { sec: 'lights', add: /before a later wave/, rep: [['var len = early && !(G.wave === 0 && G.tutorial && G.night === 1) ? BREATH : 0;', 'var len = early && !G.wave && !(G.tutorial && G.night === 1) ? BREATH : 0;']] },
  'light-deaf': { sec: 'lights', add: /after a touch/, rep: [['var quiet = t - Math.max(lastTouch, calledAt, pulse.at + len);', 'var quiet = t - Math.max(calledAt, pulse.at + len);']] },
  'light-leaves': { sec: 'lights', add: /do not stay/, rep: [['if (bare) return quiet > BARE ? 1 : 0;', 'if (bare) return quiet > BARE && quiet < BARE + 3 ? 1 : 0;']] },
  'light-again': { sec: 'lights', add: /more than once/, rep: [['return lastTouch > pulse.again ? 0 : swell(t - pulse.again, BREATH);', 'return lastTouch > pulse.again ? 0 : 1;']] },
  'light-snaps': { sec: 'lights', add: /without fading/, rep: [['lit.a = snap ? want :', 'lit.a = true ? want :']] },
  'light-nonice': { sec: 'lights', add: /build one more/, rep: [["else if (key === 'play' && text !== READY) askLights(3, true);", '']] },
  'light-tideforever': { sec: 'lights', add: /after the flood's message has gone/, rep: [['a.until = performance.now() / 1000 + 3;', 'a.until = 1e12;']] },
  'ring-price': { sec: 'ring', add: /price shown/, rep: [["b.querySelector('.rp b').textContent = cost || 'Free';", "b.querySelector('.rp b').textContent = cost ? cost + 5 : 'Free';"]] },
  'ring-grey': { sec: 'ring', add: /greyed|not greyed/, rep: [["b.classList.toggle('no', !res.ok);", "b.classList.toggle('no', false);"]] },
  'ring-offer': { sec: 'ring', add: /offers .* but/, rep: [['return ringTypes(G).filter(function (t) { return LC.cellAllows(G, t, c, r); });', "return ringTypes(G).filter(function (t) { return t === 'harpoon' || LC.cellAllows(G, t, c, r); });"]] },
  'range-circle': { sec: 'range', add: /circle/, rep: [['function rangeCircle(x, y, r, col) {', 'function rangeCircle(x, y, r, col) {\n    r = r * 1.15;']] },
  'range-lamp': { sec: 'range', add: /inner light/, rep: [['ctx.arc(x * T, y * T, q.light * T, 0, 6.283)', 'ctx.arc(x * T, y * T, q.light * T * 1.2, 0, 6.283)']] },
  'range-mortar': { sec: 'range', add: /Mortar inner circle/, rep: [['ctx.arc(x * T, y * T, inner * T, 0, 6.283)', 'ctx.arc(x * T, y * T, inner * T * 1.5, 0, 6.283)']] },
  'panel-sell': { sec: 'panel', add: /Sell shows/, rep: [["$('sell-c').textContent = '+' + LC.sellValue(t);", "$('sell-c').textContent = '+' + (LC.sellValue(t) + 1);"]] },
  'panel-upcost': { sec: 'panel', add: /Upgrade shows/, rep: [["$('up-c').textContent = uc === null ? '' : uc;", "$('up-c').textContent = uc === null ? '' : uc + 5;"]] },
  'panel-stats': { sec: 'panel', add: /damage a shot/, rep: [["'Each shot does ' + L.dmg", "'Each shot does ' + (L.dmg + 1)"]] },
  'panel-next': { sec: 'panel', add: /next level/i, rep: [["'does ' + n.dmg + ' damage'", "'does ' + (n.dmg + 1) + ' damage'"]] },
  'hud-chips': { sec: 'hud', add: /wave preview/, rep: [["ic('enemy-' + t) + g[1] + '</span>'", "ic('enemy-' + t) + (g[1] + 1) + '</span>'"]] },
  'hud-tide': { sec: 'hud', add: /tide count/, rep: [["setText($('v-turns'), turns === null ? '' : String(turns), 'turns');", "setText($('v-turns'), turns === null ? '' : String(turns + 1), 'turns');"]] },
  'hud-countdown': { sec: 'hud', add: /countdown|call bonus/i, rep: [["t2 = 'in ' + Math.max(0, Math.ceil(G.countdown)) + 's \\u00B7 +' + bonus", "t2 = 'in ' + Math.max(0, Math.ceil(G.countdown) + 2) + 's \\u00B7 +' + (bonus + 1)"]] },
  'hud-burst': { sec: 'hud', add: /Burst aim circle/, rep: [['ctx.arc(ui.aim.tx * T, ui.aim.ty * T, burstR(G) * T', 'ctx.arc(ui.aim.tx * T, ui.aim.ty * T, burstR(G) * 1.5 * T']] },
  'hud-pips': { sec: 'hud', add: /Burst charges/, rep: [["(pi < ch ? ' class=\"on\"' : '')", "(pi <= ch ? ' class=\"on\"' : '')"]] },
  'hud-bell': { sec: 'hud', add: /Storm Bell button/, rep: [["Math.ceil(ab.bell) + 's'", "(Math.ceil(ab.bell) + 5) + 's'"]] },
  'hud-lives': { sec: 'hud', add: /lives counter|shell counter/, rep: [["setText($('v-lives'), lives, 'lives');", "setText($('v-lives'), lives + 1, 'lives');"]] },
  'cards-waves': { sec: 'cards', add: /card says .* waves/, rep: [["'</b><em class=\"wv\">' + N.total + ' waves</em>", "'</b><em class=\"wv\">' + (N.total + 1) + ' waves</em>"]] },
  'cards-goal': { sec: 'cards', add: /star goal/, rep: [["'build ' + c.n + ' towers or fewer'", "'build ' + (c.n + 1) + ' towers or fewer'"]] },
  'cards-tide': { sec: 'cards', add: /tide line/, rep: [["var NUM = ['', 'once', 'twice', 'three times',", "var NUM = ['', 'twice', 'three times', 'four times',"]] },
  'cards-reward': { sec: 'cards', add: /pearls/, rep: [["d.pearls += rw.n; G.bonusPearls = rw.n;", "d.pearls += rw.n - 5; G.bonusPearls = rw.n;"]] }
};

if (PROVE) {
  // run each section once clean, then once per sabotage, in child processes: a sabotage passes when it adds a FAIL the clean run did not have
  const { execFileSync } = await import('child_process');
  const run = (args) => { try { return execFileSync(process.execPath, [process.argv[1], URL_, OUT + '/prove', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }); } catch (e) { return (e.stdout || '') + (e.stderr || ''); } };
  const base = {}; let bad = 0;
  for (const [name, sab] of Object.entries(S)) {
    if (!want.includes(sab.sec)) continue;
    base[sab.sec] = base[sab.sec] || new Set(run(['--only', sab.sec]).split('\n'));
    const out = run(['--only', sab.sec, '--sabotage', name]);
    const added = out.split('\n').filter((l) => /^(FAIL|MISLEADING)/.test(l) && !base[sab.sec].has(l) && sab.add.test(l));
    if (!added.length) bad++;
    console.log((added.length ? 'proved    ' : 'NOT PROVED ') + name + (added.length ? '  e.g. ' + added[0].slice(0, 200) : '  ' + out.split('\n').slice(-6).join(' | ')));
  }
  process.exit(bad ? 1 : 0);
}

const T0 = Date.now();
const browser = await playwright.chromium.launch();
const finds = new Map(); // key -> {level, text, wheres}
let shots = 0;
async function report(level, text, where, page) {
  const key = level + '|' + text;
  let f = finds.get(key);
  if (!f) {
    f = { level, text, wheres: [] }; finds.set(key, f);
    if (page && shots < 60) { await page.evaluate(() => window.SC && SC.show()).catch(() => {}); f.shot = OUT + '/' + String(++shots).padStart(2, '0') + '-' + text.replace(/[^a-z0-9]+/gi, '-').slice(0, 60) + '.png'; await page.screenshot({ path: f.shot }); }
  }
  if (where && !f.wheres.includes(where)) f.wheres.push(where);
}
const fail = (text, where, page) => report('FAIL', text, where, page);
const mislead = (text, where, page) => report('MISLEADING', text, where, page);
let checks = 0;

// ---------------- in-page helpers ----------------
function helpers() {
  const SC = (window.SC = {});
  // freeze the game clock: the page keeps drawing and clicking, the sim only moves when a check steps it
  SC.step = LC.step; LC.step = function () {};
  // the page's own loop does not paint (a software canvas is slow and nothing here needs it); checks paint exactly what they read
  const paint = LCR.draw; let held = null;
  LCR.snapLights = true; // no fades here: the lights are all there or not at all
  LCR.draw = function () {}; SC.show = () => paint(App.G, held || App.ui, performance.now() / 1000, true); SC.unhold = () => { held = null; };
  const ctx = document.getElementById('scene').getContext('2d');
  let rec = null, path = [];
  const pt = (x, y) => { const m = ctx.getTransform(); return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; };
  const add = (x, y) => path.push(pt(x, y));
  const box = (ps) => { const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const emit = (op, b, extra) => { if (rec) rec.push({ op, b, ...extra }); };
  const wrap = (name, before) => { const f = ctx[name]; ctx[name] = function () { before.apply(null, arguments); return f.apply(ctx, arguments); }; };
  wrap('beginPath', () => { path = []; });
  wrap('moveTo', add); wrap('lineTo', add);
  wrap('arcTo', (x1, y1, x2, y2) => { add(x1, y1); add(x2, y2); });
  wrap('arc', (x, y, r) => { add(x - r, y - r); add(x + r, y + r); });
  wrap('ellipse', (x, y, rx, ry) => { add(x - rx, y - ry); add(x + rx, y + ry); });
  wrap('rect', (x, y, w, h) => { add(x, y); add(x + w, y + h); });
  wrap('fill', () => { if (path.length) emit('fill', box(path)); });
  wrap('stroke', () => { if (path.length) emit('stroke', box(path), { dash: ctx.getLineDash().length > 0 }); });
  wrap('fillRect', (x, y, w, h) => emit('fillRect', box([pt(x, y), pt(x + w, y + h)])));
  wrap('drawImage', function (img, a, b, c, d, e, f, g, h) { const n = arguments.length; const [x, y, w, hh] = n === 9 ? [e, f, g, h] : n === 5 ? [a, b, c, d] : [a, b, img.width, img.height]; emit('img', box([pt(x, y), pt(x + w, y + hh)])); });
  const seeded = () => { let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; };
  SC.now = 0;
  // draw one frame with the given ui state; returns the primitives painted, in board tile units
  SC.paint = (patch, pixels) => {
    const real = Math.random; seeded();
    const ui = Object.assign({}, App.ui, patch); rec = [];
    paint(App.G, ui, SC.now, true); held = ui;
    const out = rec; rec = null; Math.random = real;
    const L = LCR.L, k = L.dpr, tile = (x, y) => [(x / k - L.ox) / L.T, (y / k - L.oy + L.cy) / L.T];
    const prims = out.map((p) => { const a = tile(p.b[0], p.b[1]), b = tile(p.b[2], p.b[3]); return { op: p.op, dash: p.dash, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, w: b[0] - a[0], h: b[1] - a[1] }; });
    return { prims, img: pixels ? ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height) : null };
  };
  const sig = (p) => [p.op, p.x.toFixed(2), p.y.toFixed(2), p.w.toFixed(2), p.h.toFixed(2), p.dash ? 1 : 0].join();
  const OFF = { overlayOpen: true, hint: null, padFlash: 0, suggest: null, ring: null, placing: null, selected: null, hover: null, aim: null };
  // what `on` paints that the bare board does not
  SC.extra = (on, pixels) => {
    SC.now = performance.now() / 1000;
    // the baseline has the lights cut out altogether, so lights left on at rest cannot cancel themselves out of the comparison
    LCR.noLights = true; SC.paint(OFF); const a = SC.paint(OFF, pixels); LCR.noLights = false;
    const b = SC.paint(on, pixels);
    const n = {}; a.prims.forEach((p) => { n[sig(p)] = (n[sig(p)] || 0) + 1; });
    return { extra: b.prims.filter((p) => { const s = sig(p); if (n[s] > 0) { n[s]--; return false; } return true; }), a: a.img, b: b.img };
  };
  // the marks (lights, outlines, dots) as points, each with whether it changed any pixels
  SC.marks = (on) => {
    const { extra, a, b } = SC.extra(on, true), L = LCR.L, k = L.dpr, marks = [];
    extra.filter((p) => p.w < 2.2 && p.h < 2.2).forEach((p) => { let m = marks.find((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.12); if (!m) marks.push({ x: p.x, y: p.y }); });
    marks.forEach((m) => {
      const px = Math.round((m.x * L.T + L.ox) * k), py = Math.round((m.y * L.T - L.cy + L.oy) * k), R = Math.max(2, Math.round(L.T * 0.34 * k)); let best = 0;
      for (let y = Math.max(0, py - R); y <= Math.min(a.height - 1, py + R); y++) for (let x = Math.max(0, px - R); x <= Math.min(a.width - 1, px + R); x++) {
        const i = (y * a.width + x) * 4, d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
        if (d > best) best = d;
      }
      m.seen = best > 24;
    });
    return marks;
  };
  // how strongly each spot's light stands out: the mean change in brightness, against the same frame without lights, over a small disc on the
  // spot's centre. Taken at a few moments of the twinkle, keeping the faintest, with no finger or mouse near the board to wake lights up.
  SC.glow = (on, spots) => {
    window.dispatchEvent(new Event('pointercancel'));
    const best = spots.map(() => 999);
    for (const t of [100, 101.3, 102.9, 104.2, 105.8]) {
      SC.now = t; LCR.noLights = true; const a = SC.paint(OFF, true).img; LCR.noLights = false; const b = SC.paint(on, true).img, L = LCR.L, k = L.dpr;
      const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      spots.forEach((q, n) => {
        const px = ((q.c + 0.5) * L.T + L.ox) * k, py = ((q.r + 0.5) * L.T - L.cy + L.oy) * k, R = 0.25 * L.T * k; let sum = 0, count = 0;
        for (let y = Math.floor(py - R); y <= py + R; y++) for (let x = Math.floor(px - R); x <= px + R; x++) {
          if (x < 0 || y < 0 || x >= a.width || y >= a.height || Math.hypot(x + 0.5 - px, y + 0.5 - py) > R) continue;
          const i = (y * a.width + x) * 4; sum += Math.abs(lum(b.data, i) - lum(a.data, i)); count++;
        }
        best[n] = Math.min(best[n], count ? sum / count : 0);
      });
    }
    return best;
  };
  SC.circles = (on) => SC.extra(on, false).extra.filter((p) => p.op === 'stroke' && p.dash && Math.abs(p.w - p.h) < 0.05 && p.w > 1.2).map((p) => ({ x: p.x, y: p.y, r: p.w / 2 }));
  // every filled circle that only `on` paints (a tower's circles are filled; the Lamp Post's inner light is one of them)
  SC.discs = (on) => SC.extra(on, false).extra.filter((p) => p.op === 'fill' && Math.abs(p.w - p.h) < 0.05 && p.w > 1.2).map((p) => p.w / 2);
  SC.terrain = (c, r) => (LC.isRouteCell(c, r) ? 'path' : { W: 'water', D: 'deep water', S: 'sand', G: 'grass', R: 'rock', K: 'dock', H: 'house', L: 'lighthouse' }[LC.terrain(c, r)]) + (LC.LAMPS.some((l) => l[0] === c && l[1] === r) ? ' (lamp post)' : '');
  SC.cell = (c, r) => { const q = document.getElementById('cv').getBoundingClientRect(); return [q.left + (c + 0.5) * LCR.L.T, q.top + (r + 0.5) * LCR.L.T - (LCR.L.cy || 0)]; };
  SC.at = (x, y) => { const q = document.getElementById('cv').getBoundingClientRect(); return [q.left + x * LCR.L.T, q.top + y * LCR.L.T - (LCR.L.cy || 0)]; };
  SC.under = (x, y) => { const e = document.elementFromPoint(x, y); return e && e.id === 'cv' ? null : e ? (e.id || (e.closest('[id]') || e).id || e.tagName) : 'off screen'; };
  SC.quiet = () => { LCUI.messagesReset(); LCUI.hideBubble(); LCUI.closeRing(); document.querySelectorAll('.pill').forEach((n) => n.remove()); const u = App.ui; u.selected = u.placing = u.hauling = null; u.hover = null; u.aim = null; u.padFlash = 0; u.hint = null; u.suggest = null; u.ask = null; u.burstArmed = false; u.lensOpen = false; u.paused = false; SC.unhold(); };
  // the first wave of the night that is fought at this tide, or null
  SC.waveAt = (tide) => { const G = App.G; for (let w = 1; w <= Math.min(G.total, 40); w++) if (LC.tideFor(G, w) === tide) return w; return null; };
  SC.tide = (tide) => { const G = App.G, w = SC.waveAt(tide); if (!w) return false; G.wave = w - 1; G.tide = tide; G.tideAnim = tide === 'high' ? 1 : 0; G.phase = 'prep'; G.countdownOn = false; G.offer = null; G.enemies.length = 0; G.queue.length = 0; G.tideTurns = tide === 'high' || w > 1 ? 1 : 0; return true; };
  SC.clearBoard = () => { const G = App.G; G.towers.length = 0; G.grid.forEach((row) => row.fill(null)); };
  const PRI = ['harpoon', 'kelp', 'crabpot', 'bell', 'tidemill', 'mortar', 'net', 'lamppost', 'foghorn'];
  // start a night without any intro; where six towers must be picked, take one of each kind of spot first
  SC.start = (n, opts) => {
    opts = opts || {}; const nd = LC.NIGHTS[n];
    let load = opts.towers;
    if (!load && LCUI.picksTonight(n)) { load = nd.newTower && n < 12 ? [nd.newTower] : []; PRI.forEach((t) => { if (load.length < 6 && nd.towers.includes(t) && !load.includes(t)) load.push(t); }); }
    LCUI.startRun(opts.mode || 'night', n, { quiet: true, loadout: load });
    App.G.lit = {}; SC.quiet();
  };
  SC.coast = (seed, towers) => { LCUI.startRun('uncharted', 0, { seed, loadout: towers || PRI.slice(0, 6) }); App.G.offer = null; SC.quiet(); };
  // ---- a separate game for measuring what a tower really does ----
  SC.lab = (spec, fn) => {
    const map = LC.curMap();
    const G = LC.newGame({ seed: 5, meta: spec.meta || {}, night: 12, towers: LC.TOWER_ORDER, noEvents: true });
    G.night = 0; G.nightDef = null; G.total = 99; G.waves = [null, [['wisp', 1, 1]]]; G.shells = 1e9; G.lives = 1e9;
    const rows = LC.MAP.slice();
    const fill = (ch) => { for (let i = 0; i < LC.MAP.length; i++) LC.MAP[i] = ch.repeat(LC.COLS); };
    const put = (type, level, branch, c, r) => {
      const t = { id: G.nextId++, type, c, r, x: c + 0.5, y: r + 0.5, level, branch, spent: 100, cd: 0, angle: 0, flash: 0, born: 0, buff: 0 };
      G.towers.push(t); G.grid[r][c] = t; return t;
    };
    const dummy = (x, y, o) => {
      o = o || {};
      G.phase = 'wave'; G.wave = 1; G.queue = [{ t: 0, type: 'drifter' }]; G.waveT = 0; SC.step(G, 1e-4);
      const e = G.enemies[G.enemies.length - 1];
      e.d = Object.assign({}, e.d, { armor: 0, hidden: !!o.hidden }); e.hidden = !!o.hidden; e.revealUntil = 0;
      e.R = { pts: [{ x: x - 50, y }, { x: x + 50, y }], cum: [0, 100], len: 100, cells: {}, d0: { dx: 1, dy: 0 }, d1: { dx: 1, dy: 0 } };
      e.s = 50; e.speedMul = 1e-9; // not 0: the sim reads 0 as unset
      e.x = x; e.y = y; e.hp = e.maxhp = 1e9; e.shell = 0;
      G.queue = [{ t: 1e9, type: 'wisp' }];
      return e;
    };
    fill(spec.ground || 'W');
    G.tide = spec.tide || 'low'; G.tideAnim = G.tide === 'high' ? 1 : 0;
    try { return fn({ G, put, dummy, step: (s, each) => { for (let i = 0; i < s * 60; i++) { SC.step(G, 1 / 60); if (each) each(i / 60); } } }); } finally { for (let i = 0; i < rows.length; i++) LC.MAP[i] = rows[i]; LC.useMap(map); }
  };
  // farthest centre-to-centre distance at which tower (type, level, branch) does anything to a fog, by bisection
  SC.reach = (spec) => {
    const acts = (d) => SC.lab(spec, (L) => {
      if (spec.boost) Object.assign(L.G.boost, spec.boost);
      const t = L.put(spec.type, spec.level, spec.branch || 0, 6, 4);
      const hide = spec.what === 'reveal', e = L.dummy(t.x + d, t.y, { hidden: hide }); let hit = false;
      L.step(spec.secs || 4, () => { if (hide ? e.revealUntil > 0 : spec.what === 'lit' ? e.litUntil > 0 : e.hp < 1e9 || e.slowT > 0 || e.snare > 0 || e.s < 49.5) hit = true; });
      return hit;
    });
    let lo = 0, hi = 8, probe = spec.probe || 1.4;
    if (!acts(probe)) return { max: 0, min: 0 };
    lo = probe; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (acts(m)) lo = m; else hi = m; }
    let min = 0; if (!acts(0.05)) { let a = 0.05, b = probe; for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (acts(m)) b = m; else a = m; } min = b; }
    return { max: Math.round(lo * 100) / 100, min: Math.round(min * 100) / 100 };
  };
  // numbers a player could count: damage a hit, hits a second, slow, stun, push, snare, rest, income, splash
  SC.stats = (spec) => SC.lab(spec, (L) => {
    const G = L.G; if (spec.boost) Object.assign(G.boost, spec.boost);
    const out = {}, type = spec.type;
    const t = L.put(type, spec.level, spec.branch || 0, 6, 4);
    if (type === 'tidemill') {
      G.phase = 'wave'; G.wave = 1; G.queue = []; const a = G.shells; SC.step(G, 1 / 60); const withMill = G.shells - a;
      const bare = SC.lab(spec, (M) => { M.G.phase = 'wave'; M.G.wave = 1; M.G.queue = []; const b = M.G.shells; SC.step(M.G, 1 / 60); return M.G.shells - b; });
      out.income = withMill - bare; return out;
    }
    if (type === 'lamppost') {
      const shots = (lamp) => SC.lab(spec, (M) => { const h = M.put('harpoon', 0, 0, 6, 4); if (lamp) M.put('lamppost', spec.level, spec.branch || 0, 7, 4); M.dummy(h.x - 1.5, h.y); let n = 0, hp = 1e9; const e = M.G.enemies[0]; M.step(120, () => { if (e.hp < hp - 1) { n++; hp = e.hp; } }); return n; });
      out.buff = SC.lab(spec, (M) => { const h = M.put('harpoon', 0, 0, 6, 4); M.put('lamppost', spec.level, spec.branch || 0, 7, 4); SC.step(M.G, 1 / 60); return Math.round(h.buff * 100); });
      out.shots = Math.round((shots(true) / shots(false) - 1) * 100);
      const dmg = (lamp) => SC.lab(spec, (M) => { const h = M.put('harpoon', 0, 0, 6, 4); if (lamp) M.put('lamppost', spec.level, spec.branch || 0, 7, 4); const e = M.dummy(h.x, h.y + 1); let d = 0; M.step(3, () => { if (!d && e.hp < 1e9) d = 1e9 - e.hp; }); return d; });
      out.lit = Math.round((dmg(true) / dmg(false) - 1) * 100);
      return out;
    }
    const e = L.dummy(t.x + (type === 'kelp' ? 0 : 1.5), t.y);
    const hits = [], snares = []; let hp = 1e9, slowF = 1, stun = 0, pushed = 0, snaring = false, snareDps = 0;
    L.step(type === 'kelp' ? 30 : 40, (time) => {
      if (e.hp < hp - 1e-6) { hits.push({ t: time, d: hp - e.hp }); hp = e.hp; }
      if (e.slowT > 0) slowF = Math.min(slowF, e.slowF);
      if (e.stun > stun) stun = e.stun;
      if (e.s < 49.9) { if (!pushed) pushed = 50 - e.s; e.s = 50; e.pushes = 0; }
      if (e.snare > 0 && !snaring) { snaring = true; snares.push({ t: time, d: e.snare + 1 / 60 }); } else if (!(e.snare > 0)) snaring = false;
    });
    out.slow = Math.round((1 - slowF) * 100); out.stun = Math.round(stun * 10) / 10; out.push = Math.round(pushed * 10) / 10;
    if (type === 'kelp') {
      out.snare = snares.length ? Math.round(snares[0].d * 10) / 10 : 0;
      // when does the trap take the next one? a second fog walks in just after the first grab
      out.cycle = SC.lab(spec, (M) => { const k = M.put('kelp', spec.level, spec.branch || 0, 6, 4); M.dummy(k.x, k.y); M.step(0.2); const two = M.dummy(k.x, k.y); two.snare = 0; let at = 0; M.step(12, (tm) => { if (!at && two.snare > 0) at = tm; }); return Math.round((at + 0.2) * 10) / 10; });
      const sec = hits.filter((h) => h.t < 1).reduce((s, h) => s + h.d, 0); out.sting = Math.round(sec);
      return out;
    }
    out.dmg = hits.length ? Math.round(hits[0].d * 10) / 10 : 0;
    if (hits.length > 2) out.gap = Math.round((hits[hits.length - 1].t - hits[0].t) / (hits.length - 1) * 100) / 100;
    if (out.gap) out.rate = Math.round(10 / out.gap) / 10;
    if (type === 'mortar' || type === 'net') { // how wide the blast is: a second fog placed beside the aimed one (the aimed one is further along, so it is the target)
      let lo = 0, hi = 4;
      for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; const got = SC.lab(spec, (M) => { if (spec.boost) Object.assign(M.G.boost, spec.boost); const q = M.put(type, spec.level, spec.branch || 0, 6, 4); const a = M.dummy(q.x + 1.5, q.y); a.s = 60; a.R.pts[0].x -= 10; a.R.pts[1].x -= 10; const b = M.dummy(q.x + 1.5, q.y + m); M.step(1.0); return b.hp < 1e9 || b.slowT > 0; }); if (got) lo = m; else hi = m; }
      out.splash = Math.round(lo * 100) / 100;
    }
    return out;
  });
}

// ---------------- page set-up ----------------
const save = (extra) => {
  const won = {}, seen = { firstTower: true, tideSwept: true, tideSpots: true, haultip: true, tidehint: true, bellHint: true, beam1: true, 1: true, 2: true, 3: true };
  for (let i = 1; i <= 28; i++) won[i] = 3;
  ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'].forEach((t) => { seen['t-' + t] = true; });
  ['wisp', 'puff', 'crawler', 'snuffer', 'drifter', 'shellback', 'fogwhale', 'oldfog'].forEach((t) => { seen['pv-' + t] = true; });
  return Object.assign({ pearls: 0, upgrades: {}, perks: {}, tree: {}, tutorialDone: true, muted: true, musicOff: true, analyticsOff: true, seen, runs: 30, normalWins: 1, campaign: { won, log: { enemies: { wisp: true, puff: true, crawler: true, snuffer: true, drifter: true, shellback: true, fogwhale: true, oldfog: true }, towers: {} }, v: 1 }, v: 2 }, extra || {});
};
const errors = [];
async function open(W, H, data, raw) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: 'block' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  if (SABOTAGE) {
    const sab = S[SABOTAGE]; if (!sab) { console.log('unknown sabotage ' + SABOTAGE + ': ' + Object.keys(S).join(', ')); process.exit(2); }
    await ctx.route((u) => u.href.split('?')[0] === new URL(URL_).href.split('?')[0], async (route) => {
      const res = await route.fetch(); let body = await res.text();
      for (const [a, b] of sab.rep) { if (!body.includes(a)) { console.log('SABOTAGE ' + SABOTAGE + ' cannot apply: text not found: ' + a); process.exit(2); } body = body.split(a).join(b); }
      await route.fulfill({ response: res, body });
    });
  }
  await ctx.addInitScript((d) => { localStorage.setItem('lantern-coast-v1', JSON.stringify(d)); }, data || save());
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message + ' @ ' + String(e.stack).split('\n').slice(1, 3).join(' ').trim()));
  // This tool closes rings and panels by script between taps, which the game takes for the end of the tap before. A second tap on
  // that same spot within 300 ms would count as half of a double tap, so wait as long as a player would.
  let last = { x: 0, y: 0, at: 0 };
  const rest = async (x, y) => { const left = x === undefined || Math.hypot(x - last.x, y - last.y) <= 17 ? 480 - (Date.now() - last.at) : 0; if (left > 0) await new Promise((r) => setTimeout(r, left)); };
  const click = page.mouse.click.bind(page.mouse), press = page.click.bind(page), move = page.mouse.move.bind(page.mouse), down = page.mouse.down.bind(page.mouse), up = page.mouse.up.bind(page.mouse), hand = { x: 0, y: 0 };
  page.mouse.click = async (x, y, o) => { await rest(x, y); await click(x, y, o); last = { x, y, at: Date.now() }; };
  page.click = async (q, o) => { await rest(); await press(q, o); last.at = Date.now(); };
  page.mouse.move = async (x, y, o) => { Object.assign(hand, { x, y }); await move(x, y, o); };
  page.mouse.up = async (o) => { await up(o); last = { x: hand.x, y: hand.y, at: Date.now() }; };
  page.mouse.down = async (o) => { await rest(hand.x, hand.y); await down(o); last = { x: hand.x, y: hand.y, at: Date.now() }; };
  await page.goto(URL_); await page.waitForFunction(() => window.App && window.App.G && !document.getElementById('boot'), null, { timeout: 30000 });
  if (!raw) await page.evaluate(helpers); // raw: the game as it runs, its own loop, clock and fades
  return page;
}
const frame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const tap = async (page, c, r) => { const [x, y] = await page.evaluate(([c, r]) => SC.cell(c, r), [c, r]); await page.mouse.click(x, y); };
const names = (list) => list.map((q) => '(' + q.c + ',' + q.r + ')').join('');
const byGround = (list) => { const n = {}; list.forEach((q) => { n[q.g] = (n[q.g] || 0) + 1; }); return Object.entries(n).map(([g, k]) => g + ' ' + k).join(', '); };
const whereList = (w) => w.length > 8 ? w.slice(0, 8).join('; ') + '; and ' + (w.length - 8) + ' more' : w.join('; ');

// ================= 1. build lights and move marks =================
async function lights() {
  const NIGHTS = Array.from({ length: 28 }, (_, i) => i + 1), SEEDS = [11, 22, 33, 44, 55, 66];
  const tapMaps = new Map(), detail = [];
  console.log('info lights: a "light" is anything drawn over a cell when the lights are on that is not drawn when they are off; "tappable" is where a real click opens the build ring.');
  console.log('info lights: (c,r) is column,row from the top left, both from 0. Ground in [..] is what the unlit cells are. Full cell lists: OUTDIR/lights-detail.txt');
  const stat = {}, faintest = {};
  // mean change in brightness (0..255) over a disc a quarter of a square round the spot. The lights owners called too faint measured 6.4 before the
  // first flood and 1.7 after a wrong tap, so both fail; the faintest land light now measures about 8.8.
  const MIN_GLOW = 7.5;
  // which cells open the ring on a real tap, for this map, tide and set of towers
  async function ringCells(page) {
    // towers that stand on the same kind of spot open the same cells, so the taps are made once per map, tide and mix of kinds
    const key = await page.evaluate(() => LC.curMap() + ':' + App.G.tide + ':' + [...new Set(App.G.towerSet.map((t) => LC.TOWER_DEFS[t].place || (LC.TOWER_DEFS[t].water ? 'water' : 'land')))].sort() + ':' + LCR.L.T + ':' + innerWidth + ':' + (LC.curMap().indexOf('u-') === 0));
    if (tapMaps.has(key)) return tapMaps.get(key);
    await page.evaluate(() => { App.ui.covered = true; }); // no painting while tapping: taps do not need it and it saves most of the time
    const cells = [];
    const all = await page.evaluate(() => { const o = []; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) { const [x, y] = SC.cell(c, r); o.push({ c, r, x, y, under: SC.under(x, y), g: SC.terrain(c, r), allowed: App.G.towerSet.some((t) => LC.cellAllows(App.G, t, c, r)) }); } return o; });
    for (const q of all) {
      if (!q.under) await page.mouse.click(q.x, q.y);
      q.opens = await page.evaluate(([c, r]) => { const rg = App.ui.ring, hit = !!rg && rg.c === c && rg.r === r; LCUI.closeRing(); App.ui.padFlash = 0; App.ui.selected = null; return hit; }, [q.c, q.r]);
      cells.push(q);
    }
    await page.evaluate(() => { App.ui.covered = false; SC.quiet(); });
    tapMaps.set(key, cells); return cells;
  }
  async function checkLights(page, where, how, on) {
    const cells = await ringCells(page);
    const marks = await page.evaluate((on) => SC.marks(on), on);
    checks += cells.length;
    const at = {}; marks.forEach((m) => { const c = Math.floor(m.x), r = Math.floor(m.y); (at[r * 16 + c] = at[r * 16 + c] || []).push(m); });
    const opens = cells.filter((q) => q.opens), lit = opens.filter((q) => at[q.r * 16 + q.c]), dark = opens.filter((q) => !at[q.r * 16 + q.c]);
    stat[how] = stat[how] || { lit: 0, opens: 0 }; stat[how].lit += lit.length; stat[how].opens += opens.length;
    if (dark.length) detail.push(how + ' | ' + where + ' | unlit ' + dark.length + ' of ' + opens.length + ' | ' + dark.map((q) => '(' + q.c + ',' + q.r + ' ' + q.g + ')').join(' '));
    if (dark.length) await fail(how + ': ' + (lit.length ? 'some' : 'ALL') + ' buildable spots have no light (a tap opens the ring there)', where + ': ' + dark.length + ' of ' + opens.length + ' unlit [' + byGround(dark) + '] ' + names(dark.slice(0, 6)) + (dark.length > 6 ? '...' : ''), page);
    // every light sits in the middle of its spot (something of it is drawn within an eighth of a square of the centre)
    const off = lit.filter((q) => !at[q.r * 16 + q.c].some((m) => Math.hypot(m.x - q.c - 0.5, m.y - q.r - 0.5) < 0.125));
    checks += lit.length;
    if (off.length) await fail(how + ': a light is drawn off-centre in its spot', where + ' ' + names(off.slice(0, 6)) + (off.length > 6 ? '...' : ''), page);
    for (const m of marks) {
      const c = Math.floor(m.x), r = Math.floor(m.y), q = cells.find((z) => z.c === c && z.r === r);
      if (!m.seen) await fail(how + ': a light is drawn but changes no pixels (cannot be seen)', where + ' (' + c + ',' + r + ')', page);
      if (!q) { await fail(how + ': a light is drawn off the board', where + ' at ' + m.x.toFixed(1) + ',' + m.y.toFixed(1), page); continue; }
      if (q.under) await fail(how + ': a light sits under the HUD (#' + q.under + ' takes the tap)', where + ' (' + c + ',' + r + ')', page);
      else if (!q.opens) {
        const near = cells.filter((z) => z.opens).map((z) => ({ z, d: Math.hypot(z.c + 0.5 - m.x, z.r + 0.5 - m.y) })).sort((a, b) => a.d - b.d)[0];
        if (near && near.d < 1 && !at[near.z.r * 16 + near.z.c]) await fail(how + ': a light is drawn outside its cell, so a tap on the light lands next door and opens nothing', where + ' light at (' + c + ',' + r + ') ' + q.g + ', meant for (' + near.z.c + ',' + near.z.r + ')', page);
        else await fail(how + ': a light on a spot where a tap opens no ring', where + ' (' + c + ',' + r + ') ' + q.g, page);
      }
    }
    for (const q of cells) {
      if (q.under && q.allowed) await fail('a buildable spot is covered by the HUD (#' + q.under + '), so it cannot be tapped', where + ' (' + q.c + ',' + q.r + ') ' + q.g, page);
      else if (!q.under && q.allowed !== q.opens) await fail('a real tap and the build rules disagree: ' + (q.opens ? 'the ring opens where nothing can be built' : 'a tower could go here but the tap opens no ring'), where + ' (' + q.c + ',' + q.r + ') ' + q.g, page);
    }
    // every land spot's light is bright enough to be seen on a phone, not merely drawn
    const land = lit.filter((q) => q.g !== 'water' && q.g !== 'path');
    const glow = await page.evaluate(([on, spots]) => SC.glow(on, spots), [on, land.map((q) => ({ c: q.c, r: q.r }))]);
    checks += land.length;
    glow.forEach((v, i) => { const s = (faintest[how] = faintest[how] || { v: 999 }); if (v < s.v) Object.assign(s, { v, at: where + ' (' + land[i].c + ',' + land[i].r + ') ' + land[i].g }); });
    const faint = land.filter((q, i) => glow[i] < MIN_GLOW);
    if (faint.length) await fail(how + ': a light on a land spot is too faint to see (brightness difference under ' + MIN_GLOW + ')', where + ': ' + faint.length + ' of ' + land.length + ' [' + byGround(faint) + '] ' + names(faint.slice(0, 6)) + (faint.length > 6 ? '...' : ''), page);
    // a real tap on the light itself (not the cell centre) must open the ring for that cell
    const sample = marks.filter((m) => { const q = cells.find((z) => z.c === Math.floor(m.x) && z.r === Math.floor(m.y)); return q && q.opens && Math.hypot(m.x - q.c - 0.5, m.y - q.r - 0.5) > 0.2; }).slice(0, 3);
    for (const m of sample) {
      const [x, y] = await page.evaluate(([x, y]) => SC.at(x, y), [m.x, m.y]); await page.mouse.click(x, y);
      const got = await page.evaluate(() => { const rg = App.ui.ring; LCUI.closeRing(); return rg && [rg.c, rg.r]; }); checks++;
      if (!got || got[0] !== Math.floor(m.x) || got[1] !== Math.floor(m.y)) await fail(how + ': a tap on a light does not open the ring for that cell', where + ' at ' + m.x.toFixed(2) + ',' + m.y.toFixed(2), page);
    }
  }
  // every state in which lights are shown, and the board at rest, where there are none
  async function states(page, where, n) {
    if (n >= 1 && n <= 3) await page.evaluate((n) => { delete LCS.data.campaign.won[n]; }, n); // the breath is for nights not yet won
    for (const tide of ['low', 'high']) {
      if (!(await page.evaluate((t) => SC.tide(t), tide))) continue;
      const w = where + ' ' + tide + ' tide';
      await page.evaluate(() => { SC.clearBoard(); LCR.forgetBreath(); }); await frame(page);
      // at rest: nothing
      const rest = await page.evaluate(() => { LCR.forgetBreath(); return SC.marks({ overlayOpen: false, hint: null, padFlash: 0, suggest: null, ring: null, placing: null, selected: null }).length; });
      checks++;
      if (rest) await fail('lights on the board at rest', w + ': ' + rest, page);
      if (n >= 1 && n <= 3) {
        await page.evaluate(() => { LCR.holdBreath = true; });
        await checkLights(page, w, 'the breath as a prep starts (Nights 1-3)', { overlayOpen: false, hint: null, padFlash: 0, ring: null, placing: null, selected: null });
        await page.evaluate(() => { LCR.holdBreath = false; });
      }
      // under the open build ring
      const at = (await ringCells(page)).find((q) => q.opens);
      if (at) await checkLights(page, w, 'lights under the open build ring', { overlayOpen: false, hint: null, ring: { c: at.c, r: at.r, pv: null } });
      // the lights answer the tap, so the faintest case (a tap far off the board) must still show every spot, and a tap mid-board too
      await checkLights(page, w, 'lights after a wrong tap', { padFlash: 1e12, padAt: { x: -9, y: -9 }, overlayOpen: false });
      await checkLights(page, w, 'lights after a wrong tap', { padFlash: 1e12, padAt: { x: 8, y: 4.5 }, overlayOpen: false });
    }
  }
  // mid-wave on Nights 1-3 a tap that can't build lights every legal spot at full, not only the ones beside the finger
  async function midWave(page) {
    for (const n of [1, 2, 3]) {
      await page.evaluate((n) => { SC.start(n); SC.clearBoard(); App.G.phase = 'wave'; App.G.wave = 1; App.G.shells = 999; }, n); await frame(page);
      for (const tide of ['low', 'high']) {
        if (!(await page.evaluate((t) => { App.G.phase = 'prep'; const ok = SC.tide(t); return ok; }, tide))) continue;
        await ringCells(page);
        await page.evaluate(() => { App.G.phase = 'wave'; App.G.shells = 999; });
        await checkLights(page, 'Night ' + n + ' ' + tide + ' tide, mid-wave', 'lights after a wrong tap in a wave', { padFlash: 1e12, padAt: { x: -9, y: -9 }, overlayOpen: false, ring: null, selected: null });
      }
    }
  }
  // the breath really comes by itself, on Nights 1-3 and no others
  async function breath(page) {
    for (const n of [1, 2, 3, 4, 9]) {
      await page.evaluate((n) => { delete LCS.data.campaign.won[n]; SC.start(n); SC.tide('low'); LCR.forgetBreath(); SC.paint({ overlayOpen: false, hint: null }); }, n);
      await page.waitForTimeout(900);
      const got = await page.evaluate(() => SC.marks({ overlayOpen: false, hint: null, padFlash: 0, suggest: null }).length);
      checks++;
      if (n <= 3 && !got) await fail('no breath of light as a prep starts', 'Night ' + n, page);
      if (n > 3 && got) await fail('lights on the board at rest', 'Night ' + n + ' as its prep starts: ' + got, page);
    }
  }
  const NEW = () => ({ seen: {}, muted: true, analyticsOff: true }); // a clean save
  const marksNow = (page, patch) => page.evaluate((p) => SC.marks(Object.assign({ overlayOpen: false }, p)), patch || {});
  const inCell = (m, q) => Math.floor(m.x) === q.c && Math.floor(m.y) === q.r;
  async function freshNight1() {
    const p = await open(852, 393, NEW());
    await p.evaluate(() => { LCUI.startRun('night', 1); SC.tide('low'); }); await frame(p);
    return p;
  }
  const tipUp = async (p) => { await p.waitForFunction(() => App.ui.suggest, null, { timeout: 15000 }).catch(() => {}); return p.evaluate(() => App.ui.suggest); };
  // Start with no tower: the message says to tap an open spot, so every one is lit
  async function startEmpty(p, where) {
    await p.evaluate(() => { LCR.forgetBreath(); });
    await p.click('#b-next');
    const left = await p.evaluate(() => { const a = App.ui.ask; if (!a) return 0; const l = a.until - performance.now() / 1000; a.until = 1e12; return l; });
    const said = await p.evaluate(() => [...document.querySelectorAll('.pill')].map((e) => e.textContent).join(' '));
    checks += 2;
    if (!/Build a tower first/.test(said)) await fail('Start with no tower does not say to build one', where + ' "' + said + '"', p);
    if (!(left > 1.5 && left <= 2.3)) await fail('Start with no tower does not bring the lights up for as long as its message', where + ': ' + left.toFixed(1) + ' s', p);
    await checkLights(p, where, 'lights after Start with no tower', { overlayOpen: false });
    await p.evaluate(() => { App.ui.ask = null; });
  }
  async function occasions(page) {
    for (const n of [6, 0]) {
      await page.evaluate((n) => { if (n) SC.start(n); else SC.coast(33); }, n); await frame(page);
      await ringCells(page);
      await startEmpty(page, n ? 'Night ' + n : 'Uncharted');
    }
    // the first run: nothing but the tip's one light, through the opening and a long wait
    {
      const p = await freshNight1(), bad = [];
      const early = await marksNow(p); // under the opening line
      const first = await tipUp(p);
      checks++;
      if (!first) await fail('Night 1 first run suggests no first spot', 'Night 1', p);
      else {
        const away = (m) => Math.hypot(m.x - first.c - 0.5, m.y - first.r - 0.5) > 1; // further off than the tip's own arrow and ring
        const others = async (patch) => (await marksNow(p, patch)).filter(away).length;
        if (early.filter(away).length) bad.push('under the opening line');
        await p.waitForTimeout(900); if (await others()) bad.push('as the tip comes up');
        await p.waitForTimeout(11000); await others(); await p.waitForTimeout(1200); if (await others()) bad.push('after a long wait'); // the first look would start an idle return, the second sees it
        if (await others({ ring: { c: first.c, r: first.r, pv: null } })) bad.push('under the ring');
        checks += 4;
        if (bad.length) await fail('lights beyond the one bright spot on the first run before any tower', bad.join(', '), p);
        const marks = await marksNow(p), cells = await ringCells(p);
        if (!cells.some((z) => inCell({ x: z.c, y: z.r }, first) && z.opens)) await fail('the first-run light is on a spot where a tap opens no ring', 'Night 1 (' + first.c + ',' + first.r + ')', p);
        await p.evaluate(() => { LCUI.startRun('night', 1); SC.tide('low'); }); await tipUp(p); await frame(p);
        const again = await marksNow(p);
        if (!again.some((m) => m.seen && Math.hypot(m.x - first.c - 0.5, m.y - first.r - 0.5) < 0.125)) await fail('the first-run light is drawn off-centre or cannot be seen', 'Night 1 (' + first.c + ',' + first.r + ')', p);
        await checkLights(p, 'Night 1 first run', 'lights after a wrong tap', { padFlash: 1e12, padAt: { x: -9, y: -9 }, overlayOpen: false, hint: null, suggest: null });
        // Start keeps the tip, its spot and its arrow
        await p.evaluate(() => { LCUI.startRun('night', 1); SC.tide('low'); }); await tipUp(p); await frame(p);
        await startEmpty(p, 'Night 1 first run');
        const kept = await p.evaluate(() => ({ spot: !!App.ui.suggest && App.ui.hint === 'build', tip: document.getElementById('bubble').classList.contains('show') }));
        checks++;
        if (!kept.spot || !kept.tip) await fail('Start with no tower takes the first tip away', 'bright spot ' + kept.spot + ', tip ' + kept.tip, p);
      }
      await p.context().close();
    }
    // too few shells for any tower: the tap is answered with the price and no light offers a spot
    {
      await page.evaluate(() => { SC.start(6); }); await frame(page);
      const q = (await ringCells(page)).find((z) => !z.opens && !z.under);
      await page.evaluate(() => { App.G.shells = 0; });
      await tap(page, q.c, q.r);
      const said = await page.evaluate(() => [...document.querySelectorAll('.pill')].map((e) => e.textContent).join(' '));
      const n = (await marksNow(page)).length;
      checks += 2;
      if (!/costs \d+ shells/.test(said)) await fail('a tap with too few shells does not say what a tower costs', '"' + said + '"', page);
      if (n) await fail('lights offer spots after a tap with too few shells for any tower', 'Night 6: ' + n, page);
    }
    // Night 1's flood: lights with the message about them, and none under an open tower panel
    {
      const p = await freshNight1(); await tipUp(p);
      await p.evaluate(() => { SC.quiet(); SC.tide('high'); }); await ringCells(p);
      await p.evaluate(() => { App.G.shells = 999; LCUI.onEvent({ k: 'tide', tide: 'high' }); LCR.clearFx(); });
      const told = await p.waitForFunction(() => /build by the lights/.test(document.getElementById('bubble-t').textContent) && App.ui.ask, null, { timeout: 15000 }).then(() => true, () => false);
      checks++;
      if (!told) await fail('after the first flood nothing marks where to build', 'Night 1 high tide', p);
      else {
        await checkLights(p, 'Night 1 high tide', 'after the first flood ("build by the lights")', { overlayOpen: false, hint: null });
        const n = await p.evaluate(() => {
          const G = App.G; let t = null;
          for (let r = 1; r < LC.ROWS && !t; r++) for (let c = 1; c < LC.COLS && !t; c++) if (LC.canPlace(G, 'harpoon', c, r).ok) t = LC.place(G, 'harpoon', c, r);
          App.ui.selected = t; const n = SC.marks({ overlayOpen: false, hint: null }).filter((m) => Math.floor(m.x) !== t.c || Math.floor(m.y) !== t.r).length; App.ui.selected = null; return n;
        });
        checks++;
        if (n > 3) await fail('lights stay under an open tower panel', 'Night 1 after the flood: ' + n, p);
      }
      await p.context().close();
    }
  }
  // the game as it runs: its own loop and clock, real fades. The level of the lights is read over time.
  async function timing() {
    const level = (p, seconds) => p.evaluate((secs) => new Promise((done) => {
      const out = [], t0 = performance.now();
      const step = () => { const t = (performance.now() - t0) / 1000; out.push([t, LCR.lightLevel()]); if (t < secs) requestAnimationFrame(step); else done(out); };
      requestAnimationFrame(step);
    }), seconds);
    // how often the lights came up, the longest they stayed up, and whether they were seen part way (a fade)
    const read = (samples) => { let ups = 0, up = null, longest = 0, part = 0; samples.forEach(([t, a]) => { if (a > 0.5 && up === null) { up = t; ups++; } if (a <= 0.5 && up !== null) { longest = Math.max(longest, t - up); up = null; } if (a > 0.05 && a < 0.95) part++; }); if (up !== null) longest = Math.max(longest, samples[samples.length - 1][0] - up); return { ups, longest, part, end: samples[samples.length - 1][1], max: Math.max(...samples.map((q) => q[1])) }; };
    const say = (r) => 'came up ' + r.ups + ' time(s), longest ' + r.longest.toFixed(1) + ' s, ' + r.end.toFixed(2) + ' at the end';
    const night = (p, n) => p.evaluate((n) => { LCUI.startRun('night', n, { quiet: true }); const b = document.getElementById('lo-go'); if (b) b.click(); LCUI.messagesReset(); LCUI.hideBubble(); }, n);
    const open2 = save(); delete open2.campaign.won[2];
    {
      const p = await open(852, 393, open2, true);
      await night(p, 2);
      await p.evaluate(() => LC.place(App.G, 'harpoon', 11, 5)); // with a tower down: a breath of about 4 s, one more after about 8 quiet seconds, and no third
      const breathed = read(await level(p, 6));
      checks += 3;
      if (breathed.ups !== 1 || breathed.end > 0.05 || breathed.longest < 3 || breathed.longest > 4.4) await fail('no breath of light of about 4 s as a night starts', 'Night 2: ' + say(breathed), p);
      const soon = read(await level(p, 5)), idle = read(await level(p, 8));
      if (soon.max > 0.05 || idle.ups !== 1 || idle.end > 0.05 || idle.longest < 3 || idle.longest > 4.4) await fail('the lights do not come back once, about 4 s long, after about 8 quiet seconds', 'Night 2: 6-11 s ' + say(soon) + ', 11-19 s ' + say(idle), p);
      await p.keyboard.press('Shift');
      const again = read(await level(p, 14));
      if (again.max > 0.05) await fail('the lights come back more than once in a prep', 'Night 2: ' + say(again), p);
      await p.evaluate(() => { App.G.wave = 1; });
      const later = read(await level(p, 3));
      checks++;
      if (later.max < 0.99) await fail('no breath before a later wave', 'Night 2 wave 2: ' + say(later), p);
      await p.evaluate(() => { App.G.phase = 'wave'; });
      const fought = read(await level(p, 2.5));
      checks++;
      if (fought.end > 0.05) await fail('the lights stay on the board when the wave starts', 'Night 2: ' + say(fought), p);
      await p.context().close();
    }
    // a player with no tower at all: the lights come back after about 4 quiet seconds and stay until something is touched or built
    for (const n of [2, 4]) {
      const open3 = save(); delete open3.campaign.won[n];
      const p = await open(852, 393, open3, true);
      await night(p, n);
      const early = read(await level(p, n === 4 ? 3.5 : 6)), after = read(await level(p, n === 4 ? 6 : 5)), still = read(await level(p, 5));
      checks += 2;
      if (n === 4 && early.max > 0.05) await fail('lights on the board at rest', 'Night 4 in the first 3.5 s: ' + say(early), p);
      if (after.end < 0.99 || still.end < 0.99 || still.longest < 4.9) await fail('a player who builds nothing is not shown where to, or they do not stay', 'Night ' + n + ': ' + say(after) + ', then ' + say(still), p);
      await p.keyboard.press('Shift'); // a touch that does nothing else
      const touched = read(await level(p, 2.5)), quiet = read(await level(p, 3.5));
      checks += 2;
      if (touched.end > 0.05) await fail('the lights do not leave after a touch', 'Night ' + n + ': ' + say(touched), p);
      if (quiet.end < 0.99) await fail('the lights do not come back after a touch and 4 quiet seconds', 'Night ' + n + ': ' + say(quiet), p);
      await p.evaluate(() => LC.place(App.G, 'harpoon', 11, 5));
      await p.keyboard.press('Shift'); // building is a touch
      const built = read(await level(p, 1.5));
      checks++;
      if (built.end > 0.05) await fail('the lights for a stuck player stay after a tower is built', 'Night ' + n + ': ' + say(built), p);
      await p.context().close();
    }
    {
      const p = await open(852, 393, save(), true);
      await night(p, 2);
      const won = read(await level(p, 13));
      checks++;
      if (won.max > 0.05) await fail('lights come up unasked on a night already won', 'Night 2: ' + say(won), p);
      // a wrong tap is all or nothing as a trigger, so anything part way up or down is the fade
      const house = await p.evaluate(() => { const [c, r] = LC.HOUSES.find((h) => h[1] > 1 && h[1] < 7 && h[0] > 3 && h[0] < 12) || LC.HOUSES[0]; const q = document.getElementById('cv').getBoundingClientRect(); return [q.left + (c + 0.5) * LCR.L.T, q.top + (r + 0.5) * LCR.L.T - (LCR.L.cy || 0)]; });
      const rising = level(p, 4); await p.mouse.click(house[0], house[1]);
      const tapped = await rising, up = tapped.findIndex((q) => q[1] >= 0.99), down = tapped.slice(Math.max(0, up));
      checks++;
      if (up < 0 || !tapped.slice(0, up).some((q) => q[1] > 0.02 && q[1] < 0.98) || !down.some((q) => q[1] > 0.02 && q[1] < 0.98) || tapped[tapped.length - 1][1] > 0.02) await fail('after a wrong tap the lights come or go without fading, or stay', 'Night 2: ' + say(read(tapped)), p);
      await p.context().close();
    }
    {
      const p = await open(852, 393, NEW(), true);
      await p.evaluate(() => { LCUI.startRun('night', 1); });
      const first = await tipUp(p);
      if (first) {
        const at = await p.evaluate(([c, r]) => { const q = document.getElementById('cv').getBoundingClientRect(); return [q.left + (c + 0.5) * LCR.L.T, q.top + (r + 0.5) * LCR.L.T - (LCR.L.cy || 0)]; }, [first.c, first.r]);
        await p.mouse.click(at[0], at[1]); await p.waitForTimeout(500);
        await p.click('#ring [data-type="harpoon"], #ring button');
        const nice = read(await level(p, 4.5)), said = await p.evaluate(() => document.getElementById('bubble-t').textContent);
        checks++;
        if (!/then tap Start/.test(said) || nice.ups !== 1 || nice.end > 0.05) await fail('no breath of light with "build one more"', '"' + said + '": ' + say(nice), p);
        await p.evaluate(() => { LCUI.messagesReset(); LCUI.hideBubble(); App.G.tide = 'high'; App.G.shells = 999; LCUI.onEvent({ k: 'tide', tide: 'high' }); });
        const told = await p.waitForFunction(() => /build by the lights/.test(document.getElementById('bubble-t').textContent), null, { timeout: 30000 }).then(() => true, () => false);
        if (told) {
          await p.waitForTimeout(600); await p.evaluate(() => LCUI.hideBubble());
          const soon = read(await level(p, 2)), gone = read(await level(p, 3));
          checks++;
          if (soon.end < 0.5 || gone.end > 0.05) await fail('the lights do not stay a few seconds after the flood\'s message has gone, then leave', 'at 2 s ' + soon.end.toFixed(2) + ', at 5 s ' + gone.end.toFixed(2), p);
        } else await fail('the flood\'s message never shows', 'Night 1', p);
      }
      await p.context().close();
    }
  }
  const page = await open(852, 393);
  await occasions(page);
  await midWave(page);
  await timing();
  await breath(page);
  for (const n of NIGHTS) { await page.evaluate((n) => SC.start(n), n); await frame(page); await states(page, 'Night ' + n, n); }
  for (const seed of SEEDS) { await page.evaluate((s) => SC.coast(s), seed); await frame(page); const code = await page.evaluate(() => App.G.un.code + ' ' + App.G.un.look); await states(page, 'Uncharted ' + code, 0); }
  // other window sizes: fewer nights
  for (const [W, H] of [[640, 360], [667, 375], [1280, 800]]) {
    const p = await open(W, H);
    for (const n of [1, 4, 9, 13, 21]) { await p.evaluate((n) => SC.start(n), n); await frame(p); await states(p, W + 'x' + H + ' Night ' + n, n); }
    await p.evaluate(() => SC.coast(22)); await frame(p); await states(p, W + 'x' + H + ' Uncharted', 0);
    await p.context().close();
  }
  fs.writeFileSync(OUT + '/lights-detail.txt', detail.join('\n') + '\n');
  for (const [how, s] of Object.entries(stat)) console.log('info lights: ' + how + ': ' + s.lit + ' of ' + s.opens + ' tappable spots carry a light (summed over states)');
  for (const [how, s] of Object.entries(faintest)) console.log('info lights: ' + how + ': faintest land light has a brightness difference of ' + s.v.toFixed(1) + ' (at least ' + MIN_GLOW + ' wanted) at ' + s.at);

  // ---- marks while a tower is being moved (the only time a tower type is "being placed") ----
  const moveStat = {};
  const TYPES = ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'];
  for (const n of [9, 13, 21]) for (const type of TYPES) for (const tide of ['low', 'high']) {
    const others = TYPES.filter((t) => t !== type).slice(0, 5);
    const ok = await page.evaluate(([n, type, tide, others]) => {
      SC.start(n, { towers: [type].concat(others) }); if (!SC.tide(tide)) return false; SC.clearBoard(); const G = App.G; G.shells = 99999;
      // put it down at low tide where it can stand, then move on to the wanted tide
      const t0 = G.tide; G.tide = 'low'; let t = null;
      for (let r = 2; r < LC.ROWS && !t; r++) for (let c = 2; c < LC.COLS && !t; c++) if (LC.canPlace(G, type, c, r).ok && !(tide === 'high' && LC.terrain(c, r) === 'S')) t = LC.place(G, type, c, r);
      G.tide = t0; G.haul = 1; G.tideTurns = 1; return !!t;
    }, [n, type, tide, others]);
    if (!ok) continue;
    await frame(page);
    const where = 'Night ' + n + ' ' + tide + ' tide, moving a ' + type;
    const pos = await page.evaluate(() => [App.G.towers[0].c, App.G.towers[0].r]);
    await tap(page, pos[0], pos[1]); await frame(page);
    await page.click('#b-haul'); await page.evaluate(() => { LCUI.messagesReset(); document.querySelectorAll('.pill').forEach((e) => e.remove()); }); await frame(page);
    const res = await page.evaluate(() => {
      const G = App.G, t = App.ui.hauling; if (!t) return null;
      const allowed = [], c0 = t.c, r0 = t.r;
      for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) { const h = G.haul; if (LC.haul(G, t, c, r)) { allowed.push({ c, r, g: SC.terrain(c, r) }); G.grid[r][c] = null; G.grid[r0][c0] = t; t.c = c0; t.r = r0; t.x = c0 + 0.5; t.y = r0 + 0.5; G.haul = h; } }
      return { allowed, marks: SC.marks({ overlayOpen: false }), hover: SC.marks({ overlayOpen: false, hover: { c: 8, r: 4 } }) };
    });
    if (!res) { await fail('the Move button did not start a move', where, page); continue; }
    checks += res.allowed.length;
    const has = (list, q) => list.some((m) => Math.floor(m.x) === q.c && Math.floor(m.y) === q.r);
    for (const [label, marks] of [['after pressing Move, before touching the board', res.marks], ['while a finger or mouse is over the middle of the board', res.hover]]) {
      const dark = res.allowed.filter((q) => !has(marks, q));
      moveStat[label] = 1;
      if (dark.length) await fail('move marks ' + label + ': ' + type + ': ' + (dark.length === res.allowed.length ? 'NOT ONE legal spot is marked' : 'legal spots are unmarked'), 'Night ' + n + ' ' + tide + ': ' + dark.length + ' of ' + res.allowed.length + ' [' + byGround(dark) + ']', page);
      for (const m of marks) { const c = Math.floor(m.x), r = Math.floor(m.y); const refused = marks === res.hover && c === 8 && r === 4; if (!refused && !res.allowed.some((q) => q.c === c && q.r === r) && !(c === pos[0] && r === pos[1])) await fail('move marks ' + label + ': ' + type + ': a mark on a spot it cannot move to', where + ' (' + c + ',' + r + ')', page); }
    }
    // a real tap on one legal spot (an unmarked one if there is one) must move the tower
    const pick = res.allowed.find((q) => !has(res.marks, q)) || res.allowed[0];
    if (pick) {
      await tap(page, pick.c, pick.r);
      const moved = await page.evaluate(() => [App.G.towers[0].c, App.G.towers[0].r]); checks++;
      if (moved[0] !== pick.c || moved[1] !== pick.r) await fail('a real tap on a legal spot does not move the tower', where + ' to (' + pick.c + ',' + pick.r + ') ' + pick.g, page);
    }
  }
  // two Tide Mills (the most allowed): can either be moved?
  await page.evaluate(() => { SC.start(9, { towers: ['tidemill', 'harpoon', 'net', 'mortar', 'bell', 'kelp'] }); SC.tide('low'); const G = App.G; G.shells = 99999; let n = 0; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (n < 2 && LC.canPlace(G, 'tidemill', c, r).ok) { LC.place(G, 'tidemill', c, r); n++; } G.haul = 1; G.tideTurns = 1; });
  await frame(page);
  const mill = await page.evaluate(() => [App.G.towers[0].c, App.G.towers[0].r]);
  await tap(page, mill[0], mill[1]); await frame(page); await page.click('#b-haul'); await frame(page);
  const free = await page.evaluate(() => { const G = App.G; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.terrain(c, r) === 'S' && !LC.isRouteCell(c, r) && !G.grid[r][c]) return { c, r }; });
  const said = await page.evaluate(() => (document.querySelector('.pill') || {}).textContent || '');
  await tap(page, free.c, free.r); await frame(page); checks++;
  const after = await page.evaluate(() => ({ at: [App.G.towers[0].c, App.G.towers[0].r], msg: [...document.querySelectorAll('.pill')].map((e) => e.textContent).join(' / '), marks: SC.marks({ overlayOpen: false, hover: null }).length }));
  if (after.at[0] === mill[0] && after.at[1] === mill[1]) await fail('with two Tide Mills, Move says "' + said + '" but neither mill can be moved anywhere (tap on free dry sand answers "' + after.msg + '", ' + after.marks + ' spots marked)', 'any night with Tide Mills', page);
  // the move hint's way out: tapping the tower again leaves it where it is, with the move still to use
  await page.evaluate(() => { SC.quiet(); SC.start(9, { towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); SC.tide('low'); const G = App.G; SC.clearBoard(); G.shells = 99999; for (let r = 2, t = null; r < LC.ROWS && !t; r++) for (let c = 2; c < LC.COLS && !t; c++) if (LC.canPlace(G, 'harpoon', c, r).ok) t = LC.place(G, 'harpoon', c, r); G.haul = 1; G.tideTurns = 1; });
  await frame(page);
  const own = await page.evaluate(() => [App.G.towers[0].c, App.G.towers[0].r]);
  await tap(page, own[0], own[1]); await frame(page); await page.click('#b-haul'); await frame(page);
  await tap(page, own[0], own[1]); await frame(page); checks++;
  const left = await page.evaluate(() => ({ moving: !!App.ui.hauling, at: [App.G.towers[0].c, App.G.towers[0].r], haul: App.G.haul }));
  if (left.moving || left.at[0] !== own[0] || left.at[1] !== own[1] || left.haul !== 1) await fail('tapping the tower again does not leave it there', JSON.stringify(left), page);
  await page.context().close();
}

// ================= 2. build ring =================
async function ring() {
  const page = await open(852, 393);
  const ringState = () => page.evaluate(() => [...document.querySelectorAll('#ring .rb')].map((b) => ({ type: b.dataset.type, price: b.querySelector('.rp b').textContent, grey: b.classList.contains('no'), x: b.getBoundingClientRect().left + b.getBoundingClientRect().width / 2, y: b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2, label: b.getAttribute('aria-label') })));
  const openAt = async (c, r) => { await page.evaluate(() => { SC.quiet(); }); await frame(page); await tap(page, c, r); await frame(page); await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { /* loops */ } })); return ringState(); };
  const bought = new Set();
  async function checkCell(where, c, r) {
    const G0 = await page.evaluate(() => App.G.shells);
    const rows = await openAt(c, r);
    const real = await page.evaluate(([c, r]) => { // what can really be built here with plenty of shells
      const G = App.G;
      return G.towerSet.filter((type) => { const sh = G.shells, free = G.freeTower; G.shells = 1e9; const t = LC.place(G, type, c, r); if (t) { G.towers.splice(G.towers.indexOf(t), 1); G.grid[r][c] = null; G.st.built--; G.st.types[type]--; } G.shells = sh; G.freeTower = free; return !!t; });
    }, [c, r]);
    const shown = rows.map((q) => q.type);
    const extra = shown.filter((t) => !real.includes(t)), missing = real.filter((t) => !shown.includes(t));
    checks += rows.length;
    if (extra.length) await fail('ring offers ' + extra + ' but it cannot stand on that spot', where + ' (' + c + ',' + r + ')', page);
    if (missing.length) await fail('ring leaves out ' + missing + ' although it can be built there', where + ' (' + c + ',' + r + ')', page);
    for (const q of rows) {
      if (!real.includes(q.type)) continue;
      const shownPrice = q.price === 'Free' ? 0 : +q.price;
      const once = q.type + '|' + q.price + '|' + (/^(Night|Uncharted) /.test(where) && !/Uncharted with/.test(where) ? '' : where.split(' low')[0]);
      if (bought.has(once)) continue; bought.add(once);
      // shells taken by a real click, then put everything back
      const buy = async (shells) => {
        await page.evaluate((s) => { const G = App.G; SC.keep = { free: G.freeTower, built: G.st.built, types: Object.assign({}, G.st.types), shells: G.shells }; G.shells = s; }, shells);
        const rs = await openAt(c, r); const b = rs.find((z) => z.type === q.type); if (!b) return null;
        await page.mouse.click(b.x, b.y);
        return page.evaluate(([c, r, s]) => {
          const G = App.G, t = G.grid[r][c], out = { built: !!t, took: s - G.shells, msg: [...document.querySelectorAll('.pill')].map((e) => e.textContent).join(' / ') };
          if (t) { G.towers.splice(G.towers.indexOf(t), 1); G.grid[r][c] = null; }
          G.freeTower = SC.keep.free; G.st.built = SC.keep.built; G.st.types = SC.keep.types; G.shells = SC.keep.shells; LCUI.closeRing(); return out;
        }, [c, r, shells]);
      };
      const rich = await buy(5000); checks++;
      if (!rich || !rich.built) { await fail('ring: tapping ' + q.type + ' builds nothing even with 5000 shells', where + ' (' + c + ',' + r + ')', page); continue; }
      if (rich.took !== shownPrice) await fail('ring: ' + q.type + ' price shown "' + q.price + '" but ' + rich.took + ' shells are taken', where, page);
      if (shownPrice > 0) {
        const exact = await buy(shownPrice); checks++;
        if (exact && !exact.built) await fail('ring: ' + q.type + ' shows ' + shownPrice + ' but does not build with exactly that many shells', where, page);
        await page.evaluate((s) => { App.G.shells = s; }, shownPrice - 1);
        const rs = await openAt(c, r), b = rs.find((z) => z.type === q.type);
        if (b && !b.grey) await fail('ring: ' + q.type + ' is not greyed although ' + (shownPrice - 1) + ' shells cannot pay ' + shownPrice, where, page);
        const poor = await buy(shownPrice - 1); checks++;
        if (poor && poor.built) await fail('ring: ' + q.type + ' builds with fewer shells than shown', where, page);
        else if (poor && !/You need 1 more shell /.test(poor.msg)) await fail('ring: tapping a greyed ' + q.type + ' one shell short says "' + poor.msg + '"', where, page);
        await page.evaluate((s) => { App.G.shells = s; }, 5000);
        const again = (await openAt(c, r)).find((z) => z.type === q.type);
        if (again && again.grey) await fail('ring: ' + q.type + ' is greyed although 5000 shells are in hand', where, page);
      } else if (q.grey) await fail('ring: a free ' + q.type + ' is greyed', where, page);
      await page.evaluate((s) => { App.G.shells = s; }, G0);
    }
  }
  // one spot of each kind of ground on the night
  const spots = () => page.evaluate(() => { const o = {}; const G = App.G; for (let r = 1; r < LC.ROWS - 1; r++) for (let c = 2; c < LC.COLS - 2; c++) { if (G.grid[r][c] || !G.towerSet.some((t) => LC.cellAllows(G, t, c, r))) continue; const g = SC.terrain(c, r); if (!o[g]) o[g] = [c, r]; } return o; });
  async function night(n, label, tides, prep) {
    for (const tide of tides) {
      const ok = await page.evaluate(([n, tide]) => { if (typeof n === 'number') SC.start(n); else SC.coast(n.seed); return SC.tide(tide); }, [n, tide]);
      if (!ok) continue;
      if (prep) await page.evaluate(prep);
      await frame(page);
      for (const [g, [c, r]] of Object.entries(await spots())) await checkCell(label + ' ' + tide + ' tide, ' + g, c, r);
    }
  }
  for (const n of [1, 3, 4, 8, 9, 12, 13, 21, 28]) await night(n, 'Night ' + n, ['low', 'high']);
  await night({ seed: 22 }, 'Uncharted', ['low', 'high']);
  // prices that move: free gift, Chapel perk, Storm Bounty, Bulk order
  await night(9, 'free-tower gift', ['low'], () => { App.G.freeTower = 'any'; });
  await night(9, 'Chapel perk A', ['low'], () => { App.G.meta = Object.assign({}, App.G.meta, { chapel: 1 }); });
  await night(9, 'Storm Bounty prices', ['low'], () => { App.G.rules = { bounty: true }; App.G.costMul = 1.2; });
  await night({ seed: 22 }, 'Uncharted with Bulk order and two Harpoons', ['low'], () => { const G = App.G; G.un.cards.bulk = true; G.shells = 999; let n = 0; for (let r = 0; r < 8; r++) for (let c = 0; c < 16; c++) if (n < 2 && LC.canPlace(G, 'harpoon', c, r).ok) { LC.place(G, 'harpoon', c, r); n++; } });
  // two Tide Mills: the third is silently gone from the ring
  await night(9, 'two Tide Mills built', ['low'], () => { const G = App.G; G.shells = 999; let n = 0; for (let r = 0; r < 8; r++) for (let c = 0; c < 16; c++) if (n < 2 && LC.canPlace(G, 'tidemill', c, r).ok) { LC.place(G, 'tidemill', c, r); n++; } });
  // the gift in play: take the card with a real click, then the next tower is free, and only that one
  await page.evaluate(() => { SC.start(9); SC.tide('low'); App.G.offer = { cards: [{ id: 'driftwood', type: null }] }; LCUI.showOffer(); });
  await page.waitForTimeout(550); await page.click('button[data-i="0"]'); await page.waitForTimeout(350);
  {
    const s = Object.values(await spots())[0]; const rows = await openAt(s[0], s[1]);
    if (!rows.every((q) => q.price === 'Free')) await fail('after taking the free-tower card the ring still shows prices', 'Night 9 ' + rows.map((q) => q.type + ' ' + q.price), page);
    const sh = await page.evaluate(() => App.G.shells); await page.mouse.click(rows[0].x, rows[0].y);
    const took = sh - (await page.evaluate(() => App.G.shells)); if (took) await fail('the free tower costs ' + took + ' shells', 'Night 9', page);
    const rows2 = await openAt(...(Object.values(await spots())[0])); if (rows2.some((q) => q.price === 'Free')) await fail('a second tower is still shown as Free after the gift is used', 'Night 9', page);
    checks += 3;
  }
  await page.context().close();
  for (const [W, H] of [[640, 360], [667, 375], [1280, 800]]) { // the ring must be on screen and every button tappable
    const p = await open(W, H);
    await p.evaluate(() => { SC.start(12); SC.tide('low'); App.G.shells = 999; });
    await frame(p);
    for (const [c, r] of await p.evaluate(() => { const o = []; for (let r = 0; r < 8; r++) for (let c = 0; c < 16; c++) if (App.G.towerSet.some((t) => LC.cellAllows(App.G, t, c, r))) o.push([c, r]); return o.filter((q, i) => q[0] < 1 || q[0] > 14 || q[1] < 1 || q[1] > 6 || i % 9 === 0); })) {
      await p.evaluate(() => SC.quiet()); await tap(p, c, r);
      const hidden = await p.evaluate(() => [...document.querySelectorAll('#ring .rb')].filter((b) => { const q = b.getBoundingClientRect(), e = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !e || !b.contains(e); }).map((b) => b.dataset.type));
      checks++;
      if (hidden.length) await fail('ring button cannot be tapped (covered or off screen): ' + hidden, W + 'x' + H + ' (' + c + ',' + r + ')', p);
    }
    await p.context().close();
  }
}

// ================= 3. range circles =================
const TYPES = ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'];
const LEVELS = [[0, 0], [1, 0], [2, 0], [2, 1]];
const lv = (l, b) => 'level ' + (l + 1) + (l === 2 ? (b ? ' second choice' : ' first choice') : '');
async function range() {
  const page = await open(852, 393);
  // put a tower of this level on a legal cell of this ground, without going through shells or levels
  const setup = (type, level, branch, ground, meta) => page.evaluate(([type, level, branch, ground, meta]) => {
    const all = ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'];
    SC.start(13, { towers: [type].concat(all.filter((t) => t !== type).slice(0, 5)) }); SC.tide('low'); const G = App.G; G.shells = 99999; G.meta = Object.assign({}, G.meta, meta || {});
    for (let r = 1; r < 7; r++) for (let c = 2; c < 14; c++) if (LC.canPlace(G, type, c, r).ok && (!ground || LC.terrain(c, r) === ground)) { const t = LC.place(G, type, c, r); t.level = level; t.branch = branch; G.haul = 1; G.tideTurns = 1; return [c, r]; }
    return null;
  }, [type, level, branch, ground, meta]);
  const PROBE = { mortar: 2, bell: 1, crabpot: 1, net: 1.4 };
  const cases = [];
  for (const type of TYPES) for (const [level, branch] of LEVELS) if (type !== 'kelp') cases.push({ type, level, branch });
  for (const type of ['harpoon', 'net', 'mortar', 'lamppost']) for (const g of ['K', 'R']) cases.push({ type, level: 0, branch: 0, ground: g, meta: { shipwright: 1 }, perk: 'Shipwright on a ' + (g === 'K' ? 'dock' : 'rock') });
  const real = {};
  for (const q of cases) {
    const pos = await setup(q.type, q.level, q.branch, q.ground, q.meta);
    if (!pos) continue;
    await frame(page);
    const spec = { type: q.type, level: q.level, branch: q.branch, meta: q.meta || {}, ground: q.ground, probe: PROBE[q.type] || 1.2 };
    if (q.ground) spec.ground = q.ground;
    if (q.type === 'tidemill') { if (!(q.level === 2 && q.branch === 1)) spec.none = true; spec.tide = 'high'; }
    if (q.type === 'lamppost') { spec.what = 'reveal'; spec.probe = 0.5; }
    let m = spec.none ? { max: 0, min: 0 } : await page.evaluate((s) => SC.reach(s), spec);
    // the selected tower's circle, after a real tap on it
    await tap(page, pos[0], pos[1]); await frame(page);
    const sel = await page.evaluate(() => App.ui.selected ? SC.circles({ selected: App.ui.selected, overlayOpen: false }) : null);
    const who = q.type + ' ' + lv(q.level, q.branch) + (q.perk ? ', ' + q.perk : '');
    if (!sel) { await fail('tapping a tower does not select it', who, page); continue; }
    checks++;
    const drawn = sel.length ? Math.round(sel[0].r * 100) / 100 : 0;
    real[q.type + q.level + q.branch + (q.ground || '')] = m.max;
    // the second, smaller filled circle inside the selected tower's main one (0 if none)
    const inner = async (main) => { const d = await page.evaluate(() => SC.discs({ selected: App.ui.selected, overlayOpen: false })); const v = d.filter((x) => x < main - 0.05); return v.length ? Math.round(v[0] * 100) / 100 : 0; };
    if (q.type === 'lamppost') {
      // three different effects with their own reach
      const buff = await page.evaluate(([s]) => SC.lab(s, (L) => { L.put('lamppost', s.level, s.branch, 7, 4); const out = []; for (let dr = -3; dr <= 3; dr++) for (let dc = -4; dc <= 4; dc++) { if (!dc && !dr) continue; const h = L.put('harpoon', 0, 0, 7 + dc, 4 + dr); SC.step(L.G, 1 / 60); if (h.buff > 0) out.push([dc, dr]); L.G.towers.pop(); L.G.grid[h.r][h.c] = null; } return out; }), [spec]);
      const far = Math.max(...buff.map((o) => Math.hypot(o[0], o[1])));
      const outside = buff.filter((o) => Math.hypot(o[0], o[1]) > drawn + 0.01);
      const lit = q.level === 2 && q.branch === 1 ? await page.evaluate((s) => SC.reach(Object.assign({}, s, { what: 'lit' })), spec) : null;
      if (Math.abs(far - drawn) > 0.15) await fail('Lamp Post circle is drawn at ' + drawn + ' tiles but it speeds up towers up to ' + far.toFixed(2) + ' tiles away (e.g. two tiles straight, outside the circle: ' + outside.length + ' such cells)', who, page);
      const glow = await inner(drawn); checks++;
      if (Math.abs(m.max - glow) > 0.15) await fail('Lamp Post inner light is drawn at ' + glow + ' tiles but it lights hidden fog up to ' + m.max + ' tiles', who, page);
      if (lit && Math.abs(lit.max - glow) > 0.15) await fail('Searchlight inner light is drawn at ' + glow + ' tiles but its damage light reaches ' + lit.max, who, page);
    } else {
      if (Math.abs(m.max - drawn) > 0.12) {
        if (drawn === 0 && m.max > 0) await fail('selected ' + q.type + ' shows no range circle but acts out to ' + m.max + ' tiles', who, page);
        else await fail('selected tower circle ' + drawn + ' tiles, but the ' + q.type + ' really acts out to ' + m.max, who, page);
      }
      if (m.min > 0.2) {
        const hole = await inner(drawn); checks++;
        if (!hole) await mislead('the Mortar circle is a full disc, but it cannot fire at fog closer than ' + m.min.toFixed(1) + ' tiles and nothing on the board says so', who, page);
        else if (Math.abs(hole - m.min) > 0.12) await fail('the Mortar inner circle is ' + hole + ' tiles but it cannot fire at fog closer than ' + m.min.toFixed(2), who, page);
      }
    }
    // while being moved: hover over a legal cell of the same ground, after pressing Move
    await page.click('#b-haul'); await frame(page);
    const mv = await page.evaluate(() => { const G = App.G, t = App.ui.hauling; if (!t) return null; const sh = G.shells; for (let r = 1; r < 7; r++) for (let c = 2; c < 14; c++) { if (!G.grid[r][c] && LC.cellAllows(G, t.type, c, r) && (!G.meta.shipwright || LC.terrain(c, r) === LC.terrain(t.c, t.r))) return SC.circles({ overlayOpen: false, hover: { c, r } }); } return null; });
    if (mv) {
      checks++;
      const d2 = mv.length ? Math.round(mv[0].r * 100) / 100 : 0, lim = q.type === 'lamppost' ? drawn : m.max;
      if (Math.abs(d2 - lim) > 0.12 && !(lim <= 0.8 && d2 === 0)) await fail('circle shown while moving the tower is ' + d2 + ' tiles, but this ' + q.type + ' reaches ' + lim + ' after the move', who, page);
    }
    // ring preview (a level 1 tower, before it is built)
    if (q.level === 0) {
      await page.evaluate(([c, r]) => { SC.quiet(); const t = App.G.grid[r][c]; App.G.towers.splice(App.G.towers.indexOf(t), 1); App.G.grid[r][c] = null; }, pos);
      await frame(page); await tap(page, pos[0], pos[1]); await frame(page);
      const b = await page.$('#ring .rb[data-type="' + q.type + '"]');
      if (b) {
        await b.hover(); await frame(page);
        const pv = await page.evaluate(() => SC.circles({ ring: App.ui.ring, overlayOpen: false }));
        const d3 = pv.length ? Math.round(pv[0].r * 100) / 100 : 0; checks++;
        if (Math.abs(d3 - drawn) > 0.05) await fail('ring preview circle ' + d3 + ' tiles differs from the built tower\'s circle ' + drawn, who, page);
        await page.mouse.move(1, 1);
      }
    }
  }
  // Bright lamps card: "Tonight Lamp Posts speed up towers from half again as far away": the circle has to grow as far as the speed-up does, and the light stays true
  const pos = await setup('lamppost', 0, 0);
  await page.evaluate(() => { App.G.boost.lamp = 1; }); await frame(page); await tap(page, pos[0], pos[1]); await frame(page);
  const c = await page.evaluate(() => SC.circles({ selected: App.ui.selected, overlayOpen: false }));
  const glows = await page.evaluate(() => SC.discs({ selected: App.ui.selected, overlayOpen: false }));
  const r2 = await page.evaluate(() => SC.reach({ type: 'lamppost', level: 0, what: 'reveal', probe: 0.5, boost: { lamp: 1 } }));
  const b2 = await page.evaluate(() => SC.lab({ boost: { lamp: 1 } }, (L) => { Object.assign(L.G.boost, { lamp: 1 }); L.put('lamppost', 0, 0, 7, 4); let far = 0; for (let dc = 1; dc <= 6; dc++) { const h = L.put('harpoon', 0, 0, 7 + dc, 4); SC.step(L.G, 1 / 60); if (h.buff > 0) far = dc; L.G.towers.pop(); L.G.grid[h.r][h.c] = null; } return far; }));
  const main = c[0] ? Math.round(c[0].r * 100) / 100 : 0, glow = glows.find((x) => x < main - 0.05) || 0;
  checks += 2;
  if (Math.abs(main - b2) > 0.15) await fail('card "Bright lamps: Tonight Lamp Posts speed up towers from half again as far away": the circle is ' + main + ' tiles but towers are sped up to ' + b2, 'any night with that card', page);
  if (Math.abs(glow - r2.max) > 0.15) await fail('with Bright lamps the inner light is drawn at ' + glow + ' tiles but hidden fog is lit to ' + r2.max, 'any night with that card', page);
  // splash past the circle
  const sp = await page.evaluate(() => [0, 2].map((l) => ({ l, s: SC.stats({ type: 'mortar', level: l, branch: 0 }).splash })));
  console.log('info range: mortar blast reaches ' + sp.map((q) => q.s + ' tiles at level ' + (q.l + 1)).join(', ') + ' past where it lands (not counted: the circle is where it aims)');
  await page.context().close();
}

// ================= 4. tower panel =================
async function panel() {
  const page = await open(852, 393);
  const num = (re, s) => { const m = re.exec(s); return m ? +m[1] : null; };
  const statsCache = {};
  const stats = async (type, level, branch, extra) => {
    const k = JSON.stringify([type, level, branch, extra]);
    if (!statsCache[k]) statsCache[k] = await page.evaluate((s) => SC.stats(s), Object.assign({ type, level, branch }, extra || {}));
    return statsCache[k];
  };
  const reach = (type, level, branch) => page.evaluate((s) => SC.reach(s).max, { type, level, branch, probe: type === 'mortar' ? 2 : 1 });
  const read = () => page.evaluate(() => ({ name: document.getElementById('tp-n').textContent, s: document.getElementById('tp-s').textContent, u: document.getElementById('tp-u').textContent, up: document.getElementById('up-c').textContent, upL: document.getElementById('up-l').textContent, upOff: document.getElementById('b-up').disabled, sell: document.getElementById('sell-c').textContent, open: getComputedStyle(document.getElementById('tp')).display !== 'none' }));
  const near = (a, b, tol) => Math.abs(a - b) <= (tol || Math.max(0.55, Math.abs(b) * 0.03));
  async function words(type, level, branch, p, where, extra) {
    const m = await stats(type, level, branch, extra), s = p.s;
    const cmp = async (label, said, got, tol) => { if (said === null) return; checks++; if (!near(said, got, tol)) await fail('tower panel says ' + label + ' ' + said + ', measured ' + got + ' ("' + s + '")', where, page); };
    if (type === 'harpoon') { await cmp('damage a shot', num(/does (\d+(?:\.\d+)?) damage/, s), m.dmg); await cmp('shots a second', num(/fires (\d+(?:\.\d+)?) times/, s), m.rate, 0.12); }
    if (type === 'net') { await cmp('damage a net', num(/does (\d+(?:\.\d+)?) damage/, s), m.dmg); await cmp('slow %', num(/by (\d+)%/, s), m.slow, 1); }
    if (type === 'mortar') await cmp('damage a blast', num(/does (\d+(?:\.\d+)?) damage/, s), m.dmg);
    if (type === 'bell') { await cmp('seconds between rings', num(/Every (\d+(?:\.\d+)?) second/, s), m.gap, 0.12); await cmp('damage a ring', num(/does (\d+(?:\.\d+)?) damage/, s), m.dmg); if (/stuns/.test(s) && !m.stun) await fail('tower panel says it stuns, but no stun measured', where, page); if (!/stuns/.test(s) && m.stun) await fail('tower panel does not mention the stun it does', where, page); }
    if (type === 'foghorn') { await cmp('seconds between blasts', num(/Every (\d+(?:\.\d+)?) second/, s), m.gap, 0.12); await cmp('damage a blast', num(/does (\d+(?:\.\d+)?) damage/, s), m.dmg); if (/pushes/.test(s) !== m.push > 0) await fail('tower panel and behaviour disagree on pushing ("' + s + '", pushed ' + m.push + ')', where, page); await cmp('slow %', num(/by (\d+)%/, s), m.slow, 1); }
    if (type === 'lamppost') { const sp = num(/fire (\d+)% faster/, s); checks += 2; if (sp !== null && Math.abs(sp - m.buff) >= 1) await mislead('Lamp Post panel says towers fire ' + sp + '% faster, but they get ' + m.buff + '% (the Lamplighters perk is left out)', where, page); if (Math.abs(m.shots - m.buff) > 4) await fail('the Lamp Post speed-up of ' + m.buff + '% only gives ' + m.shots + '% more shots', where, page); await cmp('extra damage %', num(/takes (\d+)% more/, s), m.lit, 1); }
    if (type === 'tidemill') await cmp('shells a wave', num(/(\d+) shells/, s), m.income, 0.5);
    if (type === 'kelp') { await cmp('seconds held', num(/for (\d+(?:\.\d+)?) second/, s), m.snare, 0.15); await cmp('sting a second', num(/for (\d+) damage a second/, s), m.sting, 2); await cmp('seconds to the next grab', num(/grab again after (\d+(?:\.\d+)?)/, s), m.cycle, 0.25); const rest = num(/rests for (\d+(?:\.\d+)?)/, s); if (rest !== null) { checks++; if (m.cycle < m.snare + rest - 0.3) await mislead('Kelp Snare panel says it holds fog, "then rests for ' + rest + '", but it takes the next fog ' + m.cycle + ' s after the last grab, while the first is still held (' + m.snare + ' s): there is no rest after the hold', where, page); } }
    if (type === 'crabpot') { await cmp('seconds between grabs', num(/Every (\d+(?:\.\d+)?) second/, s), m.gap, 0.12); const said = num(/for (\d+) damage/, s); checks++; if (said !== null && !near(said, m.dmg)) await mislead('Crab Pot panel says it crushes for ' + said + ' damage, but each grab does ' + m.dmg + ' (it also snares, which adds 25%)', where, page); }
    return m;
  }
  async function nextLine(type, level, branch, p, where, extra) {
    const u = p.u; if (!/^Upgraded/.test(u)) return;
    const a = await stats(type, level, branch, extra), b = await stats(type, level + 1, branch, extra);
    const claims = [
      [/does (\d+) damage/, (v) => near(v, b.dmg)], [/hits harder/, () => b.dmg > a.dmg], [/fires (\d+(?:\.\d+)?) times/, (v) => near(v, b.rate, 0.12)], [/fires faster/, () => b.rate > a.rate],
      [/slows fog by (\d+)%/, (v) => near(v, b.slow, 1)], [/slows more/, () => b.slow > a.slow], [/speeds towers up by (\d+)%/, (v) => near(v, b.buff, 1)], [/speeds towers up more/, () => b.buff > a.buff],
      [/earns (\d+) shells/, (v) => v === b.income], [/earns more/, () => b.income > a.income], [/holds fog for (\d+(?:\.\d+)?)/, (v) => near(v, b.snare, 0.15)], [/holds longer/, () => b.snare > a.snare],
      [/works every (\d+(?:\.\d+)?)/, (v) => near(v, b.gap, 0.12)], [/works more often/, () => b.gap < a.gap], [/pushes fog (\d+(?:\.\d+)?) tiles?/, (v) => near(v, b.push, 0.15)], [/pushes farther/, () => b.push > a.push],
      [/rests less/, () => b.cycle < a.cycle - 0.05], [/rests for only (\d+(?:\.\d+)?)/, (v) => near(v, b.cycle, 0.2)], [/grabs more often/, () => b.cycle < a.cycle - 0.05], [/can grab again after (\d+(?:\.\d+)?)/, (v) => near(v, b.cycle, 0.25)], [/bigger blast/, () => b.splash > a.splash + 0.05]
    ];
    if (/reaches farther/.test(u)) claims.push([/reaches farther/, async () => (await reach(type, level + 1, branch)) > (await reach(type, level, branch)) + 0.1]);
    for (const [re, ok] of claims) { const m = re.exec(u); if (!m) continue; checks++; if (!(await ok(m[1] === undefined ? undefined : +m[1]))) await fail('next level line "' + u + '" is wrong about "' + m[0] + '" (measured now ' + JSON.stringify(a) + ', upgraded ' + JSON.stringify(b) + ')', type + ' ' + lv(level, branch), page); }
  }
  async function one(type, level, branch, where, meta, prep, extra) {
    const pos = await page.evaluate(([type, level, branch, meta]) => {
      const all = ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'];
      SC.start(13, { towers: [type].concat(all.filter((t) => t !== type).slice(0, 5)) }); SC.tide('low'); const G = App.G; G.shells = 99999; G.meta = Object.assign({}, G.meta, meta || {});
      for (let r = 2; r < 7; r++) for (let c = 2; c < 14; c++) if (LC.canPlace(G, type, c, r).ok) { LC.place(G, type, c, r); const t = G.towers[0]; for (let i = 0; i < level; i++) LC.upgrade(G, t, branch); G.shells = 5000; return [c, r]; }
    }, [type, level, branch, meta]);
    if (prep) await page.evaluate(prep);
    await frame(page); await tap(page, pos[0], pos[1]); await frame(page); await frame(page);
    let p = await read();
    if (!p.open) { await fail('tapping a tower opens no panel', where, page); return; }
    if (!extra || !extra.noWords) { await words(type, level, branch, p, where, extra && extra.stats); await nextLine(type, level, branch, p, where, extra && extra.stats); }
    // Upgrade button against a real click
    if (level < 2) {
      const cost = p.up === 'Free' ? 0 : +p.up; // the panel says "Free" for an upgrade that takes nothing
      if (!(cost >= 0)) await fail('Upgrade shows "' + p.up + '", which is no price', where, page);
      if (cost > 0) {
        await page.evaluate((s) => { App.G.shells = s; }, cost - 1); await frame(page); await frame(page);
        const off = (await read()).upOff; checks++;
        if (!off) await fail('Upgrade shows ' + cost + ' and is lit with only ' + (cost - 1) + ' shells', where, page);
      }
      await page.evaluate((s) => { App.G.shells = s; }, cost); await frame(page); await frame(page);
      checks++;
      if ((await read()).upOff) await fail('Upgrade shows ' + cost + ' but is greyed with exactly that many shells', where, page);
      else {
        await page.click('#b-up');
        if (level === 1) { await page.waitForTimeout(450); const btn = await page.$('button[data-i="' + branch + '"]'); if (btn) await btn.click(); else await fail('"Choose" opens no choice', where, page); await page.waitForTimeout(300); }
        const res = await page.evaluate((s) => ({ took: s - App.G.shells, level: App.G.towers[0] && App.G.towers[0].level }), cost); checks++;
        if (res.level !== level + 1) await fail('Upgrade shows ' + cost + ' but a click with that many shells does not upgrade', where, page);
        else if (res.took !== cost) await fail('Upgrade shows ' + cost + ' but takes ' + res.took, where, page);
        await frame(page); await frame(page); p = await read();
        if (!p.open) { await tap(page, pos[0], pos[1]); await frame(page); await frame(page); p = await read(); }
      }
    }
    // Sell against a real click
    const shown = +p.sell.replace('+', ''); const before = await page.evaluate(() => { App.ui.overlayOpen = false; return App.G.shells; });
    await page.click('#b-sell'); const got = (await page.evaluate(() => App.G.shells)) - before; checks++;
    if (got !== shown) await fail('Sell shows ' + p.sell + ' but pays ' + got, where, page);
  }
  for (const type of TYPES) for (const [level, branch] of LEVELS) await one(type, level, branch, type + ' ' + lv(level, branch));
  // the same numbers with the things that change them
  await one('harpoon', 0, 0, 'Shipwright B sells for 80%', { shipwrightB: 1 });
  await one('bell', 0, 0, 'Chapel A Bell Buoy', { chapel: 1 });
  await one('net', 1, 0, 'Storm Bounty prices', null, () => { App.G.costMul = 1.2; });
  await one('harpoon', 0, 0, 'free-upgrade card held', null, () => { App.G.whet = 1; });
  await one('lamppost', 0, 0, 'Lamplighters B (Lamp Posts 10% stronger)', { lampB: 1 }, null, { stats: { meta: { lampB: 1 } } });
  await one('net', 0, 0, 'Tarred nets card held', null, () => { App.G.boost.tar = 0.15; }, { stats: { boost: { tar: 0.15 } } });
  await one('tidemill', 0, 0, 'Tide Mill at high tide on wet sand', null, () => { SC.tide('high'); App.G.towers[0].wet = true; }, { stats: { tide: 'high', ground: 'S' } });
  // "It's waterlogged, so it fires 40% slower"
  const wet = await page.evaluate(() => { const count = (tide) => SC.lab({ tide, ground: 'S' }, (L) => { const t = L.put('harpoon', 0, 0, 6, 4); const e = L.dummy(t.x + 1.5, t.y); let n = 0, hp = 1e9; L.step(120, () => { if (e.hp < hp - 1) { n++; hp = e.hp; } }); return n; }); return Math.round((1 - count('high') / count('low')) * 100); });
  checks++; if (Math.abs(wet - 40) > 3) await fail('panel says a waterlogged tower "fires 40% slower", measured ' + wet + '% fewer shots', 'high tide, tower on sand', page);
  await page.context().close();
}

// ================= 5. HUD =================
async function hud() {
  const page = await open(852, 393);
  // every night: what the chips promise for each wave against what really comes; the tide count against the real turns
  const NAME = { wisp: 'Wisp', puff: 'Puff', crawler: 'Crawler', snuffer: 'Snuffer', drifter: 'Drifter', shellback: 'Shellback', fogwhale: 'Fog Whale', oldfog: 'Old Fog' };
  async function run(label, begin) {
    const out = await page.evaluate(async (begin) => {
      eval(begin);
      const G = App.G, waves = [], keep = { seen: LCS.data.seen };
      G.lives = 1e9; G.noOffers = true; const total = Math.min(G.total, 30);
      const hudText = () => { LCUI.updateHud(G); return { chips: [...document.querySelectorAll('#pvc .pvi')].map((e) => [e.dataset.e, +e.textContent]), shown: getComputedStyle(document.getElementById('pv')).display !== 'none', turns: document.getElementById('v-turns').textContent, tideRow: !document.getElementById('c-tide').classList.contains('hide'), tide: document.getElementById('v-tide').textContent, wave: document.getElementById('v-wave').textContent, dots: [...document.querySelectorAll('#pvd i')].map((e) => ({ w: +e.dataset.w, h: e.classList.contains('h'), b: e.classList.contains('b') })), lives: document.getElementById('v-lives').textContent, shells: document.getElementById('v-shells').textContent }; };
      while (G.phase !== 'victory' && G.phase !== 'defeat' && G.wave < total) {
        G.offer = null; G.countdownOn = false; G.shells = 200 + G.wave; G.lives = 900 + G.wave;
        const w = { n: G.wave + 1, tideBefore: G.tide, hud: hudText(), lives: G.lives, shells: G.shells };
        if (!LC.startWave(G)) break;
        w.during = hudText(); w.tide = G.tide;
        const came = [], known = new Set();
        const note = () => G.enemies.forEach((e) => { if (!known.has(e.id)) { known.add(e.id); came.push(e.type); } });
        // stop the spawns being removed by their own walk: take each one off the board as soon as it is counted
        while (G.queue.length) { SC.step(G, 0.25); note(); G.enemies.length = 0; G.spawnQ.length = 0; if (G.phase !== 'wave') break; }
        if (G.phase === 'wave') { G.enemies.length = 0; G.queue.length = 0; SC.step(G, 1 / 60); }
        w.came = came; w.boss = came.includes('fogwhale') || came.includes('oldfog'); waves.push(w); G.ev.length = 0;
      }
      return { waves, total: G.total, night: G.night };
    }, begin);
    const ws = out.waves;
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i], at = label + ' wave ' + w.n;
      checks++;
      if (w.hud.shown) {
        const said = {}, got = {}; w.hud.chips.forEach(([t, n]) => { said[t] = (said[t] || 0) + n; }); w.came.forEach((t) => { got[t] = (got[t] || 0) + 1; });
        const keys = [...new Set([...Object.keys(said), ...Object.keys(got)])];
        if (w.hud.chips.length !== Object.keys(said).length) await fail('wave preview shows the same fog on two chips', at + ': ' + w.hud.chips.map((q) => q[0]).join(' '), page);
        const diff = keys.filter((k) => said[k] !== got[k]);
        if (diff.length) {
          const last = w.n === out.total;
          const oldf = diff.some((k) => k === 'oldfog');
          await fail('wave preview chips show fewer or other fog than come' + (last ? ' on the LAST wave (the fog bank is not counted)' : '') + (oldf ? ' (Old Fog)' : ''), at + ': ' + diff.map((k) => (NAME[k] || k) + ' chip ' + (said[k] || 0) + ', came ' + (got[k] || 0)).join(', '), page);
        } else {
          const order = (a) => a.filter((t, j) => a.indexOf(t) === j).join(' ');
          if (order(w.hud.chips.map((q) => q[0])) !== order(w.came)) await fail('wave preview chips are in a different order from the fog that comes', at + ': chips ' + order(w.hud.chips.map((q) => q[0])) + ', came ' + order(w.came), page);
        }
      } else if (w.came.length && !(out.night === 1 && w.n === 1)) await fail('no wave preview before a wave', at, page);
      // tide count: "N" means the tide is different N waves of fog from now (counting this one as the first)
      const real = (() => { for (let j = i + 1; j < ws.length; j++) if (ws[j].tide !== w.tide) return j - i; return null; })();
      for (const [when, h] of [['before', w.hud], ['during', w.during]]) {
        if (!h.tideRow) continue; checks++;
        const said = h.turns === '' ? null : +h.turns;
        if (said !== real && !(real === null && i + (said || 0) >= ws.length && ws.length === 30)) await fail('tide count says ' + (said === null ? 'the tide stays' : said) + ' but ' + (real === null ? 'it never turns again' : 'it turns after ' + real + ' wave(s)'), at + ' (' + when + ' the wave)', page);
        if (h.tide.toLowerCase() !== w.tide) await fail('tide label says ' + h.tide + ' while the fog walks the ' + w.tide + ' tide route', at, page);
      }
      // wave dots: blue dot for a high tide wave, big dot for a giant
      for (let k = 0; k < w.hud.dots.length; k++) {
        const j = (w.hud.dots[k].w || k + 1) - 1; if (j >= ws.length) break; // an endless strip starts near the wave at hand
        checks++;
        if (w.hud.dots[k].h !== (ws[j].tide === 'high') && !(out.night === 1 && w.n <= 3)) await fail('wave dot colour disagrees with the tide of that wave', label + ' dot ' + (j + 1) + ' seen at wave ' + w.n, page);
        if (w.hud.dots[k].b !== ws[j].boss) await fail('wave dot ' + (ws[j].boss ? 'does not mark a wave with a giant' : 'marks a giant in a wave without one'), label + ' wave ' + (j + 1), page);
      }
      if (+w.hud.lives !== w.lives) await fail('lives counter differs from real lives', at + ' ' + w.hud.lives + ' vs ' + w.lives, page);
      if (+w.hud.shells !== w.shells) await fail('shell counter differs from real shells', at + ' ' + w.hud.shells + ' vs ' + w.shells, page);
    }
  }
  for (let n = 1; n <= 28; n++) await run('Night ' + n, 'SC.start(' + n + ')');
  for (const seed of [11, 22, 33, 44, 55]) await run('Uncharted ' + seed, 'SC.coast(' + seed + ')');
  await run('Night 9 with Slack water taken before wave 1', 'SC.start(9); App.G.offer = { cards: [{ id: "slack" }] }; LC.pickFlotsam(App.G, 0)');
  await run('Endless', 'LCUI.startRun("endless", 0, { quiet: true }); SC.quiet()');
  { // the strip of wave dots has to end on the screen
    await page.evaluate(() => { LCUI.startRun('endless', 0, { quiet: true }); SC.quiet(); }); await frame(page); await frame(page);
    const d = await page.evaluate(() => { const i = document.querySelectorAll('#pvd i'); return { n: i.length, right: i.length ? Math.round(i[i.length - 1].getBoundingClientRect().right) : 0, vw: innerWidth }; });
    checks++; if (d.right > d.vw + 1) await fail('Endless wave-dot strip has ' + d.n + ' dots and runs off the right edge of the screen (last dot ends at x=' + d.right + ' on a ' + d.vw + ' px screen)', 'Endless', page);
  }

  // countdown, "call early" and what is paid
  const fresh = (prep) => page.evaluate((prep) => { SC.start(9); SC.tide('low'); App.G.shells = 100; eval(prep || ''); }, prep || '');
  const t2 = () => page.evaluate(() => document.getElementById('t-next2').textContent);
  for (const cd of [8, 5.5, 3.2, 0.4]) {
    await fresh('App.G.wave = 1; App.G.countdownOn = true; App.G.countdown = ' + cd); await frame(page); await frame(page);
    const said = await t2(), sec = +(/in (\d+)s/.exec(said) || [])[1], bonus = +(/\+(\d+) shells/.exec(said) || [])[1];
    const real = await page.evaluate(() => { const G = App.G, keep = G.countdown; let t = 0; const wave = G.wave; G.rtScale = 1; while (G.wave === wave && t < 30) { SC.step(G, 0.05); t += 0.05; } const out = Math.round(t * 100) / 100; G.wave = wave; G.phase = 'prep'; G.countdownOn = true; G.countdown = keep; G.queue.length = 0; G.enemies.length = 0; G.shells = 100; return out; });
    await frame(page); await page.click('#b-next'); const paid = (await page.evaluate(() => App.G.shells)) - 100;
    checks += 2;
    if (Math.ceil(real - 0.06) !== sec && Math.ceil(real) !== sec) await fail('countdown says "' + said + '" but the wave starts after ' + real + ' s', 'Night 9, ' + cd + ' s left', page);
    if ((bonus || 0) !== paid) await fail('call bonus shows +' + bonus + ' but ' + paid + ' shells are paid ("' + said + '")', 'Night 9, ' + cd + ' s left', page);
  }
  for (const live of [1, 12, 40]) {
    await fresh('const G = App.G; G.wave = 0; LC.startWave(G); G.queue = [{ t: 0, type: "wisp" }, { t: 1e9, type: "wisp" }]; G.waveT = 0; SC.step(G, 0.01)');
    await page.evaluate((live) => { const G = App.G; const e = G.enemies[0]; G.enemies = []; for (let i = 0; i < live; i++) G.enemies.push(Object.assign({}, e, { id: 1000 + i })); G.queue = []; G.phase = 'wave'; G.shells = 100; }, live);
    await frame(page); await frame(page);
    const said = await t2(), bonus = +(/\+(\d+) shells/.exec(said) || [])[1];
    if (isNaN(bonus)) continue;
    const normal = await page.evaluate(() => { const G = App.G, keep = { e: G.enemies, w: G.wave, s: G.shells, c: G.wavesCleared, st: G.phase, tt: G.tideTurns }; G.enemies = []; SC.step(G, 1 / 60); const v = G.shells - keep.s; G.enemies = keep.e; G.wave = keep.w; G.shells = keep.s; G.wavesCleared = keep.c; G.phase = keep.st; G.countdownOn = false; return v; });
    await frame(page); await frame(page); await page.click('#b-next');
    const paid = (await page.evaluate(() => App.G.shells)) - 100; checks++;
    if (paid - normal !== bonus) await fail('call bonus shows "' + said + '" but calling early pays ' + (paid - normal) + ' extra', 'Night 9 during wave 2, ' + live + ' fog alive', page);
  }

  // Burst: charges, recharge ring, aim circle, area hit
  async function burst(label, prep, coast) {
    await page.evaluate(([prep, coast]) => { if (coast) SC.coast(coast); else SC.start(9); SC.tide('low'); eval(prep); const G = App.G; G.phase = 'wave'; G.wave = 1; G.queue = [{ t: 0, type: 'drifter' }]; G.waveT = 0; SC.step(G, 0.01); G.enemies[0].x = 2; G.enemies[0].y = 2; G.queue = [{ t: 1e9, type: 'wisp' }]; }, [prep, coast || 0]);
    // charges shown against Bursts that can really be cast: full, one spent, none left
    for (const spent of [0, 1, 9]) {
      const was = await page.evaluate((spent) => { const G = App.G, keep = G.ab.charges; G.ab.charges = Math.max(0, G.ab.max - spent); return keep; }, spent);
      await frame(page); await frame(page);
      const on = await page.evaluate(() => document.querySelectorAll('#pips i.on').length);
      const casts = await page.evaluate(() => { const G = App.G, a = Object.assign({}, G.ab); let n = 0; while (n < 9 && LC.castSpot(G, 1, 1)) { n++; G.spot = null; } G.ab = a; return n; });
      checks++; if (casts !== on) await fail('Burst charges show ' + on + ' but ' + casts + ' Bursts can be cast', label + (spent ? spent === 1 ? ', one charge spent' : ', all charges spent' : ''), page);
      await page.evaluate((was) => { App.G.ab.charges = was; }, was);
    }
    await frame(page); await frame(page);
    // real hold on the sea, then read the circle and measure what a Burst there hits
    const cell = await page.evaluate(() => { for (let c = 4; c < 12; c++) if (!App.G.towerSet.some((t) => LC.cellAllows(App.G, t, c, 0))) return [c, 0]; return [8, 0]; });
    const [x, y] = await page.evaluate(([c, r]) => SC.cell(c, r), cell);
    await page.mouse.move(x, y); await page.mouse.down(); await frame(page);
    const ringOf = (hint) => page.evaluate((hint) => App.ui.aim ? SC.extra({ aim: App.ui.aim, overlayOpen: false, hint }, false).extra.filter((p) => p.op === 'stroke' && p.dash && p.w > 1.5).map((p) => p.w / 2) : null, hint);
    let circ = await ringOf(null); // as a player has it: no tutorial hint up
    if (circ && !circ.length) { checks++; await fail('holding a finger on the sea draws no Burst circle: the code that draws it runs only while a tutorial hint is up', 'every night and Uncharted', page); circ = await ringOf('aim-size'); } // still compare its size
    await page.mouse.up(); await page.evaluate(() => { App.G.spot = null; SC.quiet(); });
    const hit = await page.evaluate(() => {
      const G = App.G, e = G.enemies[0], rad = e.d.r, p = { x: 8, y: 4 };
      let lo = 0, hi = 6;
      for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; e.x = p.x + m; e.y = p.y; e.hp = e.maxhp = 1e9; G.spot = null; G.ab.charges = 2; LC.castSpot(G, p.x, p.y); G.spot = null; LC.landSpot(G, { x: p.x, y: p.y, power: 1 }); if (e.hp < 1e9) lo = m; else hi = m; }
      return { reach: lo, body: rad };
    });
    if (circ) {
      checks++;
      const drawn = circ.length ? Math.round(circ[0] * 100) / 100 : 0, area = Math.round((hit.reach - hit.body) * 100) / 100;
      if (Math.abs(drawn - area) > 0.1) await fail('Burst aim circle is ' + drawn + ' tiles but the Burst catches every fog touching a circle of ' + area + ' tiles', label, page);
    } else await fail('holding a finger on the sea during a wave does not start aiming', label, page);
    // recharge ring: after half the real time it should read about half a charge
    const rech = await page.evaluate(() => { const G = App.G; G.ab.charges = G.ab.max; G.spot = null; LC.castSpot(G, 1, 1); G.spot = null; const keep = Object.assign({}, G.ab); let t = 0; while (G.ab.charges < G.ab.max && t < 60) { SC.step(G, 0.05); t += 0.05; G.enemies[0].s = 1; } G.ab = keep; let u = 0; while (u < t / 2) { SC.step(G, 0.05); u += 0.05; G.enemies[0].s = 1; } return t; });
    await frame(page); await frame(page);
    const ringNow = await page.evaluate(() => ({ dash: parseFloat(document.getElementById('burstring').getAttribute('stroke-dasharray')), max: App.G.ab.max }));
    const shownFrac = ringNow.dash / 150.8 * ringNow.max - (ringNow.max - 1); checks++;
    if (Math.abs(shownFrac - 0.5) > 0.08) await fail('Burst recharge ring is ' + Math.round(shownFrac * 100) + '% full half way through the real ' + rech.toFixed(1) + ' s recharge', label, page);
  }
  await burst('Night 9', '');
  await burst('Night 9 with the Wide lens upgrade', 'App.G.fl.r += 0.3');
  await burst('Night 9 with the Lamp oil card', 'App.G.offer = { cards: [{ id: "lampoil" }] }; LC.pickFlotsam(App.G, 0)');
  await burst('Uncharted with the Big lens find', 'App.G.un.cards.biglens = true', 22);
  await burst('Uncharted, no finds', '', 22);

  // Storm Bell button
  for (const [label, meta, card] of [['Night 9', {}, 0], ['Night 9 with Bell metal card', {}, 'bellmetal'], ['Night 9 with Light clapper and Bell metal card', { k_bell: 1 }, 'bellmetal']]) {
    const before = await page.evaluate(([meta, card]) => { LCS.data.tree = meta; SC.start(9); LCS.data.tree = {}; SC.tide('low'); const G = App.G; const was = G.ab.bellCd; if (card) { G.offer = { cards: [{ id: card }] }; LC.pickFlotsam(G, 0); } return was; }, [meta, card]);
    await frame(page); await page.click('#b-bell'); await frame(page); await frame(page);
    const said = await page.evaluate(() => document.getElementById('bellt').textContent);
    const real = await page.evaluate(() => { const G = App.G, keep = G.ab.bell; let t = 0; while (!LC.bellReady(G) && t < 80) { SC.step(G, 0.05); t += 0.05; } G.ab.bell = keep; return Math.round(t * 10) / 10; });
    checks++; if (Math.abs(parseFloat(said) - real) > 1) await fail('Storm Bell button says ' + said + ' but it is ready after ' + real + ' s', label, page);
    if (card) {
      const now = await page.evaluate(() => App.G.ab.bellCd), saved = before - now; checks++;
      if (saved < 14) await fail('card "Bell metal: Storm Bell recharges 15 seconds faster tonight" makes it ' + saved + ' seconds faster', label + ' (' + before + ' s before, ' + now + ' s after)', page);
    }
  }
  // what other cards and the Storm Tide rules promise
  const eff = await page.evaluate(() => {
    const game = (card, night, extra) => { const G = LC.newGame(Object.assign({ seed: 3, meta: {}, night: night || 9, noEvents: true }, extra || {})); if (card) { G.offer = { cards: [{ id: card }] }; LC.pickFlotsam(G, 0); } return G; };
    const first = (G) => { G.lives = 1e9; LC.startWave(G); const n = G.queue.length; SC.step(G, 0.05); const e = G.enemies[0]; return { n, hp: e.maxhp, reward: e.d.reward }; };
    const slowOf = (card) => SC.lab({}, (L) => { if (card) L.G.boost.tar = 0.15; const t = L.put('net', 0, 0, 6, 4); const e = L.dummy(t.x + 1.5, t.y); let f = 1; L.step(3, () => { if (e.slowT > 0) f = Math.min(f, e.slowF); }); return Math.round((1 - f) * 100); });
    // Thick fog, wave by wave against the same night without the card
    const wave = (card, k) => { const G = game(card); G.wave = k - 1; G.lives = 1e9; LC.startWave(G); const n = G.queue.length; SC.step(G, 0.05); return { n, hp: G.enemies[0].maxhp }; };
    const shells = game('thick').shells - game().shells;
    const waves = [1, 2, 3, 4].map((k) => { const a = wave(null, k), b = wave('thick', k); return { k, plain: a.n, thick: b.n, hp: b.hp / a.hp }; });
    // Bountiful Sea (the rule of Storm Tide Night 11) against the same Storm Tide without it
    const storm = (rule) => { const G = LC.newGame({ seed: 3, meta: {}, night: 11, storm: true, noEvents: true }); if (!rule) { G.costMul = 1; G.rewardMul = 1; } G.lives = 1e9; return G; };
    const pops = (G) => { G.shells = 0; LC.startWave(G); let got = 0, guard = 0; while (G.phase === 'wave' && guard++ < 4000) { SC.step(G, 0.1); for (const e of G.enemies) if (!e.dead) { const was = G.shells; LC.hit(G, e, 1e9); got += G.shells - was; } } return got; };
    const price = (G) => { G.shells = 1000; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.place(G, 'harpoon', c, r)) return 1000 - G.shells; return 0; };
    const bounty = { pops: [pops(storm(false)), pops(storm(true))], price: [price(storm(false)), price(storm(true))] };
    const desc = { thick: LC.FLOTSAM.thick.desc };
    LC.useMap('harbor');
    return { shells, waves, tar: [slowOf(false), slowOf(true)], bounty, desc };
  });
  // the words on screen: a reworded card or rule fails until the measurement below is matched to the new words
  const words = await page.evaluate(() => ({ thick: LC.FLOTSAM.thick.desc }));
  const said = /^(\d+) shells now, but the fog is (\d+)% tougher for (\d+) waves\.?$/.exec(words.thick);
  checks += 6;
  if (!said) await fail('card "Thick fog: ' + words.thick + '" was reworded and is no longer measured: update this check', 'Flotsam card', page);
  else {
    const [, sh, pc, n] = said.map(Number);
    if (eff.shells !== sh) await fail('card "Thick fog" promises ' + sh + ' shells now and pays ' + eff.shells, 'Flotsam card, Night 6 on', page);
    const tough = eff.waves.filter((w) => w.hp > 1.001);
    if (tough.length !== n || tough.some((w) => Math.abs((w.hp - 1) * 100 - pc) > 1) || eff.waves.some((w) => w.plain !== w.thick)) await fail('card "Thick fog: ' + words.thick + '": ' + eff.waves.map((w) => 'wave ' + w.k + ' has ' + w.thick + ' fog (' + w.plain + ' without), ' + Math.round((w.hp - 1) * 100) + '% tougher').join('; '), 'Flotsam card, Night 6 on', page);
  }
  if (eff.tar[1] - eff.tar[0] !== 15) await fail('card "Tarred nets: Nets slow fog harder tonight. A 45% slow becomes 60%.": slow goes from ' + eff.tar[0] + '% to ' + eff.tar[1] + '%', 'Flotsam card', page);
  const BOUNTY = 'Popping fog pays more, but towers cost 20% more';
  if (!fs.readFileSync(new URL('../../src/sim.js', import.meta.url), 'utf8').includes("desc: '" + BOUNTY + "'")) await fail('the Bountiful Sea rule was reworded and is no longer measured: update this check', 'Storm Tide', page);
  const up = eff.bounty.price[1] / eff.bounty.price[0] - 1;
  if (!(eff.bounty.pops[1] > eff.bounty.pops[0] * 1.1) || Math.abs(up - 0.2) > 0.01) await fail('Storm Tide rule "Bountiful Sea: ' + BOUNTY + '": pops pay ' + eff.bounty.pops[1] + ' against ' + eff.bounty.pops[0] + ', a Harpoon costs ' + eff.bounty.price[1] + ' against ' + eff.bounty.price[0] + ' (+' + Math.round(up * 100) + '%)', 'Storm Tide with Bountiful Sea', page);
  await page.context().close();
  // HUD numbers must be on screen at every size
  for (const [W, H] of [[640, 360], [667, 375], [1280, 800]]) {
    const p = await open(W, H); await p.evaluate(() => { SC.start(28); SC.tide('low'); }); await frame(p); await frame(p);
    const cut = await p.evaluate(() => ['v-lives', 'v-shells', 'v-wave', 'v-turns', 'pvc', 'b-next', 'beamwrap', 'b-bell'].filter((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }));
    checks++; if (cut.length) await fail('HUD cut off at ' + W + 'x' + H + ': ' + cut, 'Night 28', p);
    await p.context().close();
  }
}

// ================= 6. night cards =================
async function cards() {
  // a save where night n is next, everything before it won with one star
  const upTo = (n) => { const s = save({ pearls: 0 }); s.campaign.won = {}; for (let i = 1; i < n; i++) s.campaign.won[i] = 1; s.normalWins = 0; return s; };
  const page = await open(852, 393);
  let prevNew = null;
  const pearlsBy = [0];
  for (let n = 1; n <= 28; n++) {
    await page.waitForTimeout(350); // a night closing its overlay late would take the map with it
    await page.evaluate((s) => { Object.assign(LCS.data, s); LCS.data.pendingScene = 0; delete LCS.data.pendingScene; LCUI.showNights(); }, upTo(n));
    // night n is the next one, so the map opens with its card up (tapping its lantern again would start it)
    await page.evaluate(() => LCUI.settle());
    const card = await page.evaluate(() => ({ head: (document.querySelector('#ns-card .cd-h b') || {}).textContent || '', waves: (document.querySelector('#ns-card .wv') || {}).textContent || '', sub: (document.querySelector('#ns-card .nsb') || {}).textContent || '', goal: (document.querySelector('#ns-card .chl') || {}).textContent || '', tide: (document.querySelector('#ns-card .td') || {}).textContent || '', reward: (document.querySelector('#ns-card .rw') || {}).textContent || '' }));
    const at = 'Night ' + n + ' card';
    if (!card.head.startsWith('Night ' + n + ':')) { await fail('the card for the night did not open', at, page); continue; }
    // play the night on a clean copy: waves, tide turns, what comes
    const real = await page.evaluate((n) => {
      const G = LC.newGame({ seed: 4, meta: {}, night: n, noEvents: true }); G.noOffers = true; G.lives = 1e9;
      let turns = 0, waves = 0, tide = null; const types = new Set(); let splitters = 0, fog = 0;
      while (G.phase !== 'victory' && waves < 60) {
        if (!LC.startWave(G)) break; waves++; if (tide && G.tide !== tide) turns++; tide = G.tide;
        for (const q of G.queue) { types.add(q.type); fog++; if (q.type === 'drifter' || q.type === 'fogwhale') splitters++; }
        G.queue.length = 0; SC.step(G, 1 / 60);
      }
      return { waves, turns, first: LC.tideFor(G, 1), types: [...types], splitters, fog };
    }, n);
    checks += 3;
    const saidWaves = parseInt(card.waves, 10);
    if (saidWaves !== real.waves) await fail('night card says ' + saidWaves + ' waves, the night has ' + real.waves, at, page);
    const NUM = { once: 1, twice: 2, 'three times': 3, 'four times': 4, 'five times': 5, 'six times': 6, 'seven times': 7 };
    const m = /turns (once|twice|\w+ times)/.exec(card.tide), saidTurns = m ? NUM[m[1]] : /stays (high|low)/.test(card.tide) ? 0 : null;
    if (saidTurns !== null && saidTurns !== real.turns) await fail('night card tide line "' + card.tide + '" but the tide turns ' + real.turns + ' time(s)', at, page);
    if (/stays high/.test(card.tide) && real.first !== 'high') await fail('night card tide line "' + card.tide + '" but the night starts at low tide', at, page);
    if (!card.tide && n !== 1) await fail('night card has no tide line', at, page);
    // blurb claims about "everything" / "every kind"
    const all = ['wisp', 'puff', 'crawler', 'snuffer', 'drifter', 'shellback'];
    for (const line of [card.sub, await page.evaluate((n) => LC.NIGHTS[n].sub + '.', n)]) {
      if (/every kind of fog|a little of everything/i.test(line)) { const miss = all.concat(/every kind/i.test(line) ? ['fogwhale'] : []).filter((t) => !real.types.includes(t)); checks++; if (miss.length) await mislead('night card says "' + line + '" but no ' + miss.join(' or ') + ' comes', at, page); }
      if (/everything splits/i.test(line) && real.splitters < real.fog) await mislead('night card says "' + line + '" but only ' + Math.round(100 * real.splitters / real.fog) + '% of the fog splits', at, page);
    }
    // the star goal: play it to the letter and one step past it
    const goal = card.goal.replace(/^[^A-Z]*/, '');
    const stars = (acts) => page.evaluate(([n, acts]) => {
      const nd = LC.NIGHTS[n]; const G = LC.newGame({ seed: 4, meta: {}, night: n, noEvents: true }); G.shells = 1e6;
      if (acts.build) { let left = acts.build; for (const t of G.towerSet) { if (t === acts.never) continue; for (let r = 0; r < 8 && left > 0; r++) for (let c = 0; c < 16 && left > 0; c++) if (LC.place(G, t, c, r)) left--; } if (left) return null; }
      if (acts.one) { let done = false; for (let r = 0; r < 8 && !done; r++) for (let c = 0; c < 16 && !done; c++) done = !!LC.place(G, acts.one, c, r); if (!done) return null; }
      if (acts.bell) { G.ab.bellOK = true; G.ab.bell = 0; if (!LC.castBell(G)) return null; }
      G.lives -= acts.lose || 0; G.phase = 'victory'; G.wavesCleared = G.total; return LC.result(G).stars;
    }, [n, acts]);
    let mm, ok = null, broke = null;
    const towerId = (name) => page.evaluate((name) => Object.keys(LC.TOWER_DEFS).find((k) => LC.TOWER_DEFS[k].name === name), name);
    if ((mm = /build (\d+) towers or fewer/.exec(goal))) { ok = await stars({ build: +mm[1] }); broke = await stars({ build: +mm[1] + 1 }); }
    else if ((mm = /don't build a ([A-Z][\w ]*?)\.?$/.exec(goal))) { const id = await towerId(mm[1]); ok = await stars({ build: 2, never: id }); broke = await stars({ one: id }); }
    else if (/ring the Storm Bell/.test(goal)) { ok = await stars({}); broke = await stars({ bell: true }); }
    else if (/without losing a life/.test(goal)) { ok = await stars({}); broke = await stars({ lose: 1 }); }
    checks++;
    if (ok !== null && (ok !== 3 || (broke !== null && broke !== 2))) await fail('night card star goal "' + goal + '": doing that gives ' + ok + ' stars, breaking it gives ' + broke, at, page);
    else if (ok === null) console.log('info cards: ' + at + ': star goal not exercised ("' + card.goal + '")');
    if (/build a (\w+)/.test(goal) && /don't build/.test(goal)) { const id = await towerId(/don't build a ([A-Z][\w ]*?)\.?$/.exec(goal)[1]); const has = await page.evaluate(([n, id]) => LC.NIGHTS[n].towers.includes(id), [n, id]); if (!has) await mislead('star goal forbids a tower the night does not offer', at, page); }
    // the reward: win it with the real results card and see what arrived
    const paid = await page.evaluate(([n]) => {
      SC.start(n); const G = App.G, d = LCS.data; const before = { pearls: d.pearls, towers: LCUI.camp.towers().slice(), lamp: LCUI.camp.tower('lamppost'), tree: Object.keys(d.tree || {}), storm: LCUI.camp.storm(), bell: LC.newGame({ night: n, noEvents: true }).ab.bellOK };
      G.phase = 'victory'; G.wave = G.total; G.wavesCleared = G.total; LCUI.showResults();
      const after = { pearls: d.pearls, towers: LCUI.camp.towers().slice(), lamp: LCUI.camp.tower('lamppost'), tree: Object.keys(d.tree || {}), storm: LCUI.camp.storm(), bell: n < 28 ? LC.newGame({ night: n + 1, noEvents: true }).ab.bellOK : true };
      const res = (document.querySelector('.modal.res') || {}).textContent || '';
      let bellCd = null; if (n === 11) bellCd = LC.newGame({ meta: LCUI.meta(d), night: 12, noEvents: true }).ab.bellCd;
      return { before, after, waves: G.total, res, bellCd, next: n < 28 ? LC.NIGHTS[n + 1].towers : [], cheapest: Math.min(...Object.values(LC.UPGRADES).map((u) => u.cost)) };
    }, [n]);
    pearlsBy[n] = pearlsBy[n - 1] + (paid.after.pearls - paid.before.pearls);
    const gainedTowers = paid.after.towers.filter((t) => !paid.before.towers.includes(t));
    const shownPearls = +(/Pearls (?:earned|\([^)]*\))\+(\d+)/.exec(paid.res) || [])[1];
    const bonus = paid.after.pearls - paid.before.pearls - shownPearls;
    const saidBonus = +(/\+?(\d+) pearls/.exec(card.reward) || [])[1];
    checks += 2;
    if (/\+\d+ pearls|^\+/.test(card.reward) && saidBonus && bonus !== saidBonus) await fail('night card reward says ' + saidBonus + ' pearls but winning pays ' + bonus + ' on top', at, page);
    const rw = await page.evaluate((n) => LC.NIGHTS[n].reward, n); // only to know which promise to test
    if (rw.kind === 'pearls' && bonus !== rw.n) await fail('winning pays ' + bonus + ' bonus pearls, not the ' + rw.n + ' the reward names', at, page);
    if (rw.kind === 'village' && (bonus !== rw.n || pearlsBy[n] < paid.cheapest)) await fail('village reward: "enough to rebuild your first house" but ' + pearlsBy[n] + ' pearls by now (bonus ' + bonus + ' of ' + rw.n + ' pearls), cheapest house ' + paid.cheapest, at, page);
    if (rw.kind === 'tower') {
      const def = await page.evaluate((id) => LC.TOWER_DEFS[id].name, rw.id);
      if (!gainedTowers.includes(rw.id) && !paid.after.lamp) await fail('reward tower ' + def + ' is not unlocked after winning', at, page);
      if (n < 28 && !paid.next.includes(rw.id)) await fail('reward tower ' + def + ' cannot be built on the next night', at, page);
    }
    if (rw.kind === 'lens' && !(paid.after.bell && !paid.before.bell)) await fail('reward "Storm Bell" but the bell is ' + (paid.after.bell ? 'already there on the night itself' : 'missing on the next night'), at, page);
    if (rw.kind === 'node' && paid.bellCd !== 35) await fail('reward "Storm Bell now recharges in 35 seconds" but it takes ' + paid.bellCd, at, page);
    if (rw.kind === 'storm' && !paid.after.storm) await fail('reward "Storm Tide" but it stays locked', at, page);
  }
  // the tower pick screen (Night 7 on): fog shown against fog that comes, tide count against real turns
  for (let n = 7; n <= 28; n++) {
    const shown = await page.evaluate(([s, n]) => { Object.assign(LCS.data, s); SC.start(1); if (!LCUI.picksTonight(n)) return null; LCUI.startRun('night', n); const o = document.getElementById('overlay'); return { fog: [...o.querySelectorAll('.lofog .pvi')].map((e) => e.title), tide: (o.querySelector('.lofog small') || {}).textContent || '', offered: [...o.querySelectorAll('button[data-t]')].map((b) => b.dataset.t) }; }, [upTo(n), n]);
    if (!shown) continue;
    const real = await page.evaluate((n) => {
      const G = LC.newGame({ seed: 4, meta: {}, night: n, noEvents: true }); G.noOffers = true; G.lives = 1e9; let turns = 0, tide = null; const types = new Set();
      while (G.phase !== 'victory' && LC.startWave(G)) { if (tide && G.tide !== tide) turns++; tide = G.tide; G.queue.forEach((q) => types.add(LC.ENEMY_DEFS[q.type].name)); G.queue.length = 0; SC.step(G, 1 / 60); }
      return { turns, fog: [...types], towers: LC.NIGHTS[n].towers };
    }, n);
    const at = 'Night ' + n + ' tower pick';
    await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} })); // so the saved screenshot is not mid-fade
    checks += 2;
    if (shown.fog.length) {
      const miss = real.fog.filter((t) => !shown.fog.includes(t)), extra = shown.fog.filter((t) => !real.fog.includes(t));
      if (miss.length || extra.length) await fail('tower pick screen fog list is wrong', at + ': ' + (miss.length ? 'comes but not shown: ' + miss : '') + (extra.length ? ' shown but never comes: ' + extra : ''), page);
      const m = /turns (once|twice|\d+ times)/.exec(shown.tide), said = m ? (m[1] === 'once' ? 1 : m[1] === 'twice' ? 2 : parseInt(m[1], 10)) : 0;
      if (said !== real.turns) await fail('tower pick screen says "' + shown.tide + '" but the tide turns ' + real.turns + ' time(s)', at, page);
    }
  }
  await page.context().close();
  // cards must be readable at the other sizes
  for (const [W, H] of [[640, 360], [667, 375], [1280, 800]]) {
    const p = await open(W, H, upTo(11));
    await p.evaluate(() => LCUI.showNights()); await p.waitForTimeout(400);
    const cut = await p.evaluate(() => { LCUI.settle(); return ['.cd-h b', '.wv', '.chl', '.td', '.rw'].filter((s) => { const e = document.querySelector('#ns-card ' + s); if (!e) return true; const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible'; }); });
    checks++; if (cut.length) await fail('night card text missing or cut off at ' + W + 'x' + H + ': ' + cut, 'Night 11 card', p);
    await p.context().close();
  }
}

const RUN = { lights, ring, range, panel, hud, cards };
for (const name of SECTIONS) {
  if (!want.includes(name)) continue;
  const t = Date.now(), c = checks;
  try { await RUN[name](); } catch (e) { await fail('section ' + name + ' crashed: ' + e.message.split('\n')[0], e.stack.split('\n')[1]); }
  console.log('info ' + name + ': ' + (checks - c) + ' comparisons in ' + ((Date.now() - t) / 1000).toFixed(1) + ' s');
}
for (const e of [...new Set(errors)]) await fail('page error: ' + e);
await browser.close();
let n = 0, known = 0;
const order = { FAIL: 0, MISLEADING: 1 };
for (const f of [...finds.values()].sort((a, b) => order[a.level] - order[b.level])) {
  const k = KNOWN.find((q) => q.match.test(f.text));
  const line = (k ? 'KNOWN' : f.level) + ' ' + f.text + (f.wheres.length ? '  [' + f.wheres.length + ' place(s): ' + whereList(f.wheres) + ']' : '') + (f.shot ? '  {' + f.shot + '}' : '') + (k ? '  (not counted: ' + k.why + ')' : '');
  console.log(line); if (k) known++; else n++;
}
console.log((n ? n + ' mismatches' : 'shown check: screen and rules agree') + ' (' + checks + ' comparisons, ' + known + ' known exceptions, ' + ((Date.now() - T0) / 1000).toFixed(0) + ' s)');
process.exit(n ? 1 : 0);
