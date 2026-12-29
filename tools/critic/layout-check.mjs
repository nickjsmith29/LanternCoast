// Every screen at every size, measured: off screen, under the notch, on top of each other, cut off, hard to read, too small to tap.
//   LC_OUT=/tmp/b node tools/build.mjs ; serve /tmp/b over http ; node tools/critic/layout-check.mjs URL [OUTDIR] [--sizes 640x360,667x375] [--screens a,b]
// Sizes: 640x360, 667x375, 852x393 with a 59 px notch, 960x540, 1280x800. Screens are reached the way tour.mjs reaches them.
// Contrast is read from the pixels behind each line of text (the text is hidden for a second picture); tap size by asking
// what sits 19 px around each button's middle, so hit areas drawn with ::after count. One line per problem, with its sizes.
// Not judged: looks, anything painted on the canvas, pictures. Exit 1 on any problem.
import { createRequire } from 'module';
import fs from 'fs';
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

// ---------- measured in the page ----------
function measure(notch) {
  const W = innerWidth, H = innerHeight, out = [];
  const name = (e) => (e.id ? '#' + e.id : e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/)[0] : e.tagName.toLowerCase());
  const short = (t) => t.replace(/\s+/g, ' ').trim().slice(0, 50);
  const overlay = document.querySelector('#overlay.show');
  const rootEl = overlay || document.getElementById('app');
  const shown = (e) => { for (let q = e; q && q !== document.body; q = q.parentElement) { const s = getComputedStyle(q); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.15) return false; } return true; };
  const scroller = (e) => { for (let q = e.parentElement; q && q !== rootEl; q = q.parentElement) { const s = getComputedStyle(q); if (/(auto|scroll)/.test(s.overflowY + s.overflowX) && (q.scrollHeight > q.clientHeight + 1 || q.scrollWidth > q.clientWidth + 1)) { const b = q.getBoundingClientRect(); if (b.top >= -1 && b.bottom <= H + 1 && b.left >= -1 && b.right <= W + 1) return q; } } return null; };
  // every line of text that is on show
  const texts = [];
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || !el || el.closest('svg') || !shown(el)) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter((q) => q.width > 1 && q.height > 1);
    let hiddenAway = false; for (let p = el; p && p !== rootEl; p = p.parentElement) { const st = getComputedStyle(p), b = p.getBoundingClientRect(); if (/(hidden|clip)/.test(st.overflow) && (b.width < 4 || b.height < 4)) hiddenAway = true; }
    if (rects.length && !hiddenAway) texts.push({ el, t: short(n.textContent), rects, sc: scroller(el) });
  }
  const buttons = [...rootEl.querySelectorAll('button, [role="button"], a[href], textarea')].filter((b) => shown(b) && b.getBoundingClientRect().width > 1 && getComputedStyle(b).pointerEvents !== 'none');
  const island = (q) => notch && q.top < H / 2 + 63 && q.bottom > H / 2 - 63 && (q.left < notch - 4 || q.right > W - notch + 4);
  for (const x of texts) {
    if (x.sc) continue;
    for (const q of x.rects) {
      if (q.left < -1 || q.right > W + 1 || q.top < -1 || q.bottom > H + 1) { out.push(['off screen', '"' + x.t + '" runs off the screen']); break; }
      if (island(q)) { out.push(['notch', '"' + x.t + '" sits under the notch']); break; }
    }
    // cut off: the line sticks out of a parent that hides its overflow, or is shortened with an ellipsis
    for (let p = x.el; p && p !== rootEl; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.textOverflow === 'ellipsis' && p.scrollWidth > p.clientWidth + 1) { out.push(['cut off', '"' + x.t + '" is shortened with "..."']); break; }
      if (/(hidden|clip)/.test(s.overflow + s.overflowX + s.overflowY)) { const b = p.getBoundingClientRect(); if (x.rects.some((q) => q.right > b.right + 2 || q.left < b.left - 2 || q.bottom > b.bottom + 3 || q.top < b.top - 3)) { out.push(['cut off', '"' + x.t + '" is cut off by ' + name(p)]); break; } }
    }
    // spilling out of its own button or card
    const box = x.el.closest('button, .modal, #bubble, .pill, #tp');
    let own = false; for (let p = x.el; p && p !== box; p = p.parentElement) { const st = getComputedStyle(p); if (st.backgroundImage !== 'none' || !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(st.backgroundColor)) own = true; } // a name plate hung under a button is meant to stick out
    const bs = box && !own && getComputedStyle(box), drawn = bs && (bs.backgroundImage !== 'none' || !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(bs.backgroundColor) || parseFloat(bs.borderTopWidth) > 0);
    if (drawn) { const b = box.getBoundingClientRect(); if (x.rects.some((q) => q.right > b.right + 3 || q.left < b.left - 3 || q.bottom > b.bottom + 4)) out.push(['cut off', '"' + x.t + '" spills out of ' + name(box)]); }
  }
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    if (a.rects.some((p) => b.rects.some((q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 4))) out.push(['overlap', '"' + a.t + '" and "' + b.t + '" are printed over each other']);
  }
  // boxes that pop up must not lie on one another
  const words = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const pops = [['the tip', document.querySelector('#bubble.show')], ['the message', document.querySelector('.pill')], ['the tower panel', document.getElementById('tp')], ['the build ring', document.querySelector('#ring .rb') && document.getElementById('ring')], ['the card', overlay && overlay.querySelector('.modal')], ['the big words', document.querySelector('body.bigon #big')], ['the held cards', document.querySelector('#held i') && document.getElementById('held')], ['the fog chips', overlay ? null : document.getElementById('pv')]]
    .filter(([, e]) => e && shown(e)).map(([n, e]) => [n, n === 'the build ring' ? [...e.querySelectorAll('.rb')].map((q) => q.getBoundingClientRect()) : n === 'the big words' ? [words(e)] : [e.getBoundingClientRect()]]).filter(([, r]) => r.some((q) => q.width > 1 && q.bottom > 0 && q.top < H));
  for (let i = 0; i < pops.length; i++) for (let j = i + 1; j < pops.length; j++) if (pops[i][1].some((p) => pops[j][1].some((q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 6 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 6))) out.push(['overlap', pops[i][0] + ' lies on ' + pops[j][0]]);
  for (const b of buttons) {
    const r = b.getBoundingClientRect(), label = short(b.getAttribute('aria-label') || b.innerText || name(b)) || name(b);
    if (scroller(b)) continue;
    const seen = Math.max(0, Math.min(r.right, W) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0));
    if (seen < r.width * r.height * 0.75) { out.push(['off screen', 'button "' + label + '" is partly off the screen']); continue; }
    const mid = { left: r.left + r.width * 0.5, right: r.left + r.width * 0.5, top: r.top + r.height * 0.5, bottom: r.top + r.height * 0.5 };
    if (island(mid)) out.push(['notch', 'button "' + label + '" is under the notch']);
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, mine = (x, y) => { const h = document.elementFromPoint(x, y); return !!h && (b === h || b.contains(h)); };
    if (!mine(cx, cy)) { const h = document.elementFromPoint(cx, cy); if (!b.disabled) out.push(['covered', 'button "' + label + '" is covered by ' + (h ? name(h) : 'nothing')]); continue; }
    if (b.disabled) continue;
    // 40 px: a point 19 px from the middle must still be this button, on both sides of at least one diagonal-free axis
    const wide = Math.max(r.width, (mine(cx - 19, cy) ? 19 : 0) + (mine(cx + 19, cy) ? 19 : 0)), tall = Math.max(r.height, (mine(cx, cy - 19) ? 19 : 0) + (mine(cx, cy + 19) ? 19 : 0));
    if (wide < 38 || tall < 38) out.push(['small tap', 'button "' + label + '" is ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' px to tap (under 40)']);
  }
  // for the contrast pass
  const lines = [];
  for (const x of texts) {
    if (x.el.closest('button:disabled, .lock, .off, .no') || x.sc) continue;
    const s = getComputedStyle(x.el); let op = 1; for (let q = x.el; q && q !== document.body; q = q.parentElement) op *= +getComputedStyle(q).opacity;
    const m = /rgba?\(([^)]+)\)/.exec(s.webkitTextFillColor || s.color); if (!m) continue;
    const c = m[1].split(',').map(Number); if ((c[3] === 0) || s.backgroundClip === 'text') continue;
    const q = x.rects[0]; if (q.left < 0 || q.top < 0 || q.right > W || q.bottom > H) continue;
    lines.push({ t: x.t, c: [c[0], c[1], c[2], (c[3] === undefined ? 1 : c[3]) * op], x: q.left, y: q.top, w: q.width, h: q.height, size: parseFloat(s.fontSize), stroke: s.textShadow !== 'none' || parseFloat(s.webkitTextStrokeWidth) > 0 });
  }
  return { out, lines };
}
// the pixels behind each line, from a picture taken with all text made transparent
function contrast([png, lines]) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => {
      const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
      const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      const lum = (p) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]); };
      const bad = [];
      for (const L of lines) {
        const d = g.getImageData(Math.floor(L.x), Math.floor(L.y), Math.max(1, Math.floor(L.w)), Math.max(1, Math.floor(L.h))).data, rs = [];
        for (let i = 0; i < d.length; i += 4 * 7) {
          const bg = [d[i], d[i + 1], d[i + 2]], a = L.c[3], fg = bg.map((v, k) => L.c[k] * a + v * (1 - a));
          const x = lum(fg), y = lum(bg); rs.push((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05));
        }
        rs.sort((a, b) => a - b);
        const mid = rs[Math.floor(rs.length / 2)], need = L.stroke ? 2 : 3; // an outline or shadow carries the letters
        if (mid < need - 0.1) bad.push(['hard to read', '"' + L.t + '" has contrast ' + mid.toFixed(1) + ':1 against what is behind it (needs ' + need + ')']);
      }
      res(bad);
    };
    im.src = 'data:image/png;base64,' + png;
  });
}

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
      if (MIN_TEXT) for (const L of m.lines) if (L.size < MIN_TEXT) add(screen, 'small text', '"' + L.t + '" is ' + L.size + ' px (needs ' + MIN_TEXT + ')', size);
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
