#!/usr/bin/env node
// Makes a filming page for marketing clips from a packed game: node film-page.mjs <index.html> [--out file.html]
// Without ?capture it is the game. ?capture=flood is a staged scene (film-harness.js); ?capture=real is the game's own
// rules from the end of Night 4's wave 3. The game file is only read. See README.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readBuild, HERE } from './packed.mjs';
import { bake } from './bake.mjs';

const args = process.argv.slice(2), at = args.indexOf('--out');
const outArg = at >= 0 ? args.splice(at, 2)[1] : null;
if (args.length !== 1 || (at >= 0 && !outArg)) { console.error('usage: film-page.mjs <packed index.html> [--out file.html]'); process.exit(2); }
const build = readBuild(args[0]);
const out = path.resolve(outArg || path.join('/tmp/capture', `film-${build.version}.html`));
if (out === build.file) { console.error('--out must not be the game file'); process.exit(2); }

let html = build.html;
function patch(line, to) {
  if (html.split(line).length !== 2) { console.error(`this build does not have exactly one "${line}": film-page.mjs needs updating`); process.exit(1); }
  html = html.replace(line, () => to);
}
const need = (line) => patch(line, line); // not changed, but the staged scene is drawn up for it
need('routes: { low: [[1, -1], [1, 6], [3, 6], [3, 2], [5, 2], [5, 6], [7, 6], [7, 4], [9, 4], [9, 7], [13, 7], [13, 5], [16, 5]],');
need('high: [[1, -1], [1, 6], [3, 6], [3, 2], [5, 2], [6, 2], [6, 1], [10, 1], [10, 3], [12, 3], [12, 1], [15, 1], [15, 2], [16, 2]] }');
// every change below does nothing unless the page was opened with ?capture
// the turn-your-phone hold
patch('upright = root.innerHeight > root.innerWidth;', 'upright = !window.__filmCfg && root.innerHeight > root.innerWidth;');
// the painted coast reaches far enough for an upright picture
patch('Math.min(8, Math.ceil((gap + L.spare) / T))', 'Math.min(window.__filmCfg ? 14 : 8, Math.ceil((gap + L.spare) / T))');
// no build lights or "will be slowed" drops in a bare picture
patch('function drawDrops(G, now) {', 'function drawDrops(G, now) { if (window.__filmBare) return;');
patch('function drawBuildLights(G, ui, now) {', 'function drawBuildLights(G, ui, now) { if (window.__filmBare) return;');
// no health bars or level dots in a bare picture
patch('function drawPips(t) {', 'function drawPips(t) { if (window.__filmBare) return;');
patch('if ((e.hp < e.maxhp - 0.01 || e.shell > 0) && al > 0.5) {', 'if (!window.__filmBare && (e.hp < e.maxhp - 0.01 || e.shell > 0) && al > 0.5) {');
// the coming lane: thicker, brighter, and kept through the sweep
patch('var wide = Math.max(2.2, T * 0.075);', "var thick = window.__filmThick; if (thick) col = name === 'high' ? '#7fd6ff' : '#ffd66b'; var wide = Math.max(2.2, T * 0.075) * (thick ? 1.8 : 1);");
patch("ctx.strokeStyle = 'rgba(5,10,32,0.22)'; ctx.lineWidth = wide * 3.6;", "ctx.strokeStyle = 'rgba(5,10,32,0.22)'; ctx.lineWidth = wide * (thick ? 2.6 : 3.6);");
patch('ctx.globalAlpha = 0.92; ctx.strokeStyle = col; ctx.lineWidth = wide; ctx.stroke();', 'if (thick) { ctx.shadowColor = col; ctx.shadowBlur = T * 0.3; } ctx.globalAlpha = thick ? 1 : 0.92; ctx.strokeStyle = col; ctx.lineWidth = wide; ctx.stroke(); ctx.shadowBlur = 0;');
patch('var next = comingTide(G);', 'var next = window.__filmLane || comingTide(G);');
// where the waterline is, for the staged turn; and the fog's lean into its way
patch('R.sweepTime = function () {', 'R.filmFront = function (x) { return sweep ? frontAt(x) : null; }; R.sweepTime = function () {');
patch('ctx.rotate(wob * (big ? 0.4 : 1));', 'ctx.rotate(wob * (big ? 0.4 : 1) + (e._lean || 0));');

// capture=real starts where the bot's run had the most fog on the sand in wave 3, baked for this very build
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-film-'));
await bake({ build: build.file, out: tmp, only: 'n4' });
const p = JSON.parse(fs.readFileSync(path.join(tmp, 'presets', 'n4-wave3-crowd.json'), 'utf8'));
fs.rmSync(tmp, { recursive: true, force: true });
const preset = { night: p.night, seed: p.seed, tide: 'low', state: p.state };

const inline = (s) => s.replace(/<\/script/gi, '<\\/script');
const head = `<script>
/* FILMING PAGE. With ?capture: an in-memory save (the player's own is neither read nor written), no network, seeded chance. */
(function () {
  var q = new URLSearchParams(location.search), mode = q.get('capture');
  if (mode !== 'flood' && mode !== 'real') return;
  var sound = q.get('sound') === '1', auto = parseFloat(q.get('auto'));
  var preset = ${inline(JSON.stringify(preset).replace(/</g, '\\u003c'))};
  var save = { v: 2, pearls: 0, upgrades: {}, seen: { tideSwept: true, tideSpots: true, haultip: true, tidehint: true, moved: true }, muted: !sound, runs: 4, installId: '000000000000000000000000', tutorialDone: true, campaign: { won: { 1: 3, 2: 3, 3: 3 }, log: { enemies: {}, towers: {} }, v: 1 } };
  var m = { 'lantern-coast-v1': JSON.stringify(save) };
  var store = { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, clear: function () { m = {}; } };
  try { Object.defineProperty(window, 'localStorage', { configurable: true, value: store }); } catch (e) { /* checked below */ }
  if (window.localStorage !== store) { window.stop(); document.documentElement.textContent = 'This browser will not let the filming page protect your save.'; throw new Error('no save shim'); }
  var csp = document.createElement('meta'); csp.httpEquiv = 'Content-Security-Policy';
  csp.content = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:";
  document.head.appendChild(csp);
  var rs = 1;
  window.__filmSeed = function (s) { rs = (s >>> 0) || 1; };
  Math.random = function () {
    rs = (rs + 0x6D2B79F5) | 0;
    var t = Math.imul(rs ^ (rs >>> 15), 1 | rs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.__filmCfg = { mode: mode, sound: sound, hud: q.get('hud') === '1', thick: q.get('lane') !== 'normal', wide: q.get('wide') === '1', auto: auto >= 0 ? auto : null, seed: preset.seed, preset: preset };
})();
</script>
`;
const tail = `<script>\n${inline(fs.readFileSync(path.join(HERE, 'state.js'), 'utf8'))}</script>\n<script>\n${inline(fs.readFileSync(path.join(HERE, 'film-harness.js'), 'utf8'))}</script>\n`;

const open = html.indexOf('<meta name="viewport"'), close = html.lastIndexOf('</body>');
if (open < 0 || close < 0) { console.error('unexpected page layout'); process.exit(1); }
const page = html.slice(0, open) + head + html.slice(open, close) + tail + html.slice(close);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
console.log(`${out}\n  from ${build.file}\n  build ${build.version}, sha256 ${build.sha256}`);
