#!/usr/bin/env node
// Makes a phone frame-rate TEST page from a packed game: node speed-page.mjs <index.html> [--out file.html]
// The page is the game itself plus a test harness: one tap opens the Night 2 preparation scene, 30 s are timed in real
// time, then the numbers fill the screen. It uses no network (a content policy forbids it), keeps its save in memory
// (the player's own is not read or written) and the original file is only read.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2), at = args.indexOf('--out');
const outArg = at >= 0 ? args.splice(at, 2)[1] : null;
if (args.length !== 1 || (at >= 0 && !outArg)) { console.error('usage: speed-page.mjs <packed index.html> [--out file.html]'); process.exit(2); }
const src = path.resolve(args[0]), bytes = fs.readFileSync(src), html = bytes.toString('utf8');
const version = /window\.LC_CONFIG=\{.*?"version":"([^"]+)"/.exec(html)?.[1];
if (!version) { console.error(`${src} is not a packed Lantern Coast page`); process.exit(1); }
const sha = createHash('sha256').update(bytes).digest('hex');
const out = path.resolve(outArg || path.join('/tmp/capture', `speed-test-${version}.html`));
if (out === src) { console.error('--out must not be the game file'); process.exit(2); }

const head = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">
<script>
/* TEST PAGE: an in-memory save with Night 1 won, so nothing of the player's is touched */
(function () {
  var m = { 'lantern-coast-v1': JSON.stringify({ v: 2, pearls: 0, upgrades: {}, seen: {}, muted: true, runs: 1, installId: '000000000000000000000000', campaign: { won: { 1: 3 }, log: { enemies: {}, towers: {} }, v: 1 } }) };
  var store = { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, clear: function () { m = {}; } };
  try { Object.defineProperty(window, 'localStorage', { configurable: true, value: store }); } catch (e) { window.__speedNoShim = true; }
})();
</script>
`;

const harness = `<style>
#speed{position:fixed;left:0;top:0;right:0;bottom:0;z-index:200;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:#000;color:#fff;font:700 17px/1.3 system-ui,sans-serif;text-align:center;padding:8px env(safe-area-inset-right) 8px env(safe-area-inset-left);box-sizing:border-box}
#speed b.t{color:#ffd25a;font-size:20px;letter-spacing:.04em}
#speed button{font:700 24px system-ui,sans-serif;padding:14px 34px;border-radius:14px;border:0;background:#ffd25a;color:#000}
#speed .g{display:grid;grid-template-columns:repeat(3,auto);gap:6px 30px}
#speed .g span{display:block;font-size:14px;color:#aab}
#speed .g i{display:block;font-style:normal;font-size:36px;font-variant-numeric:tabular-nums}
#speed-tag{position:fixed;left:50%;bottom:2px;transform:translateX(-50%);z-index:201;background:#000;color:#ffd25a;font:700 13px system-ui,sans-serif;padding:3px 10px;border-radius:8px;pointer-events:none;white-space:nowrap}
</style>
<div id="speed"><b class="t">TEST PAGE: SPEED CHECK (not the game)</b><div id="speed-id"></div><div>Turn the phone sideways. Low Power Mode off. Then don't touch it for 35 seconds.</div><button id="speed-go">Start</button></div>
<div id="speed-tag">TEST PAGE</div>
<script>
(function () {
  var SECS = 30, WARM = 3000, box = document.getElementById('speed'), tag = document.getElementById('speed-tag');
  var id = (window.LC_CONFIG || {}).version + ' \\u00B7 file ' + ${JSON.stringify(sha.slice(0, 8))};
  document.getElementById('speed-id').textContent = id;
  function held() { return window.innerHeight > window.innerWidth || document.hidden || (window.LCHold && window.LCHold.held()); }
  function scene() {
    window.LCUI.startRun('night', 2, { quiet: true });
    window.LCUI.closeOverlay();
  }
  function cell(label, value) { return '<div><span>' + label + '</span><i>' + value + '</i></div>'; }
  function results(d) {
    var s = d.slice().sort(function (a, b) { return a - b; }), n = s.length;
    var median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2, p95 = s[Math.min(n - 1, Math.ceil(n * 0.95) - 1)];
    window.__speed = { id: id, median: median, p95: p95, frames: n, dpr: window.devicePixelRatio, screen: screen.width + 'x' + screen.height, window: innerWidth + 'x' + innerHeight };
    tag.style.display = 'none';
    box.innerHTML = '<b class="t">TEST PAGE RESULT</b><div>' + id + '</div><div class="g">' +
      cell('median frame', median.toFixed(1) + ' ms') + cell('slowest 5% (95th percentile)', p95.toFixed(1) + ' ms') + cell('frames counted', n) +
      cell('pixel ratio', window.devicePixelRatio) + cell('screen', screen.width + '\\u00D7' + screen.height) + cell('window', innerWidth + '\\u00D7' + innerHeight) +
      '</div><div style="font-size:13px;color:#aab">Take a screenshot. 16.7 ms = 60 frames a second.</div>';
    box.style.display = 'flex';
  }
  function run() {
    scene();
    box.style.display = 'none';
    var d = [], last = null, start = null, shown = -1;
    function frame(ts) {
      // a turned or hidden phone starts the count again
      if (held()) { d = []; last = start = null; tag.textContent = 'TEST PAGE: turn sideways to measure'; requestAnimationFrame(frame); return; }
      if (start === null) start = ts;
      var t = ts - start;
      if (t >= WARM && last !== null && last - start >= WARM) d.push(ts - last);
      last = ts;
      var left = Math.max(0, Math.ceil((WARM + SECS * 1000 - t) / 1000));
      if (left !== shown) { shown = left; tag.textContent = 'TEST PAGE: ' + (t < WARM ? 'getting ready' : 'measuring') + ', ' + left + ' s'; }
      if (t < WARM + SECS * 1000) requestAnimationFrame(frame); else results(d);
    }
    requestAnimationFrame(frame);
  }
  document.getElementById('speed-go').addEventListener('click', function go() {
    if (window.__speedNoShim) { document.getElementById('speed-id').textContent = 'This browser will not let the test protect your save. Open it in a private window.'; if (!go.warned) { go.warned = true; return; } }
    if (!window.App || !window.App.G || document.getElementById('boot')) { setTimeout(go, 200); return; }
    run();
  });
})();
</script>
`;

const open = html.indexOf('<meta name="viewport"'), close = html.lastIndexOf('</body>');
if (open < 0 || close < 0) { console.error('unexpected page layout'); process.exit(1); }
const page = (html.slice(0, open) + head + html.slice(open, close) + harness + html.slice(close)).replace(/<title>[^<]*<\/title>/, `<title>TEST speed check ${version}</title>`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
console.log(`${out}\n  from ${src}\n  build ${version}, sha256 ${sha}`);
