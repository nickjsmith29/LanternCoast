// Run the existing checks in WebKit, the engine family of Safari, instead of Chromium.
//   node tools/critic/webkit.mjs tools/critic/layout-check.mjs URL [the tool's own arguments]
//   (the same as: LC_ENGINE=webkit node --import ./tools/critic/webkit.mjs TOOL ARGS)
// A thin stand-in for the parts of Playwright the tools use, over W3C WebDriver: WebKitWebDriver + MiniBrowser on a
// private Xvfb. When a tool asks for 'playwright' it gets this one, so the tools themselves are unchanged.
// WHAT IT IS NOT: this is WebKitGTK on Linux with a mouse. It is not an iPhone: no touch events (taps are mouse clicks,
// so `pointer: coarse` and `hover: none` styles never apply), no iOS text sizing or safe areas, no Safari toolbar, no
// iOS audio or home-screen rules, no real GPU. A pass here does not say Safari on a phone is right.
// Init scripts go through a small local proxy that puts them first in <head>; the same proxy collects page errors.
//   LC_WK_JOBS=n    browsers open at once (default 2)      LC_WK_LOG=1    say what could not be emulated
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import net from 'net';
import Module from 'module';
import { spawn } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';

const HOW = 'WebKit is not installed. Install it with: apt-get install webkit2gtk-driver xvfb';
const find = (name) => (name === 'WebKitWebDriver' && process.env.LC_WK_DRIVER ? [process.env.LC_WK_DRIVER].find((f) => fs.existsSync(f)) : (process.env.PATH || '').split(':').concat('/usr/bin').map((d) => path.join(d, name)).find((f) => fs.existsSync(f)));
const BROWSER = ['4.1', '4.0'].map((v) => '/usr/lib/' + (process.arch === 'arm64' ? 'aarch64' : 'x86_64') + '-linux-gnu/webkit2gtk-' + v + '/MiniBrowser').find((f) => fs.existsSync(f));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const me = fileURLToPath(import.meta.url);
const installed = () => !!(find('WebKitWebDriver') && find('Xvfb') && BROWSER);

// ---------- everything started here is ended here, by process group ----------
const mine = new Set(), dirs = new Set();
const end = (child) => { if (!child || !mine.has(child)) return; mine.delete(child); try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { /* already gone */ } };
const tidy = () => { for (const c of [...mine]) end(c); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); };
const start = (cmd, args, opt) => { const c = spawn(cmd, args, { detached: true, ...opt }); mine.add(c); c.on('exit', () => mine.delete(c)); c.unref(); return c; };
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

async function xvfb() {
  const c = start(find('Xvfb'), ['-displayfd', '1', '-screen', '0', '3000x2000x24', '-nolisten', 'tcp'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const n = await new Promise((res, rej) => { let s = ''; const t = setTimeout(() => rej(new Error('Xvfb did not start')), 15000); c.stdout.on('data', (d) => { s += d; if (/\n/.test(s)) { clearTimeout(t); c.stdout.destroy(); res(s.trim()); } }); c.on('exit', () => rej(new Error('Xvfb ended'))); });
  return { child: c, display: ':' + n };
}

// ---------- at most n browsers at once ----------
// A tool that holds one and opens another would wait for itself: after 45 s with none closing, the next is let through.
const JOBS = +process.env.LC_WK_JOBS || 2;
let open = 0, closedAt = 0;
const take = async () => { const t0 = Date.now(); while (open >= JOBS && Date.now() - Math.max(t0, closedAt) < 45000) await sleep(100); open++; };
const give = () => { open--; closedAt = Date.now(); };

const said = new Set();
const note = (what) => { if (process.env.LC_WK_LOG && !said.has(what)) { said.add(what); console.log('(webkit: ' + what + ')'); } };

// ---------- the proxy: init scripts first in <head>, page errors back to the tool ----------
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', webmanifest: 'application/manifest+json', woff2: 'font/woff2' };
async function proxy(ctx) {
  const server = http.createServer(async (req, res) => {
    if (req.url.startsWith('/__lc/report')) { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { try { ctx.report(JSON.parse(b)); } catch (e) { /* not ours */ } res.writeHead(204); res.end(); }); return; }
    try {
      let status = 200, body, type;
      if (ctx.target.protocol === 'file:') {
        const dir = process.env.LC_OUT && /\/dist\/$/.test(new URL('.', ctx.target).pathname) ? path.resolve(process.env.LC_OUT) : path.dirname(fileURLToPath(ctx.target));
        const p = decodeURIComponent(req.url.split('?')[0]), f = path.join(dir, path.normalize(p));
        if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
        body = fs.readFileSync(f); type = TYPES[f.split('.').pop()] || 'application/octet-stream';
      } else {
        const r = await fetch(ctx.target.origin + req.url);
        status = r.status; type = r.headers.get('content-type') || 'application/octet-stream'; body = Buffer.from(await r.arrayBuffer());
      }
      const head = { 'content-type': type, 'cache-control': 'no-store' };
      if (/text\/html/.test(type)) {
        const js = '<script>' + ctx.script().replace(/<\/script/gi, '<\\/script') + '</script>';
        let h = body.toString('utf8');
        h = /<head[^>]*>/i.test(h) ? h.replace(/<head[^>]*>(\s*<meta charset[^>]*>)?/i, (m) => m + js) : js + h;
        body = Buffer.from(h);
        if (ctx.routes.length) head['content-security-policy'] = "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:";
        if (ctx.noScript) head['content-security-policy'] = "script-src 'none'";
      }
      res.writeHead(status, head); res.end(body);
    } catch (e) { res.writeHead(502); res.end(String(e.message)); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  server.unref();
  return server;
}
const HELPERS = `(function(){
  var send=function(o){try{navigator.sendBeacon('/__lc/report',JSON.stringify(o))}catch(e){}};
  addEventListener('error',function(e){if(e.message)send({k:'pageerror',m:String(e.message),s:String((e.error&&e.error.stack)||(e.filename+':'+e.lineno))})});
  addEventListener('unhandledrejection',function(e){send({k:'pageerror',m:String((e.reason&&e.reason.message)||e.reason),s:String((e.reason&&e.reason.stack)||'')})});
  var ce=console.error;console.error=function(){send({k:'console',m:[].map.call(arguments,String).join(' ')});return ce.apply(this,arguments)};
  // a download is noted and then not made: MiniBrowser's download bar would take 107 px off the page
  var saved=function(a){send({k:'download',m:a.getAttribute('download')})};
  addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[download]');if(a){e.preventDefault();saved(a)}},true);
  var ac=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.hasAttribute('download')&&!this.isConnected)return saved(this);return ac.apply(this,arguments)};
  addEventListener('securitypolicyviolation',function(e){send({k:'blocked',m:String(e.blockedURI)})});
})();`;
const NO_SW = `if(navigator.serviceWorker)navigator.serviceWorker.register=function(){return new Promise(function(){})};`;

// ---------- one context = one driver, one session, one window ----------
async function newContext(browser, o = {}) {
  await take();
  const vp = o.viewport || { width: 1280, height: 720 };
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-wk-')); dirs.add(home);
  fs.mkdirSync(home + '/config/gtk-3.0', { recursive: true });
  // MiniBrowser's toolbar sets the narrowest window there can be (447 px); shrunk, a phone held upright fits
  fs.writeFileSync(home + '/config/gtk-3.0/gtk.css', 'toolbar, toolbar *, headerbar, headerbar *, entry, button { min-width: 0; min-height: 0; padding: 0; margin: 0; border-width: 0; font-size: 1px; -gtk-icon-transform: scale(0.1); }\n');
  if (o.reducedMotion === 'reduce') fs.writeFileSync(home + '/config/gtk-3.0/settings.ini', '[Settings]\ngtk-enable-animations=false\n');
  if (o.hasTouch) note('no touch here: taps are mouse clicks');
  if (o.deviceScaleFactor && o.deviceScaleFactor % 1) note('only whole pixel scales; ' + o.deviceScaleFactor + ' rounded');
  const port = await freePort();
  const env = { ...process.env, DISPLAY: browser.display, GDK_BACKEND: 'x11', GDK_SCALE: String(Math.round(o.deviceScaleFactor || 1)), XDG_CONFIG_HOME: home + '/config', XDG_DATA_HOME: home + '/data', XDG_CACHE_HOME: home + '/cache',
    WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1', WEBKIT_DISABLE_DMABUF_RENDERER: '1', LIBGL_ALWAYS_SOFTWARE: '1', NO_AT_BRIDGE: '1', no_proxy: '127.0.0.1,localhost', NO_PROXY: '127.0.0.1,localhost' };
  delete env.WAYLAND_DISPLAY; for (const k of ['http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'all_proxy']) delete env[k];
  const driver = start(find('WebKitWebDriver'), ['--port=' + port, '--host=127.0.0.1'], { stdio: 'ignore', env });
  const base = 'http://127.0.0.1:' + port;
  const call = async (method, p, body) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(180000) });
    const j = await r.json();
    if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message);
    return j.value;
  };
  for (let i = 0; ; i++) { try { await call('GET', '/status'); break; } catch (e) { if (i > 60) throw new Error('WebKitWebDriver did not answer'); await sleep(100); } }
  const args = ['--automation', ...(browser.autoplay ? ['--autoplay-policy=allow'] : [])];
  const session = await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: BROWSER, args } } } });
  const S = '/session/' + session.sessionId, q = (m, p, b) => call(m, S + p, b);
  await q('POST', '/timeouts', { script: 170000, pageLoad: 90000 });

  const inits = [], routes = [], listeners = {}, pages = [], downloads = [];
  const ctx = {
    routes, target: null, noScript: o.javaScriptEnabled === false,
    script: () => HELPERS + (o.serviceWorkers === 'block' ? NO_SW : '') + inits.map(([fn, a]) => 'try{(' + fn + ')(' + (a === undefined ? '' : JSON.stringify(a)) + ')}catch(e){setTimeout(function(){throw e})}').join(';'),
    report: (m) => {
      const emit = (ev, v) => (listeners[ev] || []).forEach((f) => f(v));
      if (m.k === 'pageerror') { const e = new Error(m.m); e.stack = 'Error: ' + m.m + '\n' + m.s; emit('pageerror', e); }
      else if (m.k === 'download') downloads.push(m.m);
      else if (m.k === 'console') emit('console', { type: () => 'error', text: () => m.m });
      else if (m.k === 'blocked') { emit('request', { url: () => m.m }); routes.forEach(([, h]) => h({ request: () => ({ url: () => m.m }), continue: () => {}, abort: () => {} })); }
    }
  };
  let server = null, closed = false;
  const origin = () => 'http://127.0.0.1:' + server.address().port;
  let timeout = 30000;

  const evaluate = async (fn, a) => {
    const call_ = typeof fn === 'function' ? '(' + fn + ').apply(null, a === null ? [] : [JSON.parse(a)])' : '(' + fn + ')';
    const script = 'var a = arguments[0], done = arguments[arguments.length - 1];' +
      'var ok = function (v) { try { done({ v: v === undefined ? null : JSON.stringify(v), u: v === undefined }) } catch (e) { done({ u: true }) } }, no = function (e) { done({ e: String((e && e.message) || e) }) };' +
      'try { Promise.resolve(' + call_ + ').then(ok, no) } catch (e) { no(e) }';
    const r = await q('POST', '/execute/async', { script, args: [a === undefined ? null : JSON.stringify(a)] });
    if (r.e !== undefined) throw new Error('page.evaluate: ' + r.e);
    return r.u || r.v === null || r.v === undefined ? undefined : JSON.parse(r.v);
  };
  const until = async (what, test, ms) => {
    const t0 = Date.now(), limit = ms === undefined ? timeout : ms;
    for (;;) {
      let v; try { v = await test(); } catch (e) { if (!/context|navigat|unload/i.test(e.message)) throw e; }
      if (v) return v;
      if (limit && Date.now() - t0 > limit) throw new Error('Timeout ' + limit + 'ms exceeded waiting for ' + what);
      await sleep(60);
    }
  };

  // ----- pointer and keys -----
  const at = { x: 0, y: 0 };
  const pointer = (actions, type = 'mouse') => q('POST', '/actions', { actions: [{ type: 'pointer', id: type, parameters: { pointerType: type }, actions }] });
  const move = (x, y) => ({ type: 'pointerMove', duration: 0, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) });
  const DOWN = { type: 'pointerDown', button: 0 }, UP = { type: 'pointerUp', button: 0 };
  const mouse = {
    move: async (x, y, { steps = 1 } = {}) => { const from = { ...at }; const a = []; for (let i = 1; i <= steps; i++) a.push(move(from.x + (x - from.x) * i / steps, from.y + (y - from.y) * i / steps)); at.x = x; at.y = y; await pointer(a); },
    down: () => pointer([DOWN]),
    up: () => pointer([UP]),
    click: async (x, y) => { at.x = x; at.y = y; await pointer([move(x, y), DOWN, { type: 'pause', duration: 30 }, UP]); }
  };
  const KEYS = { Enter: '\uE007', Escape: '\uE00C', Tab: '\uE004', Backspace: '\uE003', ArrowLeft: '\uE012', ArrowUp: '\uE013', ArrowRight: '\uE014', ArrowDown: '\uE015', Shift: '\uE008' };
  const keys = (actions) => q('POST', '/actions', { actions: [{ type: 'key', id: 'k', actions }] });
  const keyboard = {
    press: (k) => keys([{ type: 'keyDown', value: KEYS[k] || k }, { type: 'keyUp', value: KEYS[k] || k }]),
    down: (k) => keys([{ type: 'keyDown', value: KEYS[k] || k }]),
    up: (k) => keys([{ type: 'keyUp', value: KEYS[k] || k }])
  };

  // ----- elements, by CSS selector -----
  const rect = (sel) => evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility !== 'hidden' ? { x: r.left, y: r.top, width: r.width, height: r.height } : null; }, sel);
  // Playwright waits for an element to hold still before it scrolls to it or taps it; a card popping in moves its buttons
  const settled = (sel) => { let last = ''; return until(sel + ' to hold still', async () => { const r = await rect(sel); const key = r ? [r.x, r.y, r.width, r.height].map(Math.round).join() : ''; const same = key !== '' && key === last; last = key; return same; }, 3000); };
  const click = async (sel, opt = {}) => {
    let last = '';
    const spot = await until('a tap on ' + sel, () => evaluate(([sel, force, last]) => {
      const e = document.querySelector(sel); if (!e) return null;
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, key = [r.left, r.top, r.width, r.height].map(Math.round).join();
      if (!r.width || getComputedStyle(e).visibility === 'hidden') return null;
      if (force) return { x, y, key, go: true };
      const hit = document.elementFromPoint(x, y);
      return { x, y, key, go: !e.disabled && key === last && !!hit && (hit === e || e.contains(hit)) };
    }, [sel, !!opt.force, last]).then((p) => { if (p) last = p.key; return p && p.go ? p : null; }), opt.timeout);
    await mouse.click(spot.x, spot.y);
  };
  const fill = (sel, value) => evaluate(([sel, value]) => { const e = document.querySelector(sel); e.focus(); e.value = value; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, value]);
  const locator = (sel) => ({
    first: () => locator(sel),
    click: (opt) => click(sel, opt),
    hover: async () => { const r = await until(sel, () => rect(sel)); await mouse.move(r.x + r.width / 2, r.y + r.height / 2); },
    boundingBox: () => rect(sel),
    isVisible: async () => !!(await rect(sel)),
    textContent: () => evaluate((sel) => { const e = document.querySelector(sel); return e && e.textContent; }, sel),
    count: () => evaluate((sel) => document.querySelectorAll(sel).length, sel),
    fill: (v) => fill(sel, v),
    scrollIntoViewIfNeeded: async () => { await settled(sel); await evaluate((sel) => { const e = document.querySelector(sel); if (e) e.scrollIntoView({ block: 'nearest' }); }, sel); },
    dispatchEvent: (type) => evaluate(([sel, type]) => { document.querySelector(sel).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })); }, [sel, type])
  });

  // ----- the window -----
  let size = null, frame = null; // frame: how much bigger the window is than the page inside it
  const inner = () => evaluate(() => [innerWidth, innerHeight]);
  // The page follows the window a moment later. Waited for, never corrected twice on a stale reading: that ran away to 32767 px.
  const setViewportSize = async ({ width, height }) => {
    const settle = async () => {
      let got = await inner(), same = 0;
      for (let i = 0; i < 60 && !(got[0] === width && got[1] === height) && same < 8; i++) { await sleep(60); const now = await inner(); same = now.join() === got.join() ? same + 1 : 0; got = now; }
      return got;
    };
    let got = null;
    for (let i = 0; i < 4; i++) {
      const r = await q('GET', '/window/rect');
      if (!frame) { const at = await inner(); frame = [Math.max(0, r.width - at[0]), Math.max(0, r.height - at[1])]; }
      await q('POST', '/window/rect', { width: width + frame[0], height: height + frame[1] });
      got = await settle();
      if (got[0] === width && got[1] === height) break;
      const now = await q('GET', '/window/rect');
      frame = [Math.max(0, now.width - got[0]), Math.max(0, now.height - got[1])];
    }
    size = { width: got[0], height: got[1] };
    if (got[0] !== width || got[1] !== height) throw new Error('WebKit window is ' + got.join('x') + ', not ' + width + 'x' + height);
  };

  const page = {
    errs: [],
    on: (ev, f) => (listeners[ev] = listeners[ev] || []).push(f),
    setDefaultTimeout: (ms) => (timeout = ms),
    setDefaultNavigationTimeout: () => {},
    context: () => api,
    goto: async (url) => {
      const u = new URL(url);
      ctx.target = u;
      if (!server) server = await proxy(ctx);
      await q('POST', '/url', { url: origin() + (u.protocol === 'file:' ? '/' + path.basename(u.pathname) : u.pathname) + u.search + u.hash });
    },
    reload: () => q('POST', '/refresh', {}),
    evaluate,
    waitForFunction: (fn, a, opt = {}) => until('a condition', () => evaluate(fn, a === null ? undefined : a), opt.timeout),
    waitForSelector: (sel, opt = {}) => until(sel, async () => (opt.state === 'attached' ? !!(await evaluate((s) => !!document.querySelector(s), sel)) : !!(await rect(sel))) && {}, opt.timeout),
    waitForTimeout: sleep,
    $: async (sel) => ((await evaluate((s) => !!document.querySelector(s), sel)) ? locator(sel) : null),
    locator,
    click,
    tap: click,
    hover: (sel) => locator(sel).hover(),
    fill,
    mouse,
    keyboard,
    touchscreen: { tap: (x, y) => mouse.click(x, y) },
    setViewportSize,
    viewportSize: () => size,
    screenshot: async (opt = {}) => { if (opt.clip || opt.fullPage) throw new Error('webkit.mjs takes whole-window pictures only'); const b = Buffer.from(await q('GET', '/screenshot'), 'base64'); if (opt.path) { fs.mkdirSync(path.dirname(opt.path), { recursive: true }); fs.writeFileSync(opt.path, b); } return b; },
    addStyleTag: ({ content }) => evaluate((css) => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); }, content),
    // reduced motion in a running page: every @media rule that asks is switched on or off, and matchMedia answers to match.
    // Only the page that is open now; a reload forgets it. Nothing else about media can be changed.
    emulateMedia: (m) => {
      if (Object.keys(m).some((k) => k !== 'reducedMotion')) throw new Error('webkit.mjs can only emulate reducedMotion');
      return evaluate((want) => {
        const Q = /\(\s*prefers-reduced-motion\s*:\s*(reduce|no-preference)\s*\)/g;
        const walk = (list) => { for (const r of list) { if (r.media) { if (r.__was === undefined) r.__was = r.media.mediaText; r.media.mediaText = r.__was.replace(Q, (x, v) => (v === want ? '(min-width: 0px)' : '(max-width: 0px)')); } if (r.cssRules) walk(r.cssRules); } };
        for (const sheet of document.styleSheets) walk(sheet.cssRules);
        window.__lcMedia = window.__lcMedia || window.matchMedia;
        window.matchMedia = (q) => window.__lcMedia.call(window, q.replace(Q, (x, v) => (v === want ? '(min-width: 0px)' : '(max-width: 0px)')));
      }, m.reducedMotion);
    },
    // a download is a tap on a link with a name to save under
    waitForEvent: async (ev, opt = {}) => {
      if (ev !== 'download') throw new Error('webkit.mjs can only wait for a download');
      downloads.length = 0;
      const name = await until('a download', async () => downloads[0], opt.timeout);
      return { suggestedFilename: () => name };
    },
    route: async (pattern, h) => routes.push([pattern, h])
  };

  const api = {
    addInitScript: async (fn, a) => inits.push([fn, a]),
    newPage: async () => { if (pages.length) throw new Error('webkit.mjs has one page per context'); await setViewportSize(vp); pages.push(page); return page; },
    pages: () => pages,
    route: async (pattern, h) => routes.push([pattern, h]),
    setOffline: () => { throw new Error('webkit.mjs cannot go offline'); },
    newCDPSession: async () => { note('CDP touch is played as a pointer'); return { send: (m, p) => { if (m !== 'Input.dispatchTouchEvent') throw new Error('webkit.mjs has no ' + m); const t = p.touchPoints[0]; return p.type === 'touchStart' ? pointer([move(t.x, t.y), DOWN]) : p.type === 'touchMove' ? pointer([move(t.x, t.y)]) : pointer([UP]); } }; },
    close: async () => {
      if (closed) return; closed = true;
      try { await call('DELETE', S); } catch (e) { /* the driver is ended anyway */ }
      end(driver); if (server) { server.closeAllConnections(); server.close(); }
      fs.rmSync(home, { recursive: true, force: true }); dirs.delete(home);
      browser.list.splice(browser.list.indexOf(api), 1); give();
    }
  };
  browser.list.push(api);
  return api;
}

let launched = false;
export const engine = {
  launch: async (o = {}) => {
    launched = true;
    if (!installed()) { console.error(HOW); process.exit(2); }
    const x = await xvfb();
    const browser = { display: x.display, autoplay: (o.args || []).some((a) => /autoplay-policy=no-user-gesture/.test(a)), list: [] };
    return {
      newContext: (opt) => newContext(browser, opt),
      newPage: async (opt) => (await newContext(browser, opt)).newPage(),
      contexts: () => browser.list.slice(),
      close: async () => { for (const c of browser.list.slice()) await c.close(); end(x.child); }
    };
  }
};

// Run as a command (or imported with LC_ENGINE=webkit): from here on a tool that asks for 'playwright' gets this file.
function install() {
  if (!installed()) { console.log(HOW); process.exit(2); }
  const load = Module._load;
  Module._load = function (request, ...rest) { return request === 'playwright' ? { webkit: engine, chromium: engine } : load.call(this, request, ...rest); };
  process.on('exit', (code) => {
    tidy();
    if (!launched && code === 0) { console.log('webkit.mjs: this tool opened no browser, so nothing was checked in WebKit'); process.exitCode = 2; }
  });
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === me) {
  if (!process.argv[2]) { console.log('usage: node tools/critic/webkit.mjs TOOL.mjs [its arguments]'); process.exit(2); }
  install();
  process.env.LC_ENGINE = 'webkit';
  process.argv.splice(1, 1); // the tool sees the arguments it would see run on its own
  process.argv[1] = path.resolve(process.argv[1]);
  await import(pathToFileURL(process.argv[1]).href);
} else if (process.env.LC_ENGINE === 'webkit') install();
