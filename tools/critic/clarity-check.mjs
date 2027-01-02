// The clarity fixes of LC-cg0.2 and later, each held against the running game.
//   LC_OUT=/tmp/b node tools/build.mjs ; serve /tmp/b over http ; node tools/critic/clarity-check.mjs URL OUTDIR
//   --only mark,tide,oldfog,tips,prompt,cards,wave,cleared,fogwait,relight,title,tideline,wet,double,burst,nethint,fps,moveback,small   run some sections only
//   --root DIR          the repo whose packs the "small" section builds (default: this one)
//   --sabotage NAME     break one thing in the served page (in memory) to see its check fail
//   --prove             run every sabotage and confirm each one adds a FAIL
// Exit 1 if any FAIL.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf('--' + n); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, v && !v.startsWith('--') ? 2 : 1); return v && !v.startsWith('--') ? v : true; };
const ONLY = flag('only'), SABOTAGE = flag('sabotage'), PROVE = flag('prove'), ROOT = flag('root') || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [URL_, OUT] = argv;
if (!URL_ || !OUT) { console.log('usage: node tools/critic/clarity-check.mjs URL OUTDIR [--only a,b] [--root DIR] [--sabotage NAME] [--prove]'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const S = {
  'no-mark': { sec: 'mark', rep: [["ctx.strokeStyle = '#FFF1CC';", "ctx.strokeStyle = 'rgba(0,0,0,0)';"]] },
  'no-preview-in-wave': { sec: 'tide', rep: [["(G.phase !== 'prep' && G.phase !== 'wave')) return null;", "G.phase !== 'prep') return null;"]] },
  'night1-told': { sec: 'tide', rep: [["if (LC.tideTurnsIn(G) !== 1 || (G.night === 1 && G.tideTurns === 0)) return null;", 'if (LC.tideTurnsIn(G) !== 1) return null;']] },
  'drop-everyone': { sec: 'tide', rep: [["return LC.terrain(t.c, t.r) === 'S' && t.type !== 'lamppost'", "return LC.terrain(t.c, t.r) === 'S'"]] },
  'free-move': { sec: 'tide', rep: [["if (G.haul > 0 && G.night >= 4) {", "if (G.night >= 1) { UI.showBubble('Move a tower for free.', 'tide'); } if (G.haul > 0 && G.night >= 4) {"]] },
  'oldfog-at-once': { sec: 'oldfog', rep: [['var OLDFOG_WARN = 3;', 'var OLDFOG_WARN = 0;']] },
  'tip-flag-early': { sec: 'tips', rep: [["fogPill = { G: G, type: type, el: pillEl, up: 0, last: now };", "fogPill = { G: G, type: type, el: pillEl, up: 0, last: now }; told(type);"]] },
  'tip-again': { sec: 'tips', rep: [["if (LC.ENEMY_DEFS[type].boss || LCS.data.seen['tip-' + type]) return;", 'if (LC.ENEMY_DEFS[type].boss) return;'], ["if (G._due[list[i]] && !LCS.data.seen['tip-' + list[i]]) return list[i];", 'if (G._due[list[i]]) return list[i];']] },
  'puff-said-again': { sec: 'tips', rep: [["told(NEW_TIP_TELLS[t]); });", "0; });"]] },
  'puff-said-again-prep': { sec: 'fogwait', rep: [["told(NEW_TIP_TELLS[t]); });", "0; });"]] },
  'puff-told-unshown': { sec: 'tips', rep: [["function fogsComing(G, w) { ", "function fogsComing(G, w) { if (G.night === 2) told('puff'); "]] },
  'bell-after-rung': { sec: 'tips', rep: [["if (d.newFeature === 'lens' && !seen.bellHint && !seen.rung)", "if (d.newFeature === 'lens' && !seen.bellHint)"], ["if (key === 'bellhint') return !G.st.bells && !LCS.data.seen.rung;", "if (key === 'bellhint') return true;"]] },
  'prompt-on-start': { sec: 'prompt', rep: [['#tops{align-items:flex-end}', '#tops{align-items:flex-end}#bubble{position:fixed;right:0;bottom:0;width:340px}']] },
  'wave-plus-one': { sec: 'wave', rep: [["var nw = G.phase === 'prep' ?", "var nw = G.phase !== 'wave' ?"]] },
  'cleared-on-spots': { sec: 'cleared', rep: [['margin:0 auto;padding:3px 12px', 'margin:0 8px;padding:3px 12px']] },
  'cleared-stays': { sec: 'cleared', rep: [['clearT = setTimeout(unclear, 2600, true);', '']] },
  'fog-waits': { sec: 'fogwait', rep: [["if (hint && !pillEl && hintUp >= HINT_READ) UI.hideBubble();", '']] },
  'breath-kept': { sec: 'relight', rep: [["LCR.forgetBreath(); document.body", "document.body"]] },
  'title-over-toast': { sec: 'title', rep: [["bigT = setTimeout(unbig, 1600, true);", "bigT = setTimeout(function () { document.body.classList.remove('bigon'); }, 1600, true);"]] },
  'line-before-arrows': { sec: 'tideline', rep: [["msgQ[i].arrows && !LCR.comingTide(App.G)", "false"]] },
  'wet-tip-stays': { sec: 'wet', rep: [["if (key === 'tide') return G.tide === 'high';", '']] },
  'ring-shut': { sec: 'double', rep: [["performance.now() - ringTapAt < 350", "false"]] },
  'burst-anywhere': { sec: 'burst', rep: [['else if (fogNear(p)) {', 'else if (G.enemies.length) {']] },
  'net-cut-off': { sec: 'nethint', rep: [["hintUp < HINT_KEEP) hintBrief = true;", 'hintUp < 0) hintBrief = true;']] },
  'fps-empty': { sec: 'fps', rep: [["fpsEl.style.display = fpsEl.textContent ? '' : 'none'; // never", "fpsEl.style.display = ''; // never"], [';white-space:nowrap;display:none', ';white-space:nowrap']] },
  'back-never': { sec: 'moveback', rep: [['noteFloodMove(G, ht, oc, orr); if', 'if']] },
  'small-count': { sec: 'small', rep: [["color:#ffd98a;font:800 11px/1.1", "color:#ffd98a;font:800 10px/1.1"], [".modal.lo .brb .cnt{font-size:11px}", ".modal.lo .brb .cnt{font-size:9.5px}"]] }
};
const SECTIONS = ['mark', 'tide', 'oldfog', 'tips', 'prompt', 'cards', 'wave', 'cleared', 'fogwait', 'relight', 'title', 'tideline', 'wet', 'double', 'burst', 'nethint', 'fps', 'moveback', 'small'];
const want = ONLY ? String(ONLY).split(',') : SECTIONS;

if (PROVE) {
  let bad = 0;
  for (const [name, sab] of Object.entries(S)) {
    if (!want.includes(sab.sec)) continue;
    let out;
    try { out = execFileSync(process.execPath, [process.argv[1], URL_, OUT + '/prove', '--only', sab.sec, '--sabotage', name, '--root', ROOT], { encoding: 'utf8', maxBuffer: 1 << 26 }); } catch (e) { out = (e.stdout || '') + (e.stderr || ''); }
    const line = out.split('\n').find((l) => l.startsWith('FAIL'));
    if (!line) bad++;
    console.log((line ? 'proved     ' : 'NOT PROVED ') + name + '  ' + (line || out.split('\n').slice(-3).join(' | ')).slice(0, 200));
  }
  process.exit(bad ? 1 : 0);
}

let fails = 0, checks = 0;
const check = (ok, what, got) => { checks++; if (!ok) { fails++; console.log('FAIL ' + what + (got === undefined ? '' : '  (' + (typeof got === 'string' ? got : JSON.stringify(got)) + ')')); } };
const browser = await playwright.chromium.launch();
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SIZES = [[800, 450], [1280, 720], [844, 390], [667, 375]];
function save(won, extra) {
  const w = {}; for (let i = 1; i <= won; i++) w[i] = 2;
  return Object.assign({ v: 2, muted: true, analyticsOff: true, tutorialDone: won > 0, runs: won, seen: {}, campaign: { won: w, log: { enemies: {}, towers: {} }, v: 1 } }, extra || {});
}
async function open(data, W = 800, H = 450, opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: W, height: H }, serviceWorkers: 'block' }, opts || {}));
  await ctx.route((u) => /^https?:$/.test(u.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => r.abort()); // nothing outside this computer
  if (SABOTAGE) {
    const sab = S[SABOTAGE]; if (!sab) { console.log('unknown sabotage ' + SABOTAGE); process.exit(2); }
    await ctx.route((u) => u.href.split('?')[0] === new URL(URL_).href.split('?')[0], async (route) => {
      const res = await route.fetch(); let body = await res.text();
      for (const [a, b] of sab.rep) { if (!body.includes(a)) { console.log('SABOTAGE ' + SABOTAGE + ' cannot apply: ' + a); process.exit(2); } body = body.split(a).join(b); }
      await route.fulfill({ response: res, body });
    });
  }
  await ctx.addInitScript((d) => { if (!sessionStorage.x) { localStorage.setItem('lantern-coast-v1', JSON.stringify(d)); sessionStorage.x = 1; } }, data);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL_); await p.waitForFunction(() => window.App && window.App.G && !document.getElementById('boot'), null, { timeout: 30000 });
  await p.evaluate(() => {
    // what is being said right now, and every line said since the last look
    window.CK = { said: [], said_: () => [...document.querySelectorAll('.pill, #bubble.show #bubble-t')].map((e) => e.textContent) };
    setInterval(() => CK.said_().forEach((t) => { if (CK.said.indexOf(t) < 0) CK.said.push(t); }), 50);
    CK.quiet = () => { LCUI.messagesReset(); LCUI.hideBubble(); document.querySelectorAll('.pill').forEach((e) => e.remove()); CK.said = []; };
    // strokes and fills of one colour painted in the next frame
    CK.painted = (colour) => new Promise((done) => {
      const ctx = document.getElementById('scene').getContext('2d'), s = ctx.stroke, f = ctx.fill, out = { stroke: 0, fill: 0 };
      ctx.stroke = function () { if (String(ctx.strokeStyle).toLowerCase() === colour) out.stroke++; return s.apply(ctx, arguments); };
      ctx.fill = function () { if (String(ctx.fillStyle).toLowerCase() === colour) out.fill++; return f.apply(ctx, arguments); };
      requestAnimationFrame(() => { ctx.stroke = s; ctx.fill = f; requestAnimationFrame(() => { ctx.stroke = function () { if (String(ctx.strokeStyle).toLowerCase() === colour) out.stroke++; return s.apply(ctx, arguments); }; ctx.fill = function () { if (String(ctx.fillStyle).toLowerCase() === colour) out.fill++; return f.apply(ctx, arguments); }; out.stroke = out.fill = 0; requestAnimationFrame(() => { ctx.stroke = s; ctx.fill = f; done(out); }); }); });
    });
    CK.start = (n) => { LCUI.startRun('night', n); const b = document.getElementById('lo-go'); if (b) b.click(); };
    CK.sand = (type) => { const G = App.G; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.terrain(c, r) === 'S' && LC.canPlace(G, type, c, r).ok) return LC.place(G, type, c, r); return null; };
    CK.spot = (type, ground) => { const G = App.G; for (let r = 1; r < LC.ROWS - 1; r++) for (let c = 2; c < LC.COLS - 2; c++) if ((!ground || LC.terrain(c, r) === ground) && LC.canPlace(G, type, c, r).ok) return LC.place(G, type, c, r); return null; };
    CK.clearWave = () => { const G = App.G; G.queue.length = 0; G.spawnQ.length = 0; G.enemies.length = 0; };
  });
  return p;
}
const close = (p) => p.context().close();

const TESTS = {
  // 1. every build light carries the ring and plus, placing included
  async mark() {
    const p = await open(save(1));
    await p.evaluate(() => { CK.start(2); CK.quiet(); });
    check((await p.evaluate(() => CK.painted('#fff1cc'))).stroke === 0, 'no build marks on the board at rest');
    await p.evaluate(() => { App.ui.padFlash = 1e12; App.ui.padAt = { x: -9, y: -9 }; }); await sleep(500);
    const want = await p.evaluate(() => { const G = App.G; let n = 0; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (!G.grid[r][c] && G.towerSet.some((t) => LC.cellAllows(G, t, c, r))) n++; return n; });
    const got = (await p.evaluate(() => CK.painted('#fff1cc'))).stroke;
    check(got === want && want > 0, 'every lit spot has the ring-and-plus mark', { marks: got, spots: want });
    await p.evaluate(() => { App.ui.padFlash = 0; App.ui.placing = 'harpoon'; }); await sleep(500);
    check((await p.evaluate(() => CK.painted('#fff1cc'))).stroke > 0, 'the same mark while a tower is being placed');
    await close(p);
  },
  // 2. the coming route and the drops on the towers it will slow
  async tide() {
    const p = await open(save(3));
    // every night's own schedule: shown exactly in the prep before, and during, the wave that ends with a turn
    const bad = await p.evaluate(() => {
      const bad = [];
      for (let n = 1; n <= 12; n++) {
        CK.start(n); CK.quiet();
        const G = App.G;
        for (let w = 1; w <= G.total; w++) {
          G.wave = w - 1; G.phase = 'prep'; G.tide = LC.tideFor(G, w); G.tideAnim = G.tide === 'high' ? 1 : 0;
          let turns = 0; for (let k = 2; k <= w; k++) if (LC.tideFor(G, k) !== LC.tideFor(G, k - 1)) turns++; G.tideTurns = turns;
          const next = w < G.total ? LC.tideFor(G, w + 1) : G.tide, expect = next !== G.tide && !(n === 1 && turns === 0) ? next : null;
          const prep = LCR.comingTide ? LCR.comingTide(G) : 'no rule';
          G.wave = w; G.phase = 'wave';
          const wave = LCR.comingTide ? LCR.comingTide(G) : 'no rule';
          if (prep !== expect || wave !== expect) bad.push('Night ' + n + ' wave ' + w + ' expected ' + expect + ' prep ' + prep + ' wave ' + wave);
        }
      }
      return bad;
    });
    check(!bad.length, 'the coming tide is shown before and through the wave that ends with a turn, and never otherwise', bad.slice(0, 4).join('; ') + (bad.length > 4 ? ' +' + (bad.length - 4) : ''));
    for (const speed of [1, 2]) {
      await p.evaluate((speed) => { CK.start(3); CK.quiet(); App.ui.speed = speed; const G = App.G; G.wave = 2; }, speed); await sleep(400);
      check((await p.evaluate(() => CK.painted('#55b4ff'))).stroke >= 3, 'Night 3 before wave 3: the coming route is painted at ' + speed + 'x');
      await p.evaluate(() => { document.getElementById('b-next').click(); }); await sleep(600);
      check((await p.evaluate(() => App.G.phase === 'wave' && App.G.wave)) === 3 && (await p.evaluate(() => CK.painted('#55b4ff'))).stroke >= 3, 'Night 3 during wave 3: still painted at ' + speed + 'x');
    }
    // the drops: exactly on the towers the sim will slow, measured by stepping it
    const r = await p.evaluate(async () => {
      const out = [];
      for (const n of [3, 5, 13]) {
        CK.start(n); CK.quiet(); const G = App.G; G.shells = 1e5;
        const built = [];
        for (const t of G.towerSet) { const x = CK.sand(t); if (x) built.push(x); }
        const dry = CK.spot('harpoon', 'G');
        // the rate the game itself uses, read off the cooldowns at high and low water
        const rate = (tw, tide) => { const keep = G.tide; G.tide = tide; tw.cd = 10; tw.buff = 0; const a = tw.cd; const ph = G.phase; LC.step(G, 0.05); const d = a - tw.cd; G.tide = keep; G.phase = ph; return d; };
        const slowed = built.filter((tw) => tw.type !== 'lamppost' && tw.type !== 'tidemill' && rate(tw, 'high') < rate(tw, 'low') - 1e-6).map((tw) => tw.type);
        const marked = built.filter((tw) => LCR.willSlow && LCR.willSlow(G, tw)).map((tw) => tw.type);
        out.push({ n, slowed: slowed.join(), marked: marked.join(), dry: !!(dry && LCR.willSlow && LCR.willSlow(G, dry)) });
      }
      return out;
    });
    r.forEach((q) => check(q.slowed === q.marked && q.slowed && !q.dry, 'Night ' + q.n + ': the water mark is on exactly the sand towers the tide slows', q));
    await p.evaluate(() => { CK.start(3); CK.quiet(); App.G.wave = 2; App.G.shells = 1e4; }); await sleep(300);
    check((await p.evaluate(() => CK.painted('#55b4ff'))).fill === 0, 'no water mark when nothing would be slowed');
    await p.evaluate(() => { CK.sand('harpoon'); }); await sleep(300);
    check((await p.evaluate(() => CK.painted('#55b4ff'))).fill === 1, 'one water mark for one tower on the sand');
    const sl = await p.evaluate(() => { LCUI.startRun('uncharted', 0, { seed: 12345 }); const b = document.getElementById('lo-go'); if (b) b.click(); const G = App.G; G.shells = 1e4; const t = CK.sand('harpoon'); if (!t || !LCR.willSlow) return null; const a = LCR.willSlow(G, t); G.un.cards.stilts = 1; const b2 = LCR.willSlow(G, t); G.un.cards.sealegs = 1; return [a, b2, LCR.willSlow(G, t)]; });
    check(sl && sl[0] && sl[1] && !sl[2], 'Uncharted: Sea legs takes the water mark away, Stilts alone does not', sl);
    // Night 1: nothing before the first flood; after it the wave waits for Start
    await p.evaluate(() => { CK.start(1); CK.quiet(); CK.spot('harpoon'); App.G.wave = 2; }); await sleep(600);
    check((await p.evaluate(() => CK.painted('#55b4ff'))).stroke === 0, 'Night 1: no preview before the first flood');
    await p.click('#b-next'); await sleep(400);
    check((await p.evaluate(() => CK.painted('#55b4ff'))).stroke === 0 && !(await p.evaluate(() => CK.said.some((t) => /tide|arrows/i.test(t)))), 'Night 1: no hint during wave 3', await p.evaluate(() => CK.said));
    await p.evaluate(() => CK.clearWave()); await sleep(5000);
    const after = await p.evaluate(() => ({ tide: App.G.tide, phase: App.G.phase, on: App.G.countdownOn, wave: App.G.wave }));
    check(after.tide === 'high' && after.phase === 'prep' && !after.on && after.wave === 3, 'Night 1: after the flood the next wave waits for Start', after);
    // Nights 1-3 grant no free move, so nothing says so
    for (const n of [2, 3]) {
      await p.evaluate((n) => { CK.start(n); CK.quiet(); CK.spot('harpoon'); App.G.wave = n === 2 ? 2 : 2; App.G.tide = LC.tideFor(App.G, 3); }, n);
      await p.click('#b-next'); await sleep(300); await p.evaluate(() => CK.clearWave()); await sleep(4500);
      const said = await p.evaluate(() => CK.said);
      check(!said.some((t) => /for free|move a tower|then Move/i.test(t)) && (await p.evaluate(() => App.G.haul)) === 0, 'Night ' + n + ': nothing offers a free move', said);
    }
    await close(p);
  },
  // 2f. the Old Fog says it first
  async oldfog() {
    const p = await open(save(11));
    const setup = () => p.evaluate(() => { CK.start(12); CK.quiet(); const G = App.G; G.wave = G.total - 1; G.tide = LC.tideFor(G, G.total); G.tideAnim = G.tide === 'high' ? 1 : 0; G.lives = 999; LCS.data.campaign.log.enemies = { wisp: 1, puff: 1, crawler: 1, snuffer: 1, drifter: 1, shellback: 1 }; });
    for (const speed of [1, 2]) {
      await setup(); await p.evaluate((s) => { App.ui.speed = s; }, speed);
      await p.click('#b-next');
      await p.waitForFunction(() => App.G.enemies.length || App.G.queue.length, null, { timeout: 20000 });
      await p.evaluate(() => { const G = App.G; G.queue = [{ t: 0, type: 'oldfog' }]; G.waveT = 0; });
      await p.waitForFunction(() => App.G.enemies.some((e) => e.type === 'oldfog'), null, { timeout: 20000 });
      const r = await p.evaluate(() => new Promise((done) => {
        const G = App.G, e = G.enemies.find((q) => q.type === 'oldfog'), tide = G.tide; CK.quiet(); e.hp = e.maxhp * 0.49; const t0 = G.t; let said = null, warned = false;
        const step = () => {
          if (!warned && e.turnAt !== undefined) { warned = true; CK.painted(tide === 'high' ? '#f2c566' : '#55b4ff').then((x) => { said = { arrows: x.stroke, early: G.tide !== tide, text: CK.said_() }; }); }
          if (G.tide !== tide && said) return done(Object.assign(said, { after: G.t - t0 }));
          if (G.t - t0 > 8) return done(said || { after: null, early: G.tide !== tide, text: CK.said_() });
          requestAnimationFrame(step);
        }; step();
      }));
      check(r.after >= 2.9 && r.after < 3.6 && !r.early, 'Old Fog at ' + speed + 'x: the tide turns 3 game seconds after half health', r);
      check(r.arrows >= 3 && r.text.some((t) => /Old Fog is (pulling|pushing)/.test(t)), 'Old Fog at ' + speed + 'x: the coming route and a message are up first', r);
    }
    const gone = await p.evaluate(() => {
      const out = [];
      for (const un of [false, true]) {
        if (un) { LCUI.startRun('uncharted', 0, { seed: 12345 }); const b = document.getElementById('lo-go'); if (b) b.click(); } else CK.start(12);
        const G = App.G; G.lives = 999; G.phase = 'wave'; G.wave = 3; G.queue = [{ t: 0, type: 'oldfog' }, { t: 1e9, type: 'wisp' }]; G.waveT = 0;
        const tide = G.tide; for (let i = 0; i < 4; i++) LC.step(G, 0.05); const e = G.enemies.find((q) => q.type === 'oldfog'); e.hp = e.maxhp * 0.49; LC.step(G, 0.05);
        const pending = e.turnAt !== undefined; e.dead = true; for (let i = 0; i < 100; i++) LC.step(G, 0.05);
        out.push({ un, pending, turned: G.tide !== tide });
      }
      return out;
    });
    gone.forEach((q) => check(q.pending && !q.turned, (q.un ? 'Uncharted' : 'Night 12') + ': no turn once the Old Fog is gone', q));
    // a reload and a rewind go back to the wave's start: nothing is left pending
    await setup(); await p.click('#b-next');
    const tide = await p.evaluate(() => { const G = App.G; G.queue = [{ t: 0, type: 'oldfog' }]; G.waveT = 0; return G.tide; });
    await p.waitForFunction(() => App.G.enemies.some((e) => e.type === 'oldfog'));
    await p.evaluate(() => { const e = App.G.enemies.find((q) => q.type === 'oldfog'); e.hp = e.maxhp * 0.49; }); await sleep(500);
    await p.reload(); await p.waitForFunction(() => window.App && window.App.G && !document.getElementById('boot'), null, { timeout: 30000 }); await sleep(3500);
    const back = await p.evaluate(() => ({ tide: App.G.tide, phase: App.G.phase, night: App.G.night }));
    check(back.night === 12 && back.phase === 'prep' && back.tide === tide, 'a reload after the warning starts the wave again with the tide unturned', back);
    const rw = await p.evaluate(() => { const G = App.G, tide = G.tide; LC.startWave(G); G.queue = [{ t: 0, type: 'oldfog' }]; G.waveT = 0; for (let i = 0; i < 4; i++) LC.step(G, 0.05); const e = G.enemies.find((q) => q.type === 'oldfog'); e.hp = e.maxhp * 0.49; LC.step(G, 0.05); G.phase = 'defeat'; LC.rewind(G); for (let i = 0; i < 100; i++) LC.step(G, 0.05); return { was: tide, now: G.tide, want: LC.tideFor(G, G.wave + 1) }; });
    check(rw.now === rw.want, 'a rewind after the warning leaves the tide as that wave has it', rw);
    await close(p);
  },
  // 3. a new fog is told in the prep before it, once
  async tips() {
    const PUFF = /Puffs are coming/;
    const n2 = (seen) => save(1, { seen: seen || {}, campaign: { won: { 1: 2 }, log: { enemies: { wisp: true }, towers: {} }, v: 1 } });
    let p;
    // Night 2's new-tower line already names Puffs and what works on them: no Puffs tip after it, however soon Start is pressed,
    // also when that line was still waiting behind the night's story and came up at the call
    for (const [speed, sailed] of [[1, false], [2, false], [1, true], [2, true]]) {
      p = await open(n2());
      const how = 'Night 2 at ' + speed + 'x, Start at once' + (sailed ? ' behind the story line' : '');
      await p.evaluate(([speed, sailed]) => { LCUI.startRun('night', 2, { sailed }); const b = document.getElementById('lo-go'); if (b) b.click(); App.ui.speed = speed; CK.spot('harpoon'); CK.said_().forEach((t) => CK.said.push(t)); document.getElementById('b-next').click(); CK.said_().forEach((t) => CK.said.push(t)); App.G.lives = 999; }, [speed, sailed]); // what is up is read at once: Start comes before the next look
      await p.waitForFunction(() => App.G.enemies.some((e) => e.type === 'puff'), null, { timeout: 40000 }); await sleep(7000);
      const r = await p.evaluate(() => ({ phase: App.G.phase, mine: CK.said.some((t) => /Your new Net/.test(t)), puffs: CK.said.filter((t) => /Puffs/.test(t) && !/Your new|Night 2/.test(t)), told: !!LCS.data.seen['tip-puff'] }));
      check(r.mine && r.told && !r.puffs.length, how + ': the Net line was said and no Puffs tip follows it', r);
      if (!sailed && speed === 1) { // nor on a later run
        await p.evaluate(() => { CK.start(2); LCUI.hideBubble(); CK.quiet(); }); await sleep(4500);
        check(!(await p.evaluate(() => CK.said.some((t) => /Puffs are coming/.test(t)))), 'Night 2 again after the Net line: no Puffs tip', await p.evaluate(() => CK.said));
      }
      await close(p);
    }
    // where the Net line was not said this time, the fog still gets its own tip
    p = await open(n2({ 't-net': true }));
    await p.evaluate(() => CK.start(2)); await sleep(1200);
    check(!(await p.evaluate(() => LCS.data.seen['tip-puff'])), 'the tip is not counted while another message is still up');
    check(!(await p.evaluate(() => CK.said.some((t) => /Puffs are coming/.test(t)))), 'the fog tip waits behind the night\'s own line (nothing stacked)');
    await p.evaluate(() => LCUI.hideBubble());
    await p.waitForFunction(() => CK.said.some((t) => /Puffs are coming/.test(t)), null, { timeout: 15000, polling: 30 });
    check(!(await p.evaluate(() => LCS.data.seen['tip-puff'])), 'the tip is not counted the moment it appears');
    await sleep(2500);
    const prep = await p.evaluate(() => ({ said: CK.said, seen: LCS.data.seen['tip-puff'], log: !!LCS.data.campaign.log.enemies.puff, phase: App.G.phase }));
    check(prep.phase === 'prep' && prep.said.some((t) => /^Puffs are coming next\./.test(t)) && prep.seen, 'a new fog is told in the prep before its wave', prep);
    check(!prep.log, 'the Keeper\'s Log does not list it before it is met', prep);
    await p.evaluate(() => { CK.start(2); LCUI.hideBubble(); CK.quiet(); }); await sleep(3500);
    check(!(await p.evaluate(() => CK.said.some((t) => /Puffs are coming/.test(t)))), 'a later run, before the fog was ever met, does not say it again', await p.evaluate(() => CK.said));
    await p.evaluate(() => { CK.quiet(); CK.spot('harpoon'); }); await p.click('#b-next'); await p.waitForFunction(() => App.G.enemies.some((e) => e.type === 'puff'), null, { timeout: 40000 }); await sleep(1500);
    const met = await p.evaluate(() => ({ said: CK.said, log: !!LCS.data.campaign.log.enemies.puff }));
    check(met.log && !met.said.some((t) => /These are Puffs|Puffs are coming/.test(t)), 'it is not said again when the fog appears, and the Log draws it then', met);
    await close(p);
    // Start pressed before the tip was up: said at the call
    p = await open(n2({ 't-net': true }));
    await p.evaluate(() => { CK.start(2); CK.spot('harpoon'); }); await p.click('#b-next'); await sleep(5000); // the night's own line has its 3 s first
    const call = await p.evaluate(() => ({ said: CK.said, seen: LCS.data.seen['tip-puff'] }));
    check(call.said.filter((t) => PUFF.test(t)).length === 1 && call.seen, 'called before the tip was shown: said at the call, once', call);
    await close(p);
    // two new kinds, one after the other; bosses keep their own announcement; a save that met them hears nothing
    for (const met of [false, true]) {
      p = await open(save(6, met ? { campaign: { won: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 }, log: { enemies: { wisp: true, puff: true, crawler: true, fogwhale: true }, towers: {} }, v: 1 } } : {}));
      await p.evaluate(() => { CK.start(3); LCUI.hideBubble(); CK.quiet(); App.G.waves[1] = [['puff', 2, 1], ['crawler', 2, 1], ['fogwhale', 1, 1]]; }); await sleep(10500);
      const said = await p.evaluate(() => CK.said);
      if (met) check(!said.some((t) => /are coming/.test(t)), 'a save that has met a fog is not told about it', said);
      else check(said.some((t) => PUFF.test(t)) && said.some((t) => /Crawlers are coming/.test(t)) && !said.some((t) => /Fog ?Whale/i.test(t)), 'two new kinds are both said, and no boss is doubled', said);
      await close(p);
    }
    // the Storm Bell: before its first use, and not after
    for (const rung of [false, true]) {
      p = await open(save(4, { seen: rung ? { rung: true } : {} }));
      await p.evaluate(() => CK.start(5)); await sleep(1000);
      await p.evaluate(() => LCUI.hideBubble()); await sleep(6000);
      const said = await p.evaluate(() => CK.said);
      check(said.some((t) => /Storm Bell is ready/.test(t)) === !rung, rung ? 'the bell tip is skipped once the bell has been rung' : 'the bell tip comes before the first use', said);
      if (!rung) { await p.evaluate(() => { CK.start(5); LCUI.showBubble('Your Storm Bell is ready. Tap it to stun the fog and relight dark towers.', 'bellhint'); App.G.st.bells = 1; }); await sleep(600); check(!(await p.evaluate(() => CK.said_().some((t) => /Storm Bell/.test(t)))), 'the bell tip leaves once the bell is rung'); }
      await close(p);
    }
    p = await open(save(4));
    await p.evaluate(() => { LCUI.startRun('uncharted', 0, { seed: 12345 }); const b = document.getElementById('lo-go'); if (b) b.click(); });
    await sleep(14000);
    const un = await p.evaluate(() => ({ said: CK.said, phase: App.G.phase, wave: App.G.wave }));
    check(un.phase === 'prep' && un.wave === 0 && un.said.some((t) => /are coming next/.test(t)), 'Uncharted: the first wave\'s new fog is told in the prep', un);
    check(un.said.some((t) => /Storm Bell is on the left/.test(t)), 'Uncharted: the Storm Bell is explained in the first prep, not mid-wave', un);
    await close(p);
  },
  // 4. Night 3's Mortar tip leaves Start alone
  async prompt() {
    for (const [W, H] of SIZES) {
      const p = await open(save(2), W, H, { hasTouch: true });
      await p.evaluate(() => CK.start(3)); await sleep(900);
      const r = await p.evaluate(() => { const b = document.getElementById('bubble').getBoundingClientRect(), s = document.getElementById('b-next').getBoundingClientRect(); const hits = [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.5, 0.15], [0.5, 0.85]].every(([x, y]) => { const h = document.elementFromPoint(s.x + s.width * x, s.y + s.height * y); return h && !!h.closest('#b-next'); }); return { tip: document.getElementById('bubble-t').textContent, up: b.width > 0, over: b.width > 0 && b.right > s.x && b.x < s.right && b.bottom > s.y && b.y < s.bottom, hits }; });
      check(r.up && /Mortar/.test(r.tip) && !r.over && r.hits, W + 'x' + H + ': the Mortar tip does not cover Start or take its tap', r);
      await close(p);
    }
  },
  // 5a, 5b. the two cards
  async cards() {
    const p = await open(save(4));
    const r = await p.evaluate(async () => {
      const c = LC.UN.CARDS.cold, t = LC.UN.CARDS.twin;
      const img = new Image(); img.src = LCArt.src(t.art); await img.decode().catch(() => {});
      const cv = document.createElement('canvas'); cv.width = cv.height = 40; const x = cv.getContext('2d'); x.drawImage(img, 0, 0, 40, 40);
      const d = x.getImageData(0, 0, 40, 40).data; let bright = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] + d[i + 1] + d[i + 2] > 380) bright++;
      return { fam: c.fam, desc: c.desc, art: t.art, same: t.art === LC.UN.CARDS.biglens.art, bright: bright / 1600 };
    });
    check(r.fam === 'nets' && /Counts as a Nets find/.test(r.desc), 'Cold water keeps the Nets family and says so', r);
    check(r.bright > 0.12 && !r.same, 'Twin beam has its own icon that shows on the dark card', r);
    await close(p);
  },
  // 5c. the wave number, on the HUD and on the cards, also for waves called early and then rewound
  async wave() {
    const p = await open(save(4));
    for (const mode of ['night', 'uncharted']) {
      await p.evaluate((mode) => { if (mode === 'night') CK.start(5); else { LCUI.startRun('uncharted', 0, { seed: 12345 }); const b = document.getElementById('lo-go'); if (b) b.click(); } CK.quiet(); CK.spot('harpoon'); App.G.lives = 20; }, mode);
      // the first wave that can be called early (the tide must hold), then lose on it
      await p.evaluate(() => {
        const G = App.G;
        for (let i = 0; i < 8; i++) {
          G.offer = null; LC.startWave(G); G.queue.length = 0; G.spawnQ.length = 0;
          if (LC.canCallEarly(G)) { LC.startWave(G); break; }
          CK.clearWave(); LC.step(G, 0.05);
        }
        G.lives = 0; G.phase = 'defeat'; LCUI.onEvent({ k: 'defeat' });
      });
      await sleep(1600);
      const r = await p.evaluate(() => ({ hud: document.getElementById('v-wave').textContent.split('/')[0], wave: App.G.wave, card: (document.querySelector('.rw') || {}).textContent || '' }));
      const w = r.wave, back = w - 1;
      check(w >= 2 && r.hud === String(w) && r.card.includes('Wave ' + w + ' got the better of you') && r.card.includes('Rewind to wave ' + back), mode + ': HUD, defeat card and rewind agree after an early call', r);
      await p.click('#o-rw'); await sleep(900);
      const b = await p.evaluate(() => ({ hud: document.getElementById('v-wave').textContent.split('/')[0], dot: (document.querySelector('#pvd i.n') || { getAttribute: () => null }).getAttribute('data-w'), said: CK.said.filter((t) => /turned back/.test(t)) }));
      check(b.hud === String(back) && b.dot === String(back) && (b.said[0] || '').includes('Wave ' + back + ' waits'), mode + ': after the rewind the HUD, the dots and the message all say the same wave', b);
    }
    await close(p);
  },
  // 5d. "Wave N cleared!" covers nothing, and goes
  async cleared() {
    for (const [W, H] of SIZES) {
      const p = await open(save(4), W, H);
      for (const n of [1, 2, 3, 4, 0]) {
        await p.evaluate((n) => { if (n) CK.start(n); else { LCUI.startRun('uncharted', 0, { seed: 12345 }); const b = document.getElementById('lo-go'); if (b) b.click(); } CK.quiet(); CK.spot('harpoon'); App.G.wave = 1; App.G.shells = 999; }, n);
        await p.click('#b-next'); await sleep(200);
        await p.evaluate(() => { CK.clearWave(); }); await sleep(250);
        // with a toast or tip up as well, and every light on the board
        await p.evaluate(() => { LCUI.toast('The tide comes in after the next wave. Blue arrows show the fog\'s new way.', 'tide', 3000); App.ui.padFlash = 1e12; App.ui.padAt = { x: -9, y: -9 }; }); await sleep(200);
        const r = await p.evaluate(() => {
          const el = document.getElementById('cleared');
          if (!el || !el.classList.contains('on')) return { text: null };
          const a = el.getBoundingClientRect(), hit = (q) => q.width > 0 && q.right > a.x + 1 && q.x < a.right - 1 && q.bottom > a.y + 1 && q.y < a.bottom - 1;
          const over = [...document.querySelectorAll('button, .pill, #bubble.show, #stats, #bonus, #pvd, #pvg, #pvc, #held > *')].filter((e) => getComputedStyle(e).visibility !== 'hidden' && hit(e.getBoundingClientRect())).map((e) => e.id || e.className);
          const st = document.getElementById('stage').getBoundingClientRect(), T = LCR.L.T, G = App.G, marks = [];
          for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (G.grid[r][c] || G.towerSet.some((t) => LC.cellAllows(G, t, c, r))) { const x = st.left + (c + 0.5) * T, y = st.top + (r + 0.5) * T - (LCR.L.cy || 0), m = Math.max(5.5, T * 0.15); if (hit({ x: x - m, right: x + m, y: y - m, bottom: y + m, width: 2 * m })) marks.push(c + ',' + r); }
          return { text: el.textContent, over, marks, inside: a.x >= 0 && a.right <= innerWidth && a.bottom <= innerHeight, px: parseFloat(getComputedStyle(el).fontSize) };
        });
        check(r.text && /cleared! \+\d+ shells/.test(r.text) && !r.over.length && !r.marks.length && r.inside && r.px >= 11, W + 'x' + H + ' ' + (n ? 'Night ' + n : 'Uncharted') + ': "cleared" is shown and covers no text, control or build mark', r);
        await p.evaluate(() => { App.ui.padFlash = 0; });
        if (n === 1) {
          await sleep(3200);
          check(await p.evaluate(() => { const el = document.getElementById('cleared'); return !!el && getComputedStyle(el).visibility === 'hidden'; }), W + 'x' + H + ': "cleared" goes away by itself');
        }
      }
      await close(p);
    }
  },
  // the fog tip doesn't wait for the new tower to be built: the tower's tip gives way once it has been readable
  async fogwait() {
    for (const [n, fog, tower] of [[2, 'Puffs', 'Net'], [3, 'Crawlers', 'Mortar']]) {
      const p = await open(save(n - 1, { campaign: { won: n === 2 ? { 1: 2 } : { 1: 2, 2: 2 }, log: { enemies: n === 2 ? { wisp: true } : { wisp: true, puff: true }, towers: {} }, v: 1 } }), 667, 375);
      await p.evaluate((n) => { CK.start(n); CK.spot('harpoon'); CK.t0 = performance.now(); CK.at = null; CK.stack = false; setInterval(() => { const t = CK.said_(); if (t.some((x) => /are coming/.test(x))) { if (CK.at === null) CK.at = performance.now() - CK.t0; if (t.some((x) => /Your new/.test(x))) CK.stack = true; } }, 30); }, n);
      await sleep(13000);
      const r = await p.evaluate((fog) => ({ at: CK.at, stack: CK.stack, phase: App.G.phase, told: CK.said.filter((t) => t.startsWith(fog + ' are coming next.')).length, mine: CK.said.some((t) => /Your new/.test(t)) }), fog);
      if (n === 2) check(r.phase === 'prep' && r.mine && r.told === 0 && r.at === null, 'Night 2, Net not built: the Net line has told of Puffs, so no Puffs tip in that prep', r);
      else check(r.phase === 'prep' && r.mine && r.told === 1 && r.at > 5500 && r.at < 10000 && !r.stack, 'Night ' + n + ', ' + tower + ' not built: the ' + fog + ' tip still comes in that prep, after the tower tip has had ~6 s', r);
      await close(p);
    }
  },
  // a rewound wave gets its lights again
  async relight() {
    const p = await open(save(1));
    const level = async (ms) => { let top = 0; for (let t = 0; t < ms; t += 100) { await sleep(100); top = Math.max(top, await p.evaluate(() => LCR.lightLevel())); } return top; };
    await p.evaluate(() => { CK.start(2); CK.quiet(); CK.spot('harpoon'); CK.quiet(); App.G.wave = 1; });
    const first = await level(2500); await sleep(3000); // past the breath, as a player is by the time of losing
    await p.click('#b-next'); await sleep(300);
    const early = await p.evaluate(() => { const G = App.G; G.queue.length = 0; G.spawnQ.length = 0; if (!LC.canCallEarly(G)) return false; LC.startWave(G); G.lives = 0; G.phase = 'defeat'; LCUI.onEvent({ k: 'defeat' }); return true; });
    await sleep(1600); await p.click('#o-rw');
    const again = await level(2500);
    const at = await p.evaluate(() => ({ wave: App.G.wave, phase: App.G.phase, shells: App.G.shells }));
    check(early && first > 0.5 && at.wave === 1 && at.phase === 'prep' && again > 0.5, 'the lights come up again after a rewind to a wave that already had them', { early, first, again, at });
    await close(p);
  },
  // the big wave number and a warning never lie on each other, however late the title's animation runs
  async title() {
    for (const [W, H] of [[844, 390], [667, 375]]) {
      const p = await open(save(4), W, H);
      await p.evaluate(() => { LCUI.startRun('uncharted', 0, { seed: 12345 }); const b = document.getElementById('lo-go'); if (b) b.click(); CK.quiet(); });
      await sleep(500);
      const look = () => p.evaluate(() => { const big = document.getElementById('big'), pill = document.querySelector('.pill'), r = document.createRange(); r.selectNodeContents(big); const a = r.getBoundingClientRect(), b = pill && pill.getBoundingClientRect(), o = +getComputedStyle(big).opacity; return { pill: !!pill, opacity: o, over: !!b && o > 0.05 && a.bottom > b.y + 2 && a.y < b.bottom - 2 && a.right > b.x && a.x < b.right }; });
      await p.evaluate(() => { CK.quiet(); LCUI.big('Wave 5'); LCUI.toast('A Snuffer put out a tower! Use a Burst or ring the bell to relight it', 'warn', 3200); });
      await sleep(600); const early = await look();
      // the animation running behind its timer: held where the title is fully up
      await p.evaluate(() => document.getElementById('big').getAnimations().forEach((q) => { q.pause(); q.currentTime = 800; }));
      await sleep(1600); const late = await look();
      check(early.pill && early.opacity > 0.5 && !early.over && late.pill && !late.over, W + 'x' + H + ': the wave title never lies on the Snuffer warning', { early, late });
      await close(p);
    }
  },
  // the tide warning comes up with its arrows, not before them, and sits on one line
  async tideline() {
    for (const [W, H] of [[667, 375], [844, 390]]) {
      for (const [wave, word] of [[1, 'Blue'], [2, 'Gold']]) { // Night 2: the second warning falls while the water is still moving
        const p = await open(save(1, { seen: { tideSwept: true }, campaign: { won: { 1: 2 }, log: { enemies: { wisp: true, puff: true, crawler: true }, towers: {} }, v: 1 } }), W, H);
        await p.evaluate((w) => { CK.start(2); CK.quiet(); CK.spot('harpoon'); CK.quiet(); App.G.wave = w; App.G.tide = LC.tideFor(App.G, w + 1); App.G.tideAnim = 0; }, wave);
        await p.click('#b-next'); await sleep(400);
        const r = await p.evaluate((colour) => new Promise((done) => {
          const ctx = document.getElementById('scene').getContext('2d'), s = ctx.stroke; let n = 0, line = null, arrows = null, rows = 0, text = '';
          ctx.stroke = function () { const c = String(ctx.strokeStyle).toLowerCase(); if (c === colour) n++; return s.apply(ctx, arguments); };
          CK.quiet(); CK.clearWave(); const t0 = performance.now();
          const step = () => {
            const t = performance.now() - t0, el = [...document.querySelectorAll('.pill')].find((e) => /arrows show/.test(e.textContent));
            if (el && line === null) { line = t; text = el.textContent; const q = document.createRange(); q.selectNodeContents(el); rows = new Set([...q.getClientRects()].map((x) => Math.round(x.top / 6))).size; }
            if (n && arrows === null) arrows = t;
            n = 0;
            if ((line !== null && arrows !== null) || t > 12000) { ctx.stroke = s; return done({ line, arrows, rows, text, phase: App.G.phase }); }
            requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }), word === 'Gold' ? '#f2c566' : '#55b4ff');
        check(r.phase === 'prep' && r.line !== null && r.arrows !== null && Math.abs(r.line - r.arrows) < 150, W + 'x' + H + ' ' + word + ': the tide warning and its arrows come up together', r);
        check(r.text.indexOf(word + ' arrows') >= 0 && r.rows === 1, W + 'x' + H + ' ' + word + ': the tide warning is one line', r);
        if (word === 'Gold') { // the first flood of a tower on the sand has its own tip: it follows, it isn't lost
          await sleep(6000);
          check(await p.evaluate(() => CK.said.some((t) => /Towers on wet sand fire slower/.test(t))), W + 'x' + H + ': the wet sand tip still follows the tide warning', await p.evaluate(() => CK.said));
        }
        await close(p);
      }
    }
  },
  // the wet sand tip goes when the water does, and the low tide line is then said (Night 2: high for wave 4 only)
  async wet() {
    const p = await open(save(1)), WET = /^Towers on wet sand/;
    await p.evaluate(() => { CK.start(2); CK.sand('harpoon'); });
    for (let w = 1; w <= 4; w++) {
      if (w === 4) { await p.waitForFunction(() => CK.said_().some((t) => /^Towers on wet sand/.test(t)), null, { timeout: 20000 }).catch(() => {}); check((await p.evaluate(() => CK.said_())).some((t) => WET.test(t)), 'the wet sand tip comes with the high tide'); }
      await p.evaluate(() => { LC.startWave(App.G); CK.clearWave(); }); await p.waitForFunction(() => App.G.phase === 'prep', null, { timeout: 10000 });
      if (w === 3) await sleep(500);
    }
    await sleep(300);
    const r = await p.evaluate(() => ({ tide: App.G.tide, now: CK.said_() }));
    check(r.tide === 'low' && !r.now.some((t) => WET.test(t)), 'the wet sand tip is gone once the water is out', r);
    await p.waitForFunction(() => CK.said.some((t) => /^Low tide/.test(t)), null, { timeout: 8000 }).catch(() => {});
    check(await p.evaluate(() => CK.said.some((t) => /^Low tide/.test(t))), 'and the low tide line is said', await p.evaluate(() => CK.said));
    await close(p);
  },
  // a double tap on a build spot leaves the ring open
  async double() {
    const p = await open(save(1), 844, 390, { hasTouch: true });
    await p.evaluate(() => { CK.start(2); CK.quiet(); }); await sleep(1200);
    const at = await p.evaluate(() => { const G = App.G, st = document.getElementById('stage').getBoundingClientRect(), T = LCR.L.T; for (let r = 3; r < LC.ROWS - 1; r++) for (let c = 4; c < LC.COLS - 3; c++) { const x = st.left + (c + 0.5) * T, y = st.top + (r + 0.5) * T - (LCR.L.cy || 0), h = document.elementFromPoint(x, y); if (h && h.id === 'cv' && LC.canPlace(G, 'harpoon', c, r).ok) return { x, y }; } return null; });
    const ring = () => p.evaluate(() => !!App.ui.ring);
    for (const gap of [60, 150, 300]) {
      await p.evaluate(() => LCUI.closeRing()); await sleep(400);
      await p.touchscreen.tap(at.x, at.y); await sleep(gap); await p.touchscreen.tap(at.x, at.y); await sleep(100);
      check(await ring(), 'a double tap ' + gap + ' ms apart leaves the build ring open');
      await sleep(500); await p.touchscreen.tap(at.x, at.y); await sleep(100);
      check(!(await ring()), 'a later tap on the same spot still closes it (after ' + gap + ' ms)');
      await sleep(500);
    }
    await close(p);
  },
  // an unarmed tap is a Burst only on fog; a near miss is told; an armed one fires where it lands
  async burst() {
    const p = await open(save(3), 844, 390, { hasTouch: true });
    await p.evaluate(() => { CK.start(2); CK.quiet(); CK.spot('harpoon'); CK.quiet(); App.G.towers[0].cd = 1e9; LC.startWave(App.G); });
    await p.waitForFunction(() => App.G.enemies.some((e) => e.x > 2 && e.x < 14 && e.y > 1.5 && e.y < 6.5), null, { timeout: 30000 });
    // the fog stands still, so a finger meets it where it was read
    await p.evaluate(() => { const G = App.G; G.speedMul = 0; G.queue.length = 0; G.towers[0].cd = 1e9; G.enemies.splice(0, G.enemies.length, G.enemies.filter((e) => e.x > 2 && e.x < 14 && e.y > 1.5 && e.y < 6.5)[0]); CK.quiet(); });
    // a point on the board where a tap can't build: on the lone fog, or a road (near: any ground) so far from it
    const point = (lo, hi, road) => p.evaluate(([lo, hi, road]) => {
      const G = App.G, e = G.enemies[0], st = document.getElementById('cv').getBoundingClientRect(), T = LCR.L.T;
      for (let ty = 1.3; ty < LC.ROWS - 1.2; ty += 0.1) for (let tx = 2.1; tx < LC.COLS - 2; tx += 0.1) {
        const d = Math.hypot(e.x - tx, e.y - ty), c = Math.floor(tx), r = Math.floor(ty), x = st.left + tx * T, y = st.top + ty * T - (LCR.L.cy || 0), h = document.elementFromPoint(x, y);
        if (d < lo || d > hi || !h || h.id !== 'cv' || G.grid[r][c] || G.towerSet.some((t) => LC.cellAllows(G, t, c, r))) continue;
        if (road && !LC.ROUTE[G.tide].cells[r * LC.COLS + c]) continue;
        return { x, y };
      }
      return null;
    }, [lo, hi, road]);
    const state = () => p.evaluate(() => ({ charges: App.G.ab.charges, casts: App.G.st.casts, said: CK.said_(), armed: !!App.ui.burstArmed }));
    const fill = () => p.evaluate(() => { const G = App.G; G.ab.charges = G.ab.max; G.spot = null; G.enemies[0].hp = G.enemies[0].maxhp = 1e9; CK.quiet(); });
    const tap = async (at) => { await sleep(500); await p.touchscreen.tap(at.x, at.y); await sleep(200); };
    const far = await point(3.5, 99, true), near = await point(1.25, 2, false), on = await point(0, 0.35, false);
    check(!!far && !!near && !!on, 'burst: found the three places to tap', { far, near, on });
    await fill(); const full = (await state()).charges;
    await tap(far); let s = await state();
    check(s.casts === 0 && s.charges === full, 'an unarmed tap on empty road mid-wave keeps the charge', s);
    check(!s.said.some((t) => /Tap right on the fog/.test(t)) && s.said.some((t) => /fog\u2019s .*road|fog's .*road/.test(t)), 'and is answered as a tap that built nothing', s.said);
    await fill(); await tap(near); s = await state();
    check(s.casts === 0 && s.charges === full && s.said.includes('Tap right on the fog to fire your Burst.'), 'a near miss keeps the charge and says where to tap', s);
    await p.screenshot({ path: OUT + '/burst-near-844x390.png' });
    await fill(); await tap(on); s = await state();
    check(s.casts === 1 && s.charges === full - 1, 'a tap on the fog fires', s);
    await fill(); await sleep(500); const b = await p.evaluate(() => { const q = document.getElementById('beamwrap').getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
    await tap(b); check((await state()).armed, 'the Burst button arms');
    await tap(far); s = await state();
    check(s.casts === 2 && s.charges === full - 1 && !s.armed, 'an armed Burst fires wherever it is tapped', s);
    // recharging: still told, on the fog only
    await fill(); await p.evaluate(() => { App.G.ab.charges = 0; App.G.ab.rech = 99; }); await tap(on); s = await state();
    check(s.casts === 2 && s.said.includes('Your Burst is still recharging'), 'a tap on fog with no charge says it is recharging', s);
    await close(p);
    // at 2x the reach is wider, and a tap more than a tile off casts on the fog itself
    const w = await open(save(3), 844, 390, { hasTouch: true });
    await w.evaluate(() => { CK.start(2); CK.quiet(); LC.startWave(App.G); });
    const wb = await w.evaluate(() => { const q = document.getElementById('b-fast').getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
    await sleep(500); await w.touchscreen.tap(wb.x, wb.y);
    await w.waitForFunction(() => App.G.enemies.some((e) => e.x > 3 && e.x < 13 && e.y > 2 && e.y < 6), null, { timeout: 30000 });
    await w.evaluate(() => { const G = App.G, cast = LC.castSpot; G.speedMul = 0; G.queue.length = 0; G.enemies.splice(0, G.enemies.length, G.enemies.filter((e) => e.x > 3 && e.x < 13 && e.y > 2 && e.y < 6)[0]); G.enemies[0].hp = G.enemies[0].maxhp = 1e9; window.__casts = []; LC.castSpot = function (g, x, y) { const ok = cast.apply(this, arguments); if (ok) __casts.push([x, y]); return ok; }; });
    const aim = (lo, hi) => w.evaluate(([lo, hi]) => { const G = App.G, e = G.enemies[0], st = document.getElementById('cv').getBoundingClientRect(), T = LCR.L.T; for (let ty = 1.3; ty < LC.ROWS - 1.2; ty += 0.05) for (let tx = 2.1; tx < LC.COLS - 2; tx += 0.05) { const d = Math.hypot(e.x - tx, e.y - ty), c = Math.floor(tx), r = Math.floor(ty), x = st.left + tx * T, y = st.top + ty * T - (LCR.L.cy || 0), h = document.elementFromPoint(x, y); if (d >= lo && d <= hi && h && h.id === 'cv' && !G.grid[r][c] && !G.towerSet.some((t) => LC.cellAllows(G, t, c, r))) return { x, y, d }; } return null; }, [lo, hi]);
    const shot = async (lo, hi) => { const at = await aim(lo, hi); await w.evaluate(() => { const G = App.G; G.ab.charges = G.ab.max; G.spot = null; __casts = []; CK.quiet(); }); await sleep(500); await w.touchscreen.tap(at.x, at.y); await sleep(200); return w.evaluate((at) => { const e = App.G.enemies[0]; return { speed: App.ui.speed, d: at.d, casts: __casts, fog: [e.x, e.y], said: CK.said_() }; }, at); };
    let t = await shot(1.15, 1.35);
    check(t.speed === 2 && t.casts.length === 1 && Math.hypot(t.casts[0][0] - t.fog[0], t.casts[0][1] - t.fog[1]) < 0.01, '2x: a tap 1.25 tiles off fires, and on the fog itself', t);
    t = await shot(0.4, 0.9);
    check(t.casts.length === 1 && Math.hypot(t.casts[0][0] - t.fog[0], t.casts[0][1] - t.fog[1]) > 0.3, '2x: within a tile it still lands where tapped', t);
    t = await shot(2.3, 2.5);
    check(!t.casts.length && t.said.includes('Tap right on the fog to fire your Burst.'), '2x: the near-miss band reaches 0.4 farther too', t);
    t = await shot(2.75, 3.2);
    check(!t.casts.length && !t.said.includes('Tap right on the fog to fire your Burst.'), '2x: beyond it, a plain failed build tap', t);
    const hand = await aim(1.15, 1.35); await close(w);
    check(!!hand, '2x: found the places to tap');
    // the mouse pointer says the same as the tap
    const q = await open(save(3), 1280, 720);
    await q.evaluate(() => { CK.start(2); CK.quiet(); LC.startWave(App.G); });
    await q.waitForFunction(() => App.G.enemies.some((e) => e.x > 3 && e.x < 13 && e.y > 2 && e.y < 6), null, { timeout: 30000 });
    await q.evaluate(() => { const G = App.G; G.speedMul = 0; G.queue.length = 0; G.enemies.splice(0, G.enemies.length, G.enemies.filter((e) => e.x > 3 && e.x < 13 && e.y > 2 && e.y < 6)[0]); });
    const shape = async (dx) => {
      const at = await q.evaluate((dx) => { const e = App.G.enemies[0], st = document.getElementById('cv').getBoundingClientRect(), T = LCR.L.T; const c = Math.floor(e.x + dx), r = Math.floor(e.y); return { x: st.left + (e.x + dx) * T, y: st.top + e.y * T - (LCR.L.cy || 0), builds: App.G.towerSet.some((t) => LC.cellAllows(App.G, t, c, r)) }; }, dx);
      await q.mouse.move(at.x, at.y); await sleep(120);
      return { shape: await q.evaluate(() => document.getElementById('cv').style.cursor), builds: at.builds };
    };
    const got = { on: await shape(0), beside: await shape(0.9), off: await shape(1.6) };
    check(got.on.shape === 'pointer' && (got.beside.builds || got.beside.shape === 'pointer') && (got.off.builds || got.off.shape === 'default'), 'the pointer shows a hand just where a click would fire', got);
    await q.evaluate(() => { App.ui.speed = 2; });
    const at2 = await q.evaluate(() => { const G = App.G, e = G.enemies[0], st = document.getElementById('cv').getBoundingClientRect(), T = LCR.L.T; e.dead = false; for (let k = 0; k < 360; k += 5) { const tx = e.x + 1.25 * Math.cos(k / 57.3), ty = e.y + 1.25 * Math.sin(k / 57.3), c = Math.floor(tx), r = Math.floor(ty); if (c >= 0 && r >= 0 && c < LC.COLS && r < LC.ROWS && !G.grid[r][c] && !G.towerSet.some((t) => LC.cellAllows(G, t, c, r))) return { x: st.left + tx * T, y: st.top + ty * T - (LCR.L.cy || 0) }; } return null; });
    check(!!at2, 'found a spot 1.25 tiles from the fog where nothing can be built');
    if (at2) { await q.mouse.move(at2.x, at2.y); await sleep(120); const got2 = await q.evaluate(() => document.getElementById('cv').style.cursor); check(got2 === 'pointer', 'and reaches as far as a click does at 2x', got2); }
    await close(q);
  },
  // Night 2: the Net tip outlasts a quick Start, and is not said to someone who has a Net or can't pay for one
  async nethint() {
    const NET = /Your new Net/;
    const night2 = async (queued) => { // queued: sailed in past the plate, so the tip waits behind the story line
      const p = await open(save(1, { campaign: { won: { 1: 2 }, log: { enemies: { wisp: true }, towers: {} }, v: 1 } }), 844, 390, { hasTouch: true });
      // how long the tip was really on screen, in all
      await p.evaluate((q) => { LCUI.startRun('night', 2, { sailed: q }); CK.spot('harpoon'); CK.up = 0; let last = performance.now(); setInterval(() => { const now = performance.now(); if (CK.said_().some((t) => /Your new Net/.test(t))) CK.up += now - last; last = now; }, 30); }, !!queued);
      return p;
    };
    const startBtn = async (p) => { const b = await p.evaluate(() => { const q = document.getElementById('b-next').getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; }); await p.touchscreen.tap(b.x, b.y); };
    const shown = async (p) => (await p.evaluate(() => CK.said_())).some((t) => NET.test(t));
    for (const queued of [false, true]) { // Start just after the tip came up, and while it still waits behind the story line
      const p = await night2(queued), how = queued ? 'Start before the tip came up' : 'Start 0.5 s into the tip';
      if (!queued) { await p.waitForFunction(() => CK.said_().some((t) => /Your new Net/.test(t)), null, { timeout: 15000 }); await sleep(500); } else await sleep(600);
      check((await shown(p)) === !queued, how + ': set up', await p.evaluate(() => CK.said_()));
      await startBtn(p); await sleep(2000);
      check(await p.evaluate(() => App.G.phase === 'wave') && await shown(p), how + ': it is still there 2 s after Start');
      if (!queued) await p.screenshot({ path: OUT + '/net-tip-844x390.png' });
      await sleep(4500);
      const r = await p.evaluate(() => ({ up: Math.round(CK.up), now: CK.said_(), phase: App.G.phase }));
      check(r.up >= 3900 && r.up < 6000 && !r.now.some((t) => NET.test(t)), how + ': it has its 4 s, then goes by itself', r);
      await close(p);
    }
    let p = await night2(true); // built while the tip still waits
    await p.evaluate(() => CK.spot('net')); await sleep(6000);
    check(!(await p.evaluate(() => CK.said.some((t) => /Your new Net/.test(t)))), 'a Net already built: its tip is never raised', await p.evaluate(() => CK.said));
    check(await p.evaluate(() => !LCS.data.seen['tip-puff'] || CK.said.some((t) => /^Puffs are coming/.test(t))), 'and Puffs only count as told if a line about them was really said', await p.evaluate(() => CK.said));
    await close(p);
    p = await night2(); // built while it is up
    await p.waitForFunction(() => CK.said_().some((t) => /Your new Net/.test(t)), null, { timeout: 15000 });
    await p.evaluate(() => { App.G.shells += 500; CK.spot('net'); }); await sleep(300);
    check(!(await shown(p)), 'a Net built while the tip is up: the tip goes');
    await close(p);
    p = await night2(true); // nothing left to pay for one with
    await p.evaluate(() => { App.G.shells = 0; }); await sleep(6500);
    check(!(await p.evaluate(() => CK.said.some((t) => /Your new Net/.test(t)))), 'no shells for a Net: the waiting tip is not raised', await p.evaluate(() => CK.said));
    await close(p);
  },
  // the frame rate pill is never empty, and never left over the map
  async fps() {
    for (const [W, H] of [[844, 390], [1280, 720]]) {
      const p = await open(save(3), W, H);
      await p.evaluate(() => localStorage.setItem('lc-fps', '1'));
      await p.addInitScript(() => { // watched from the first moment, each frame
        window.__pill = { empty: 0, overMap: 0, live: 0 };
        const look = () => {
          const el = document.body && [...document.body.children].find((e) => e.style.position === 'fixed' && e.style.zIndex === '30' && e.style.bottom.indexOf('6px') >= 0);
          if (el && getComputedStyle(el).display !== 'none') { if (!el.textContent) __pill.empty++; else if (window.App && App.ui.covered) __pill.overMap++; else __pill.live++; }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(() => requestAnimationFrame(look));
      });
      await p.reload(); await p.waitForFunction(() => window.App && window.App.G && !document.getElementById('boot'), null, { timeout: 30000 });
      await sleep(1500);
      let r = await p.evaluate(() => Object.assign({ map: App.ui.covered }, __pill));
      check(r.map && !r.empty && !r.overMap, W + 'x' + H + ': on the map card at the start there is no frame rate pill', r);
      await p.screenshot({ path: OUT + '/fps-map-' + W + 'x' + H + '.png' });
      await p.evaluate(() => { __pill.empty = __pill.overMap = __pill.live = 0; LCUI.startRun('night', 2); }); await sleep(1500);
      r = await p.evaluate(() => Object.assign({}, __pill));
      check(!r.empty && r.live > 10, W + 'x' + H + ': on the board it shows, with a reading in it', r);
      await p.evaluate(() => { LCUI.showNights(); }); await sleep(100);
      await p.evaluate(() => { __pill.empty = __pill.overMap = 0; }); await sleep(800);
      r = await p.evaluate(() => Object.assign({ map: App.ui.covered }, __pill));
      check(r.map && !r.empty && !r.overMap, W + 'x' + H + ': back on the map it is gone, not left over with an old reading', r);
      await close(p);
    }
  },
  // Night 5: moved out of the flood and forgotten there, the tower is pointed out once the water drops
  async moveback() {
    const BACK = 'The water dropped. Tap the marked tower, then Move, to bring it back free.';
    const p = await open(save(4, { seen: { haultip: true, tidehint: true, tideSwept: true, 't-lamppost': true }, campaign: { won: { 1: 2, 2: 2, 3: 2, 4: 2 }, log: { enemies: { wisp: true, puff: true, crawler: true, drifter: true, snuffer: true, shellback: true }, towers: {} }, v: 1 } }), 844, 390, { hasTouch: true });
    const up = () => p.evaluate((t) => CK.said_().includes(t), BACK);
    const tapOn = async (sel) => { const b = await p.evaluate((sel) => { const q = document.querySelector(sel).getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; }, sel); await p.touchscreen.tap(b.x, b.y); await sleep(450); };
    const tapCell = async ([c, r]) => { const at = await p.evaluate(([c, r]) => { const q = document.getElementById('cv').getBoundingClientRect(), T = LCR.L.T; return { x: q.left + (c + 0.5) * T, y: q.top - (LCR.L.cy || 0) + (r + 0.5) * T }; }, [c, r]); await p.touchscreen.tap(at.x, at.y); await sleep(450); };
    const wave = async () => { await p.evaluate(() => { CK.quiet(); LC.startWave(App.G); CK.clearWave(); }); await p.waitForFunction(() => App.G.phase === 'prep', null, { timeout: 10000 }); await sleep(2500); };
    const cards = async () => { // the washed-ashore cards, picked with a finger (never the one that holds the tide)
      const i = await p.waitForFunction(() => { const G = App.G; if (!G.offer) return -1; if (!document.querySelector('#overlay button[data-i]')) return false; return 1 + G.offer.cards.findIndex((c) => c.id !== 'slack'); }, null, { timeout: 12000, polling: 100 }).then((h) => h.jsonValue());
      if (i > 0) { await sleep(500); await tapOn('#overlay button[data-i="' + (i - 1) + '"]'); }
    };
    // two towers, and a worse cell that stays dry: A is the best seat on the sand road for a Harpoon, B a poor one
    const setup = (worse) => p.evaluate((worse) => {
      CK.start(5); CK.quiet(); const G = App.G; G.shells = 999;
      const reach = (c, r) => { const R = LC.ROUTE.low, a = {}, q = LC.TOWER_DEFS.harpoon.levels[0].range; let n = 0; for (let s = 0; s < R.len; s += 0.25) { LC.pointAt(R, s, a); if (Math.hypot(a.x - c - 0.5, a.y - r - 0.5) <= q) n++; } return n; };
      const all = []; for (let r = 2; r < LC.ROWS - 1; r++) for (let c = 3; c < LC.COLS - 3; c++) if (LC.terrain(c, r) !== 'S' && LC.cellAllows(G, 'harpoon', c, r)) all.push([c, r, reach(c, r)]);
      all.sort((a, b) => b[2] - a[2]);
      const good = all[0], poor = all[all.length - 1], from = worse ? good : poor, to = worse ? poor : good;
      G.tide = 'low'; LC.place(G, 'harpoon', from[0], from[1]);
      const other = all.find((q) => !G.grid[q[1]][q[0]] && Math.abs(q[0] - from[0]) + Math.abs(q[1] - from[1]) > 2 && (q[0] !== to[0] || q[1] !== to[1])); LC.place(G, 'harpoon', other[0], other[1]);
      CK.quiet();
      return { from: from.slice(0, 2), to: to.slice(0, 2), other: other.slice(0, 2), reach: [from[2], to[2]] };
    }, worse);
    const move = async (a, b) => { await tapCell(a); await tapOn('#b-haul'); await tapCell(b); await p.evaluate(() => { App.ui.selected = null; }); };
    // to the prep for wave 4, where the water is in
    const flood = async () => { await p.evaluate(() => { App.G.wave = 2; }); await wave(); await cards(); await p.evaluate(() => CK.quiet()); return p.evaluate(() => App.G.tide); };
    const drop = async () => { await wave(); await wave(); await p.evaluate(() => { CK.said = []; }); return p.evaluate(() => ({ tide: App.G.tide, wave: App.G.wave })); };
    // the rings drawn round towers in one frame
    const rings = () => p.evaluate(() => new Promise((done) => {
      const ctx = document.getElementById('scene').getContext('2d'), arc = ctx.arc, T = LCR.L.T, got = [];
      ctx.arc = function (x, y, rad) { if (rad > T * 0.545 && rad < T * 0.635) App.G.towers.forEach((t) => { if (Math.abs(x - t.x * T) < 1 && Math.abs(y - (t.y - 0.05) * T) < 1) got.push([t.c, t.r]); }); return arc.apply(ctx, arguments); };
      requestAnimationFrame(() => requestAnimationFrame(() => { ctx.arc = arc; done(got); }));
    }));

    let at = await setup(true);
    check(await flood() === 'high' && at.reach[0] > at.reach[1], 'set up: high water, a good cell and a poor one', at);
    const good = at.from, poor = at.to;
    await move(good, poor);
    check(await p.evaluate((c) => !!App.G.grid[c[1]][c[0]] && App.G.haul === 0, poor), 'the free move is made with real taps at high water');
    const w5 = await drop(); check(w5.tide === 'low' && w5.wave === 5, 'the water drops after wave 5', w5);
    await p.waitForFunction(() => App.G.offer === null || !!document.querySelector('#overlay button[data-i]'), null, { timeout: 12000 });
    check(!(await up()), 'the reminder does not come before the washed-ashore cards');
    await cards(); await p.waitForFunction((t) => CK.said_().includes(t), BACK, { timeout: 12000 }).catch(() => {});
    check(await up(), 'the reminder appears once the cards are picked', await p.evaluate(() => CK.said_()));
    const under = await p.evaluate(() => { const b = document.getElementById('bubble').getBoundingClientRect(); return [...document.querySelectorAll('#held i')].filter((e) => { const r = e.getBoundingClientRect(); return getComputedStyle(e).visibility !== 'hidden' && r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom; }).length; });
    check(under === 0 && await p.evaluate(() => document.querySelectorAll('#held i').length > 0), 'the tip lies on no kept card\u2019s chip', under);
    const ring = await rings();
    check(ring.length > 0 && ring.every((q) => q[0] === poor[0] && q[1] === poor[1]), 'a ring on the moved tower alone', { ring, poor });
    await p.screenshot({ path: OUT + '/move-back-844x390.png' });
    // kept over a reload
    await sleep(300); await p.reload(); await p.waitForFunction(() => window.App && window.App.G && !document.getElementById('boot'), null, { timeout: 30000 });
    await p.evaluate(() => { window.CK = { said: [], said_: () => [...document.querySelectorAll('.pill, #bubble.show #bubble-t')].map((e) => e.textContent), quiet: () => { LCUI.messagesReset(); LCUI.hideBubble(); CK.said = []; }, start: (n) => LCUI.startRun('night', n), clearWave: () => { const G = App.G; G.queue.length = 0; G.spawnQ.length = 0; G.enemies.length = 0; } }; setInterval(() => CK.said_().forEach((t) => { if (CK.said.indexOf(t) < 0) CK.said.push(t); }), 50); }); // and what is said is noted again, for the "no reminder" checks
    await p.waitForFunction((t) => CK.said_().includes(t), BACK, { timeout: 15000 }).catch(() => {});
    check(await up(), 'after a reload the kept night still knows, and says it again', await p.evaluate(() => CK.said_()));
    // tapped: the panel, Move (the tip goes while the move is being made), the old cell
    await tapCell(poor); await tapOn('#b-haul');
    check(!(await up()), 'gone while the move is being made');
    await tapCell(good); await sleep(1500);
    check(await p.evaluate((c) => !!App.G.grid[c[1]][c[0]], good) && !(await up()), 'moved back: the reminder is gone for good');
    // Second Tide, once it has been said, and said again at the next drop
    await p.evaluate(() => CK.quiet());
    const again = async (what) => {
      await p.waitForFunction((t) => CK.said_().includes(t), BACK, { timeout: 12000 }).catch(() => {});
      check(await up(), what, await p.evaluate(() => ({ said: CK.said_(), m: App.G.floodMove, tide: App.G.tide, haul: App.G.haul, offer: !!App.G.offer })));
    };
    at = await setup(true); await flood(); await move(at.from, at.to); await drop(); await cards(); await again('a fresh try at the night says it again');
    await p.evaluate(() => { const G = App.G; LC.startWave(G); CK.clearWave(); G.lives = 0; G.phase = 'defeat'; LCUI.onEvent({ k: 'defeat' }); });
    await sleep(200); check(!(await up()), 'the wave started: gone');
    await p.waitForSelector('#o-rw'); await sleep(600); await tapOn('#o-rw'); await sleep(1500);
    if (await p.evaluate(() => App.G.tide === 'high')) { await wave(); await cards(); }
    await again('after Second Tide, the next drop says it again');
    // tapping it away is the end of it for this turn
    await tapOn('#bubble'); await sleep(1500); check(!(await up()), 'tapped away, it stays away');
    // Start is never held back
    at = await setup(true); await flood(); await move(at.from, at.to); await drop(); await cards(); await again('up before Start');
    await tapOn('#b-next'); check(await p.evaluate(() => App.G.phase === 'wave') && !(await up()), 'Start works through it, and it goes');
    // a Move given up brings the tip back; one tapped away stays away
    at = await setup(true); await flood(); await move(at.from, at.to); await drop(); await cards(); await again('up before a Move given up');
    const homeRing = (c) => p.evaluate((c) => new Promise((done) => {
      const ctx = document.getElementById('scene').getContext('2d'), arc = ctx.arc, T = LCR.L.T; let n = 0;
      ctx.arc = function (x, y, rad) { if (rad > T * 0.545 && rad < T * 0.635 && Math.abs(x - (c[0] + 0.5) * T) < 1 && Math.abs(y - (c[1] + 0.45) * T) < 1) n++; return arc.apply(ctx, arguments); };
      requestAnimationFrame(() => requestAnimationFrame(() => { ctx.arc = arc; done(n); }));
    }), c);
    const giveUp = async () => { await tapCell(at.to); await tapOn('#b-haul'); const n = await homeRing(at.from); await tapCell(at.to); await tapOn('#b-x'); return n; };
    check(await homeRing(at.from) === 0, 'no ring on the old cell before Move');
    await tapCell(at.to); await tapOn('#b-haul');
    check(await homeRing(at.from) > 0, 'moving the marked tower: the gold ring is on the cell it came from');
    await p.screenshot({ path: OUT + '/move-home-844x390.png' });
    await tapCell(at.to); await tapOn('#b-x'); await sleep(1000);
    check(await up() && await homeRing(at.from) === 0, 'the Move given up: the tip is back, and the ring on the old cell is gone', await p.evaluate(() => CK.said_()));
    await tapCell(at.to); await tapOn('#b-haul'); await p.keyboard.press('Escape'); await sleep(1000);
    check(await up(), 'given up with Esc: back too');
    await tapOn('#bubble'); await giveUp(); await sleep(1500);
    check(!(await up()), 'tapped away, then a Move given up: it stays away');
    await tapCell(at.to); await tapOn('#b-haul');
    const taken = await p.evaluate((c) => { const G = App.G; G.grid[c[1]][c[0]] = { fake: 1 }; return true; }, at.from); await sleep(200);
    check(taken && await homeRing(at.from) === 0, 'no ring while the old cell cannot take the tower');
    await p.evaluate((c) => { App.G.grid[c[1]][c[0]] = null; }, at.from); await tapCell(at.to); await tapOn('#b-x');
    // a Lamp Post or Tide Mill hits no road: never pointed out
    at = await setup(true);
    const lamp = await p.evaluate(() => {
      const G = App.G, R = LC.ROUTE.low, a = {}, q = LC.TOWER_DEFS.lamppost.levels[0].range;
      const reach = (c, r) => { let n = 0; for (let s = 0; s < R.len; s += 0.25) { LC.pointAt(R, s, a); if (Math.hypot(a.x - c - 0.5, a.y - r - 0.5) <= q) n++; } return n; };
      const all = []; for (let r = 2; r < LC.ROWS - 1; r++) for (let c = 3; c < LC.COLS - 3; c++) if (LC.terrain(c, r) !== 'S' && !G.grid[r][c] && LC.cellAllows(G, 'lamppost', c, r)) all.push([c, r, reach(c, r)]);
      all.sort((x, y) => y[2] - x[2]);
      const from = all[0], to = all[all.length - 1]; LC.place(G, 'lamppost', from[0], from[1]); CK.quiet();
      return { from: from.slice(0, 2), to: to.slice(0, 2), reach: [from[2], to[2]] };
    });
    await flood(); await move(lamp.from, lamp.to); await drop(); await cards(); await sleep(6000);
    check(lamp.reach[0] > lamp.reach[1] && await p.evaluate(() => !!App.G.floodMove && App.G.floodMove.type === 'lamppost') && !(await p.evaluate((t) => CK.said.includes(t), BACK)), 'a Lamp Post moved to a cell with less road: no reminder', lamp);
    // sold
    at = await setup(true); await flood(); await move(at.from, at.to); await drop(); await cards(); await again('up before a sale');
    await tapCell(at.to); await tapOn('#b-sell'); await sleep(800); check(!(await up()), 'the tower sold: gone');
    // nothing to say: no move made, and a move that got it a better seat
    at = await setup(true); await flood(); await drop(); await cards(); await sleep(6000);
    check(!(await p.evaluate((t) => CK.said.includes(t), BACK)), 'no move made: no reminder');
    at = await setup(false); await flood(); await move(at.from, at.to); await drop(); await cards(); await sleep(6000);
    check(!(await p.evaluate((t) => CK.said.includes(t), BACK)) && await p.evaluate(() => !!App.G.floodMove && App.G.haul === 1), 'the old cell reaches less road: no reminder');
    // a night kept before this build has no record of a move, and still loads
    await sleep(300);
    await p.addInitScript(() => { const k = JSON.parse(localStorage.getItem('lantern-coast-night-v1') || 'null'); if (k) { delete k.g.floodMove; localStorage.setItem('lantern-coast-night-v1', JSON.stringify(k)); } });
    await p.reload(); await p.waitForFunction(() => window.App && window.App.G && !document.getElementById('boot'), null, { timeout: 30000 });
    const old = await p.evaluate(() => ({ night: App.G.night, wave: App.G.wave, towers: App.G.towers.length, move: App.G.floodMove || null }));
    check(old.night === 5 && old.wave === 5 && old.towers === 2 && !old.move, 'a kept night without the record loads as it was', old);
    await close(p);
  },
  // 6. small things
  async small() {
    for (const [W, H] of [[800, 450], [667, 375]]) {
      const p = await open(save(8), W, H);
      await p.evaluate(() => CK.start(8));
      const r = await p.evaluate(() => { for (let n = 7; n <= 12; n++) { LCUI.showLoadout(LC.TOWER_ORDER, null, null, () => {}, n); const got = [...document.querySelectorAll('.lo .brb .cnt')]; if (got.length) return got.map((e) => ({ night: n, px: parseFloat(getComputedStyle(e).fontSize), over: e.scrollWidth > e.clientWidth + 1 })); } return []; });
      check(r.length && r.every((q) => q.px >= 11 && !q.over), W + 'x' + H + ': "Good against" is at least 11 px', r);
      await close(p);
    }
    if (SABOTAGE) return;
    for (const [tool, dir, id] of [['cg-pack', 'dist-cg', 'LC-cg0.7'], ['poki-pack', 'dist-poki', 'LC-pk0.2']]) {
      execFileSync(process.execPath, [path.join(ROOT, 'tools', tool + '.mjs')], { stdio: 'pipe' });
      const html = fs.readFileSync(path.join(ROOT, dir, 'pack', 'index.html'), 'utf8');
      const links = (html.match(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>/g) || []).filter((l) => !/href="data:/.test(l));
      check(!links.length, tool + ': no link to a file that is not in the pack', links);
      check(html.includes('"version":"' + id + '-'), tool + ': the build says it is ' + id);
    }
  }
};

for (const name of SECTIONS) {
  if (!want.includes(name)) continue;
  try { await TESTS[name](); } catch (e) { check(false, name + ': could not run', String(e.message).split('\n')[0]); }
}
check(!errors.length, 'no page errors', errors.slice(0, 3));
await browser.close();
console.log('clarity check: ' + (fails ? fails + ' FAIL(S)' : 'clean') + ' (' + checks + ' checks)');
process.exit(fails ? 1 : 0);
