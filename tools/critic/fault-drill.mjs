// Tests the REVIEW, not the game: plants one known fault at a time in a scratch copy and asks whether any review tool sees it.
//   node tools/critic/fault-drill.mjs                 every fault (about 11 min on 4 cores)
//   node tools/critic/fault-drill.mjs --quick         6 faults, a different 6 each day (--day N to pick)
//   node tools/critic/fault-drill.mjs --only a,b      chosen faults     --list        names and kinds
//   --jobs N (default 3)    --keep (leave the scratch copies)    --check (only: do all the patches still apply?)
// A fault is CAUGHT only if a tool prints a new finding (one the clean copy does not print) that is ABOUT the fault (its
// `about` pattern). "text changed" means only the claims register noticed a reworded line: any rewording does that, so it
// does not count. A fault with a `gap` reason is a known hole: it is run and printed every time but does not fail the exit.
// A tool that crashes or times out has not caught anything either. Every patch is checked against the
// source before anything runs: if the source moved, the drill stops with exit 2. The repo is never written to.
// Exit 0 all caught, 1 something missed, 2 the drill itself could not run.
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const has = (n) => argv.includes('--' + n);

// ---------- the faults ----------
// f(id, kind, file, find, replace, tools, about). find must occur exactly once. css faults are added at the end of the
// style sheet and name a selector that must still exist. tools: 'perk', 'first', 'shown:sec', 'free:session',
// 'state:a+b', 'state:buttons@screen', 'layout:screen'. claims, gift and text run against every fault.
const F = [];
const f = (id, kind, file, find, replace, tools, about) => F.push({ id, kind, file, find, replace, tools, about });
const css = (id, kind, needs, rule, tools, about) => F.push({ id, kind, file: 'src/style.css', needs, add: rule, tools, about });

f('promise-number', 'a text promises the wrong number', 'src/sim.js', '(meta.netloft ? 30 : 0)', '(meta.netloft ? 20 : 0)', ['perk'], /30 extra|shells/i);
f('perk-nothing', 'a perk that does nothing', 'src/sim.js', '(meta.seawall ? 5 : 0)', '(meta.seawall ? 0 : 0)', ['perk'], /Sea Wall|lives/i);
f('price-shown', 'price shown differs from price charged (battle)', 'src/ui.js', "b.querySelector('.rp b').textContent = cost || 'Free';", "b.querySelector('.rp b').textContent = cost ? cost - 5 : 'Free';", ['shown:ring'], /price/i);
f('price-charged', 'price charged differs from price shown (Village)', 'src/village.js', 'd.pearls -= u.cost; d.upgrades[id] = 1;', 'd.pearls -= u.cost + 20; d.upgrades[id] = 1;', ['state:reload'], /Rebuild for|pearls were taken/i);
f('light-missing', 'a build light is missing', 'src/render.js', 'if (!ok) continue;\n      var kind = spotKind', 'if (!ok || r === 4) continue;\n      var kind = spotKind', ['shown:lights'], /light/i);
f('circle-large', 'a range circle too large', 'src/render.js', 'function rangeCircle(x, y, r, col) {', 'function rangeCircle(x, y, r, col) {\n    r = r * 1.2;', ['shown:range'], /circle/i);
f('tip-wrong-moment', 'the upgrade tip raised before it can be paid: it is taken down again and never comes back', 'src/ui.js', 'if (G.shells < need) { UI.showBubble(', 'if (G.shells < 0) { UI.showBubble(', ['first'], /upgrade/i);
f('tip-stale-number', 'a number in a tip is wrong', 'src/ui.js', "return more > 0 ? 'Nice! Your ' + G.shells + ' shells left", "return more > 0 ? 'Nice! Your ' + (G.shells + 50) + ' shells left", ['state:tips', 'first'], /shells left|out of date|wrong/i);
f('price-stale', 'the tower panel keeps the price from before a card or find', 'src/ui.js', "var key = [t.id, t.level, t.branch, line, next, sell, uc].join('|');", "var key = [t.id, t.level, t.branch, line].join('|');", ['price'], /Upgrade|Sell|Free/);
css('tip-cut', 'a tip cut off after two lines', '#bubble p', '#bubble p { display: -webkit-box !important; -webkit-line-clamp: 2 !important; -webkit-box-orient: vertical !important; overflow: hidden !important; }', ['tips'], /cut short/);
f('button-dead', 'a button that does nothing', 'src/ui.js', "$('b-x').addEventListener('click', function () { App.ui.selected = null; LCA.play('tap'); UI.spend(); });", "$('b-x').addEventListener('click', function () { LCA.play('tap'); });", ['state:buttons@tower panel'], /b-x|Close|does nothing/i);
f('double-through', 'the second tap of a double tap goes through to what is now under the finger', 'src/ui.js', 'eat = !!spent &&', 'eat = false && !!spent &&', ['state:double'], /double tap/i);
f('tip-numbers-stale', 'a tip keeps the shell count from before a sale', 'src/ui.js', '    followNumbers(G);\n', '', ['state:tips'], /shell counts/i);
f('double-buy', 'a double tap buys twice', 'src/ui.js', "if (t && t.level === 1 && LC.TOWER_DEFS[t.type].alt) { UI.showBranch(t); return; }", '', ['state:double'], /double tap/i);
f('win-pearls', 'a win pays the wrong pearls', 'src/ui.js', 'd.pearls += r.pearls; d.runs', 'd.pearls += r.pearls - 3; d.runs', ['state:rewards'], /pearls/i);
f('not-saved', 'progress not saved', 'src/ui.js', "    LCS.save();\n  }\n\n  // Storm Tide, night by night.", "  }\n\n  // Storm Tide, night by night.", ['state:reload'], /not saved|reload/i);
f('lost-on-reload', 'progress lost after a reload', 'src/store.js', 'for (var k in o) data[k] = o[k]; had', "for (var k in o) if (k !== 'upgrades') data[k] = o[k]; had", ['state:reload+oldsave'], /reload|kept/i);
f('reload-refills', 'a reload gives the used tower move back', 'src/keep.js', 'G.countdownOn = false; G.countdown = 0; G.beam.want', 'G.countdownOn = false; G.haul = 1; G.countdown = 0; G.beam.want', ['state:kept'], /moving a tower.*moves|"moves"/i);
f('tab-overwrites', 'a second tab\'s save wipes out what was won in the first', 'src/store.js', 'if (raw === null || raw === disk) return false;', 'return false;', ['state:saves'], /other tab|two tabs|another tab/i);
f('no-save-silent', 'the browser cannot save and the player is not told', 'src/store.js', '} catch (e) { unsaved = true; }', '} catch (e) { unsaved = false; }', ['state:saves'], /saving (blocked|full)/i);
f('focus-behind', 'the keyboard reaches the battle behind a card', 'src/layers.js', 'cover($(id), open); });', 'cover($(id), false); });', ['state:keyboard'], /covered/i);
f('old-save', 'an old save from an earlier version', 'src/store.js', 'if (!had && ((data.normalWins || 0) > 0', 'if (had && ((data.normalWins || 0) > 0', ['state:oldsave'], /old|kept/i);
f('setting-forgotten', 'a setting that does not stick', 'src/ui.js', 'LCA.setMusic(!LCS.data.musicOff);', 'LCA.setMusic(true);', ['state:settings'], /Music/i);
f('mute-forgotten', 'a sound plays when muted', 'src/ui.js', 'LCA.setMuted(!!LCS.data.muted);', 'LCA.setMuted(false);', ['state:sound+settings'], /Sound off|Sound/i);
f('sound-quiet-phone', 'the warning for a life lost cannot be heard on a phone speaker', 'src/audio.js', "tone(659, 0.2, 'triangle', 0.23, 0.09); tone(523, 0.34, 'triangle', 0.23, 0.23); ", '', ['sound'], /leak.*phone/i);
f('memory-kept', 'every opening of the Keeper\'s Log is kept for good', 'src/screens.js', 'fit(); logFit = fit;', "fit(); root.addEventListener('resize', fit);", ['soak'], /keep growing/);
f('sound-never', 'a sound that never plays', 'src/audio.js', "case 'upgrade': tone(", "case 'upgrade_': tone(", ['state:sound'], /upgrad/i);
f('time-under-card', 'time runs while a card is open', 'src/main.js', 'if (!ui.paused && !ui.overlayOpen) {', 'if (!ui.paused) {', ['state:pause'], /keeps running/i);
f('pause-no-pause', 'pausing does not pause', 'src/main.js', 'if (!ui.paused && !ui.overlayOpen) {', 'if (!ui.overlayOpen) {', ['state:tab'], /pause|keeps running/i);
f('tab-runs-on', 'a tab switched away and back', 'src/main.js', "if (document.hidden) { App.ui.paused = true; ", "if (document.hidden) { ", ['state:tab'], /tab/i);
f('rotate-runs-on', 'rotating the phone mid-battle', 'src/hold.js', 'upright = root.innerHeight > root.innerWidth; hidden', 'upright = false; hidden', ['state:rotate'], /upright|turned/i);
f('motion-ignored', 'reduced motion ignored', 'src/ui.js', 'function set() { App.ui.reduceMotion = mq.matches; }', 'function set() { App.ui.reduceMotion = false; }', ['state:motion'], /shake/i);
f('escape-dead', 'keyboard stops working', 'src/ui.js', "if ($('overlay').querySelector('.modal.mn')) { LCA.play('tap'); resume(); } return; }", "if ($('overlay').querySelector('.modal.mn-none')) { LCA.play('tap'); resume(); } return; }", ['state:keyboard'], /Escape/i);
css('focus-lost', 'keyboard focus cannot be seen', '.modal.mn', 'button:focus, button:focus-visible { outline: none !important; box-shadow: none !important; }', ['state:keyboard'], /outline|focus/i);
f('offline', 'offline start fails', 'src/main.js', "navigator.serviceWorker.register('sw.js')", "navigator.serviceWorker.register('sw-gone.js')", ['state:offline'], /offline/i);
css('off-screen', 'a panel off the screen at 640x360', '.modal.prefs', '@media (max-height: 380px) { .modal.prefs { transform: translateY(-130px) !important; } }', ['layout:settings'], /off the screen|off screen|runs off/i);
css('cut-off', 'text cut off with the longest name', '.ntag', '.modal.res .ntag { max-width: 90px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-left: auto; margin-right: auto; }', ['layout:victory'], /cut off|shortened/i);
css('low-contrast', 'low contrast text', '.modal.mn .sub', '.modal.mn .sub { color: #26365e !important; }', ['layout:pause menu'], /hard to read/i);
css('small-tap', 'a tap target under 40 px', '.rbtn', '#b-fast { width: 26px !important; height: 26px !important; min-width: 0 !important; min-height: 0 !important; }\n#b-fast::before, #b-fast::after { display: none !important; }', ['layout:battle'], /small tap/i);
css('popup-overlap', 'two popups on top of each other', 'body:has(#tops .pill.warn) #bubble', 'body:has(#tops .pill.warn) #bubble { visibility: visible !important; }\n#tops .pill.warn { position: fixed !important; top: 24px !important; left: 260px !important; }', ['layout:battle with a tip and a message'], /lies on|printed over/i);
f('panel-on-tip', 'a tip left under the tower panel', 'src/style.css', 'body.tpo #bubble{visibility:hidden}', 'body.tpo #bubble{visibility:visible}', ['layout:tower panel over a tip'], /tower panel over a tip.*(lies on|printed over|on top)/i);
css('banner-on-tip', 'a tap\'s answer lying under the tip', '#bubble', '@media (max-width:700px){#tops .pill~#bubble{margin-top:calc(6px - var(--oy))!important}}', ['layout:star line over a tip'], /star line over a tip.*(lies on|printed over)/i);
css('cards-under-banner', 'a long banner running into the held cards', '#held', 'body:has(#tops .pill) #held{visibility:visible!important}', ['layout:banners over the top row'], /held cards/i);
f('rewind-keeps-leaks', 'the defeat card counts the rewound attempt', 'src/sim.js', 'G.leakBy = JSON.parse(JSON.stringify(s.leakBy || {}));', '', [], /leaks|cost you the most/i);
f('stale-hud', 'a number that stays stale after a change', 'src/ui.js', "setText($('v-shells'), sh, 'shells');", "if (cache.shells === undefined) setText($('v-shells'), sh, 'shells');", ['shown:hud'], /shell/i);
f('night-unwinnable', 'a night that cannot be won', 'src/sim.js', 'return (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1)', 'return (G.night === 9 ? 80 : 1) * (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1)', ['state:balance'], /Night 9\]/);
f('night-trivial', 'a night that wins itself', 'src/sim.js', 'return (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1)', 'return (G.night === 4 ? 0.02 : 1) * (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1)', ['state:balance'], /Night 4\]/);
f('night-harder', 'a night much harder than it should be', 'src/sim.js', 'return (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1)', 'return (G.night === 6 ? 1.6 : 1) * (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1)', ['balance'], /Night 6\]/);
f('night-bit-harder', 'a night quietly made a little harder', 'src/sim.js', 'return (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1)', 'return (G.night === 17 ? 1.1 : 1) * (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1)', ['balance'], /Night 17\]/);
f('night-easier', 'a night quietly made easier', 'src/sim.js', 'return (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1)', 'return (G.night === 10 ? 0.9 : 1) * (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1)', ['balance'], /Night 10\]/);
f('forecast-no-bank', 'the last-wave forecast leaves out the fog bank', 'src/ui.js', "waveList(G, nx).forEach(function (g) { // one chip", "(nx === G.total ? G.waves[nx] : waveList(G, nx)).forEach(function (g) { // one chip", ['shown:hud'], /wave preview/i);
f('gift-with-perk', 'a gift that makes things worse once a perk is owned', 'src/sim.js', "case 'bellmetal': G.ab.bellCd = Math.min(G.ab.bellCd, Math.max(10, G.ab.bellCd - 15));", "case 'bellmetal': G.ab.bellCd = 35;", [], /Bell metal/i);
f('tip-cant-afford', 'a tip shown to someone who cannot afford it', 'src/ui.js', 'if (need === null || G.shells < need || G.st.upgrades) return;', 'if (need === null || G.st.upgrades) return;', ['first', 'free:spender-clean'], /upgrade/i);
f('light-one-missing', 'one build light missing', 'src/render.js', 'return !G.grid[q.r][q.c] && !(tip', 'return q !== s.list[3] && !G.grid[q.r][q.c] && !(tip', ['shown:lights'], /no light/i);
f('light-off-centre', 'one build light off-centre', 'src/render.js', 'q.x = q.c * T + T / 2;', 'q.x = q.c * T + T * (i === 3 ? 0.8 : 0.5);', ['shown:lights'], /off-centre/i);
f('capstone-worse', 'a final upgrade that is strictly worse', 'src/sim.js', 'alt: { dmg: 26, rate: 2.6,', 'alt: { dmg: 26, rate: 1.6,', ['state:capstone'], /Rapid Reel/);
f('dead-end', 'a dead end', 'src/screens.js', "UI.on('#lg-back', function () {", "UI.on('#lg-back-gone', function () {", ['state:buttons@log'], /lg-back|does nothing|dead end/i);
f('gift-worthless', 'a gift plainly worth less than the other offer', 'src/sim.js', "case 'driftwood': G.freeTower = 'any'; break;", "case 'driftwood': G.freeTower = 'harpoon'; break;", [], /driftwood|free/i);
f('tide-wording', 'a line that says the opposite of what the water does', 'src/ui.js', "(G.tide === 'high' ? 'The rising tide carried these in.' : 'The falling tide left these on the sand.')", "(G.tide === 'low' ? 'The rising tide carried these in.' : 'The falling tide left these on the sand.')", ['free:wanderer-n6'], /tide wording|tide is/i);
f('ask-outlives', 'a message still points at the build lights after the shells are spent', 'src/ui.js', "UI.toast(say(), 'warn', 1600, say);", "UI.toast(say(), 'warn', 1600);", ['state:tips'], /tap on the road/i);
f('ask-in-queue', 'a warning asks for a bell that has been rung since', 'src/ui.js', "2600, douseLive(G, e.t)); }", "2600); }", ['state:tips'], /Snuffer warning/i);
f('words-flash', 'a message that changes its words keeps the old clock, so the new words flash by', 'src/ui.js', "if (other && pillEl.ends", "if (false && pillEl.ends", ['state:tips'], /too short to read/i);
f('burst-unnoticed', 'the Snuffer warning still asks for a Burst after one relit the tower', 'src/ui.js', "if (!G.spot) before = did();", "before = did();", ['state:tips'], /after a Burst/);
f('tip-outlives-rewind', 'a tip from the lost wave is still up after a rewind', 'src/ui.js', "UI.hideBubble(); App.ui.ask = null; // and so does", "App.ui.ask = null; // and so does", ['state:tips'], /after a rewind/i);

if (has('list')) { for (const x of F) console.log(x.id.padEnd(18) + x.kind); console.log(F.length + ' faults'); process.exit(0); }

// ---------- checked before anything runs ----------
const moved = [];
for (const x of F) {
  const src = fs.readFileSync(path.join(root, x.file), 'utf8');
  if (x.add) { if (!src.includes(x.needs)) moved.push(x.id + ': ' + x.file + ' no longer has "' + x.needs + '"'); }
  else { const n = src.split(x.find).length - 1; if (n !== 1) moved.push(x.id + ': ' + x.file + ' has the snippet ' + n + ' times, not once: ' + JSON.stringify(x.find.slice(0, 70))); }
}
if (moved.length) { console.log('THE SOURCE MOVED, fix these faults in fault-drill.mjs first:\n  ' + moved.join('\n  ')); process.exit(2); }
if (has('check')) { console.log('all ' + F.length + ' faults still apply'); process.exit(0); }

let run = F;
if (opt('only')) { const want = opt('only').split(','); run = F.filter((x) => want.includes(x.id)); if (run.length !== want.length) { console.log('unknown fault in --only; see --list'); process.exit(2); } }
else if (has('quick')) { const day = Number(opt('day', Math.floor(Date.now() / 864e5))); run = Array.from({ length: 6 }, (_, i) => F[(day * 6 + i) % F.length]); }

// ---------- scratch copies ----------
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-drill-'));
function copy(dir) {
  fs.mkdirSync(dir + '/tools', { recursive: true });
  for (const d of ['src', 'tools/critic', 'tools/playtest']) fs.cpSync(path.join(root, d), path.join(dir, d), { recursive: true });
  for (const p of ['index.html', 'tools/build.mjs', 'tools/sw.template.js', 'tools/itch-pack.mjs']) fs.copyFileSync(path.join(root, p), path.join(dir, p));
  for (const d of ['assets', 'pwa']) fs.symlinkSync(path.join(root, d), path.join(dir, d));
}
const sh = (cmd, args, cwd, env, limit = 420000) => new Promise((res) => {
  const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env } }); let out = '';
  p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
  const t = setTimeout(() => { out += '\nDRILL TIMEOUT'; p.kill('SIGKILL'); }, limit);
  p.on('close', (code) => { clearTimeout(t); res({ code, out }); });
});
function serve(dir) {
  const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' };
  const s = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; fs.readFile(path.join(dir, path.normalize(p)), (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'application/octet-stream' }); r.end(b); }); });
  return new Promise((res) => s.listen(0, '127.0.0.1', () => res(s)));
}
function command(tool, url, out) {
  const [name, arg = ''] = tool.split(':'), at = (t) => 'tools/critic/' + t;
  if (name === 'claims') return [at('claims-check.mjs')];
  if (name === 'sound') return [at('sound-check.mjs')];
  if (name === 'soak') return [at('soak-check.mjs'), url + 'lantern-coast.html'];
  if (name === 'gift') return [at('gift-check.mjs')];
  if (name === 'balance') return [at('balance-check.mjs')];
  if (name === 'text') return [at('text-check.mjs')];
  if (name === 'perk') return [at('perk-check.mjs'), url + 'lantern-coast.html'];
  if (name === 'price') return [at('price-check.mjs'), url + 'lantern-coast.html'];
  if (name === 'tips') return [at('tip-check.mjs'), url + 'lantern-coast.html', '--sizes', '640x360d,640x360+47'];
  if (name === 'first') return [at('first-time.mjs'), url + 'lantern-coast.html', out, '--sizes', '640x360'];
  if (name === 'shown') return [at('shown-check.mjs'), url + 'lantern-coast.html', out, '--only', arg];
  if (name === 'free') return [at('free-play.mjs'), url + 'lantern-coast.html', out, '--only', arg];
  if (name === 'layout') return [at('layout-check.mjs'), url + 'lantern-coast.html', '--sizes', '640x360', '--screens', arg];
  if (name === 'state') { const [sec, screen] = arg.split('@'); return [at('state-check.mjs'), url + 'lantern-coast.html', '--only', sec.replace(/\+/g, ','), ...(screen ? ['--screens', screen] : [])]; }
  throw new Error('unknown tool ' + tool);
}
const FINDING = /^(FAIL|MISLEADING|MISMATCH|NOTE|UNVERIFIED|STALE|BROKEN|TEST ERROR|Night \d+:|[\w-]+\.js:\d+ )/;
async function runTool(dir, port, tool) {
  const out = fs.mkdtempSync(path.join(work, 'shots-'));
  const r = await sh(process.execPath, command(tool, 'http://127.0.0.1:' + port + '/', out), dir);
  const lines = r.out.split('\n').filter((l) => FINDING.test(l)).map((l) => l.replace(/\s*\{[^}]*\.png\}/g, '').replace(/ \(\d+ s\)/g, '').replace(/(\.js):\d+/g, '$1'));
  const broke = /DRILL TIMEOUT/.test(r.out) || (r.code !== 0 && r.code !== 1) || (r.code === 1 && !lines.length) || /could not (check|finish): (page\.goto|the taps kept)/.test(r.out); // a page that never opened, or taps that came too late, prove nothing
  fs.rmSync(out, { recursive: true, force: true });
  return { lines, broke, tail: r.out.trim().split('\n').slice(-3).join(' | ').slice(0, 300) };
}
async function prepare(dir, x) {
  copy(dir);
  if (x) {
    const p = path.join(dir, x.file), src = fs.readFileSync(p, 'utf8');
    fs.writeFileSync(p, x.add ? src + '\n' + x.add + '\n' : src.replace(x.find, () => x.replace));
  }
  const b = await sh(process.execPath, ['tools/build.mjs'], dir, { LC_OUT: dir + '/out', LC_EDITION: '' });
  if (b.code !== 0) throw new Error('build failed: ' + b.out.slice(-300));
  return serve(dir + '/out');
}

// ---------- run ----------
const t0 = Date.now(), jobs = Number(opt('jobs', 3));
const toolsOf = (x) => ['claims', 'gift', 'text', ...x.tools];
const pool = async (items, fn) => { const q = items.slice(); await Promise.all(Array.from({ length: jobs }, async () => { while (q.length) await fn(q.shift()); })); };
let results = [];
try {
  // what the clean copy already says, once per tool command
  const clean = work + '/clean', server = await prepare(clean, null), base = {};
  await pool([...new Set(run.flatMap(toolsOf))], async (t) => { base[t] = await runTool(clean, server.address().port, t); });
  server.close();
  for (const t in base) if (base[t].broke) console.log('WARNING: ' + t + ' does not run cleanly on the unpatched game: ' + base[t].tail);
  await pool(run, async (x) => {
    const dir = work + '/' + x.id, s = Date.now(), res = { x, tools: {} };
    try {
      const server = await prepare(dir, x);
      for (const t of toolsOf(x)) {
        const r = await runTool(dir, server.address().port, t), old = new Set(base[t].lines);
        const fresh = r.lines.filter((l) => !old.has(l));
        const hit = fresh.find((l) => x.about.test(l) && !/^(UNVERIFIED|STALE)/.test(l));
        res.tools[t] = hit ? { v: 'CAUGHT', line: hit } : fresh.some((l) => /^(UNVERIFIED|STALE)/.test(l)) ? { v: 'text changed' } : r.broke ? { v: 'crashed', line: r.tail } : fresh.length ? { v: 'other finding', line: fresh[0] } : { v: 'missed' };
      }
      server.closeAllConnections(); server.close();
    } catch (e) { res.error = e.message; }
    res.caught = Object.entries(res.tools).filter(([, r]) => r.v === 'CAUGHT');
    results.push(res);
    console.log((res.error ? 'ERROR  ' : res.caught.length ? 'caught ' : x.gap ? 'GAP    ' : 'MISSED ') + x.id.padEnd(18) + x.kind + '  [' + Object.entries(res.tools).map(([t, r]) => t + ': ' + r.v).join(', ') + ']' + (res.error ? ' ' + res.error : '') + '  ' + Math.round((Date.now() - s) / 1000) + ' s');
    if (res.caught.length) console.log('         ' + res.caught[0][1].line.slice(0, 190));
    else for (const [t, r] of Object.entries(res.tools)) if (r.line) console.log('         ' + t + ' said: ' + r.line.slice(0, 190));
    if (!has('keep')) fs.rmSync(dir, { recursive: true, force: true });
  });
} finally { if (!has('keep')) fs.rmSync(work, { recursive: true, force: true }); else console.log('scratch copies in ' + work); }

const missed = results.filter((r) => !r.caught.length && !r.x.gap), gaps = results.filter((r) => !r.caught.length && r.x.gap);
const per = {};
for (const r of results) for (const [t, q] of Object.entries(r.tools)) { const n = t.split(':')[0]; per[n] = per[n] || [0, 0]; per[n][1]++; if (q.v === 'CAUGHT') per[n][0]++; }
console.log('\nper tool (caught / faults it was run against): ' + Object.entries(per).map(([n, [a, b]]) => n + ' ' + a + '/' + b).join(', '));
for (const r of gaps) console.log('KNOWN GAP (slips through, not fixed): ' + r.x.id + ': ' + r.x.kind + ' -- ' + r.x.gap);
console.log((results.length - missed.length - gaps.length) + ' of ' + results.length + ' planted faults caught in ' + Math.round((Date.now() - t0) / 1000) + ' s');
if (missed.length) console.log('HOLES IN THE REVIEW (fix these before anything else):\n' + missed.map((r) => '  ' + r.x.id + ': ' + r.x.kind).join('\n'));
process.exit(results.some((r) => r.error) ? 2 : missed.length ? 1 : 0);
