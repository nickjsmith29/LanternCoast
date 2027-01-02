/* Lantern Coast - WebGL drawing layer for the battle screen (opt-in: Settings > Smooth drawing, or ?gl=1).
   It stands in for the canvas 2D context that render.js draws with, so the battle picture is painted by the same code in the same order,
   but the pictures (sprites, glows, the night mask) are batched quads drawn on the graphics chip. Anything that is not a picture
   (outlines, gradients, text) is painted on a small 2D scratch canvas and laid in at the exact point in the order it was drawn, so
   nothing ends up in front of or behind what it should not.
   The night mask is its own off-screen texture, and after the board is drawn a finishing pass adds lantern bloom and a slow drifting mist.
   Anything this file cannot do (no WebGL 2, a lost context) falls back to the classic 2D drawing. */
(function (root) {
  'use strict';
  var GL = { supported: null, fx: true, stats: { quads: 0, batches: 0, vec: 0, uploads: 0 } };

  var VS = '#version 300 es\nin vec2 a_pos; in vec2 a_uv; in vec4 a_col;\nuniform vec2 u_res; uniform float u_ys;\nout vec2 v_uv; out vec4 v_col;\n' +
    'void main(){ vec2 p = a_pos / u_res * 2.0 - 1.0; gl_Position = vec4(p.x, p.y * u_ys, 0.0, 1.0); v_uv = a_uv; v_col = a_col; }';
  var FS = '#version 300 es\nprecision mediump float;\nuniform sampler2D u_tex; in vec2 v_uv; in vec4 v_col; out vec4 o;\nvoid main(){ o = texture(u_tex, v_uv) * v_col; }';
  // the finishing pass: board + bloom + drifting mist
  var VS_Q = '#version 300 es\nin vec2 a_pos; out vec2 v_uv;\nvoid main(){ v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.0, 1.0); }';
  var FS_BRIGHT = '#version 300 es\nprecision mediump float;\nuniform sampler2D u_tex; in vec2 v_uv; out vec4 o;\n' +
    'void main(){ vec3 c = texture(u_tex, v_uv).rgb; float l = max(c.r, max(c.g * 0.95, c.b * 0.8)); float k = smoothstep(0.78, 1.0, l); o = vec4(c * k * k, 1.0); }';
  var FS_BLUR = '#version 300 es\nprecision mediump float;\nuniform sampler2D u_tex; uniform vec2 u_dir; in vec2 v_uv; out vec4 o;\n' +
    'void main(){ vec3 s = texture(u_tex, v_uv).rgb * 0.2270270; s += (texture(u_tex, v_uv + u_dir * 1.3846153).rgb + texture(u_tex, v_uv - u_dir * 1.3846153).rgb) * 0.3162162;' +
    ' s += (texture(u_tex, v_uv + u_dir * 3.2307692).rgb + texture(u_tex, v_uv - u_dir * 3.2307692).rgb) * 0.0702702; o = vec4(s, 1.0); }';
  // the mist is worked out on a small picture (it is soft anyway): noise drifting over the board, warm where the lanterns reach and cool elsewhere
  var FS_MIST = '#version 300 es\nprecision highp float;\nuniform sampler2D u_mask; uniform float u_time; uniform vec2 u_px; uniform vec4 u_maskMap; uniform float u_mist; in vec2 v_uv; out vec4 o;\n' +
    'float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\n' +
    'float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }\n' +
    'float fbm(vec2 p){ return n(p) * 0.6 + n(p * 2.03 + 7.1) * 0.4; }\n' +
    'void main(){ vec2 tuv = vec2(v_uv.x, 1.0 - v_uv.y); vec2 sp = vec2(tuv.x * u_px.x / u_px.y, tuv.y) * 2.6; float t = u_time * 0.022;\n' +
    ' float m = fbm(sp + vec2(t, t * 0.4)) * 0.6 + fbm(sp * 1.7 - vec2(t * 1.3, t * 0.2) + 5.0) * 0.4; m = smoothstep(0.42, 0.78, m);\n' +
    ' float lit = 1.0 - texture(u_mask, vec2((tuv.x * u_px.x + u_maskMap.x) * u_maskMap.z, (tuv.y * u_px.y + u_maskMap.y) * u_maskMap.w)).a;\n' +
    ' o = vec4(mix(vec3(0.50, 0.62, 0.92) * 0.05, vec3(1.0, 0.80, 0.50) * 0.18, clamp(lit * 1.3, 0.0, 1.0)) * m * u_mist, 1.0); }';
  // the finishing pass: the board plus its glow and mist, at full size; only three picture lookups per pixel
  var FS_FIN = '#version 300 es\nprecision mediump float;\nuniform sampler2D u_scene; uniform sampler2D u_bloom; uniform sampler2D u_mistT; uniform float u_bloomK; in vec2 v_uv; out vec4 o;\n' +
    'void main(){ vec2 tuv = vec2(v_uv.x, 1.0 - v_uv.y); o = vec4(texture(u_scene, tuv).rgb + texture(u_bloom, tuv).rgb * u_bloomK + texture(u_mistT, v_uv).rgb, 1.0); }';

  var colorCache = {};
  function parseColor(str) { // -> [r, g, b, a] (0..1), from the browser's own normal form
    var c = colorCache[str]; if (c) return c;
    var m = /^#([0-9a-f]{6})$/i.exec(str), out;
    if (m) { var v = parseInt(m[1], 16); out = [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255, 1]; }
    else if ((m = /^rgba?\(([^)]+)\)$/.exec(str))) { var p = m[1].split(','); out = [+p[0] / 255, +p[1] / 255, +p[2] / 255, p.length > 3 ? +p[3] : 1]; }
    else out = null;
    if (!out) {
      var t = document.createElement('canvas').getContext('2d'); t.fillStyle = '#000'; t.fillStyle = str; var n = t.fillStyle;
      out = n === str ? [0, 0, 0, 1] : parseColor(n);
    }
    colorCache[str] = out; return out;
  }

  function sh(gl, type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s)); return s; }
  function prog(gl, vs, fs, attrs) {
    var p = gl.createProgram(); gl.attachShader(p, sh(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl, gl.FRAGMENT_SHADER, fs));
    attrs.forEach(function (a, i) { gl.bindAttribLocation(p, i, a); });
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
    return { p: p, u: u };
  }

  // ---------- one GL state shared by the screen picture and the night mask ----------
  function Core(canvas) {
    var gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('no webgl2');
    this.canvas = canvas; this.lost = false;
    var self = this;
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); self.lost = true; core = null; screenCtx = nightCtx = nightSurf = fxState = null; if (GL.onLost) GL.onLost(); });
    this.setup();
  }
  Core.prototype.setup = function () {
    var gl = this.gl;
    this.main = prog(gl, VS, FS, ['a_pos', 'a_uv', 'a_col']);
    this.cap = 3000; this.vb = new Float32Array(this.cap * 48); this.n = 0; // quads queued
    this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.vb.byteLength, gl.DYNAMIC_DRAW);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    this.texOf = new WeakMap(); this.live = []; this.nTex = 0;
    this.cur = { tex: null, blend: -1, tgt: null, sc: null }; this.target = null;
    this.pages = []; this.shelf = null;
    this.stage = document.createElement('canvas');
    this.basics();
    this.fx = null;
  };
  Core.prototype.basics = function () {
    // a white pixel block for solid colours, and an anti-aliased white disc: filled circles and ellipses are one quad each
    var w = document.createElement('canvas'); w.width = w.height = 4; var wx = w.getContext('2d'); wx.fillStyle = '#fff'; wx.fillRect(0, 0, 4, 4); this.white = this.upload(w);
    var d = document.createElement('canvas'); d.width = d.height = 64; var dx = d.getContext('2d'); dx.fillStyle = '#fff'; dx.beginPath(); dx.arc(32, 32, 31, 0, 6.2832); dx.fill();
    this.disc = this.upload(d); this.basicSrc = [w, d];
  };
  // all the small pictures (sprites, glows, the white block) share a few big pages, so a run of different sprites is still one draw call
  var PAGE = 2048, ATLAS_MAX = 512, GUT = 2;
  Core.prototype.place = function (e, src) {
    var gl = this.gl, w = src.width, h = src.height, pg = this.shelf, i;
    if (!pg || pg.x + w + GUT > PAGE) { // next shelf on the same page, or a new page
      if (pg && pg.y + pg.rowH + h + GUT <= PAGE && pg.page) { pg.y += pg.rowH + GUT; pg.x = 0; pg.rowH = 0; }
      else { pg = null; }
    }
    if (pg && pg.y + h + GUT > PAGE) pg = null;
    if (!pg) {
      var t = this.mkTex(PAGE, PAGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, PAGE, PAGE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.pages.push(t); pg = this.shelf = { page: t, x: 0, y: 0, rowH: 0 };
    }
    var ox = pg.x, oy = pg.y; pg.x += w + GUT; pg.rowH = Math.max(pg.rowH, h);
    this.flush(); gl.bindTexture(gl.TEXTURE_2D, pg.page.t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, ox, oy, gl.RGBA, gl.UNSIGNED_BYTE, src);
    e.t = pg.page.t; e.ux = (ox + 0.5) / PAGE; e.uw = (w - 1) / PAGE; e.vy = (oy + 0.5) / PAGE; e.vh = (h - 1) / PAGE;
    this.cur.tex = null;
  };
  // every small picture is forgotten (after a resize rebuilt them all); whatever is still drawn is put back on demand
  Core.prototype.reset = function () {
    var gl = this.gl; this.flush();
    this.pages.forEach(function (t) { gl.deleteTexture(t.t); }); this.pages = []; this.shelf = null;
    this.live.forEach(function (r) { gl.deleteTexture(r.e.t); }); this.live = []; this.texOf = new WeakMap(); this.nTex = 0; this.cur.tex = null;
    this.basics();
  };
  Core.prototype.mkTex = function (w, h) {
    var gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { t: t, w: w, h: h, ux: 0, uw: 1, vy: 0, vh: 1 };
  };
  // a picture (canvas or image) as a texture; kept for as long as the picture lives. Pictures here are painted once, then only drawn.
  Core.prototype.upload = function (src, force, solo) {
    var gl = this.gl, e = this.texOf.get(src), w = src.width, h = src.height;
    if (e && !force && e.w === w && e.h === h) return e;
    var small = !solo && w <= ATLAS_MAX && h <= ATLAS_MAX && w > 0 && h > 0;
    if (e && small !== !!e.atlas) e = null;
    if (e && small) e = null; // a small picture that changed size gets a new place
    if (!e) { e = small ? { t: null, w: w, h: h, atlas: true } : this.mkTex(w, h); this.texOf.set(src, e); if (root.WeakRef && !small) this.live.push({ ref: new WeakRef(src), e: e }); if (!small) this.nTex++; }
    GL.stats.uploads++;
    if (small) { this.place(e, src); e.w = w; e.h = h; return e; }
    this.flush(); gl.bindTexture(gl.TEXTURE_2D, e.t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); e.w = w; e.h = h;
    this.cur.tex = null;
    return e;
  };
  Core.prototype.sweep = function () { // free the textures of pictures that were thrown away (a resize rebuilds every sprite)
    var gl = this.gl, keep = [];
    for (var i = 0; i < this.live.length; i++) { var r = this.live[i]; if (r.ref.deref()) keep.push(r); else { gl.deleteTexture(r.e.t); this.nTex--; } }
    this.live = keep;
  };
  Core.prototype.bindTarget = function (tg) {
    var gl = this.gl;
    if (this.target === tg && this.cur.tgt === tg) return;
    this.flush();
    this.target = this.cur.tgt = tg;
    if (tg && tg.fbo) { gl.bindFramebuffer(gl.FRAMEBUFFER, tg.fbo); gl.viewport(0, 0, tg.w, tg.h); gl.uniform2f(this.main.u.u_res, tg.w, tg.h); gl.uniform1f(this.main.u.u_ys, 1); }
    else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.uniform2f(this.main.u.u_res, this.canvas.width, this.canvas.height); gl.uniform1f(this.main.u.u_ys, -1); }
  };
  var BLEND = { 'source-over': 0, lighter: 1, 'destination-out': 2 };
  Core.prototype.setBlend = function (b) {
    var gl = this.gl; if (this.cur.blend === b) return;
    this.cur.blend = b; gl.enable(gl.BLEND);
    if (b === 0) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); else if (b === 1) gl.blendFunc(gl.ONE, gl.ONE); else gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
  };
  Core.prototype.begin = function () {
    var gl = this.gl; gl.useProgram(this.main.p); gl.bindVertexArray(this.vao); gl.activeTexture(gl.TEXTURE0);
    this.cur.tex = null; this.cur.blend = -1; this.cur.sc = null; this.cur.tgt = undefined; this.target = undefined; this.n = 0;
    gl.disable(gl.SCISSOR_TEST); gl.uniform1i(this.main.u.u_tex, 0);
  };
  // queue one textured quad; corners in target pixels (x0,y0)-(x1,y1)-(x2,y2) (top left, top right, bottom left), the fourth follows
  Core.prototype.quad = function (e, blend, tg, sc, ax, ay, bx, by, cx, cy, u0, v0, u1, v1, r, g, b, a) {
    var cur = this.cur;
    if (cur.tex !== e.t || cur.blend !== blend || cur.sc !== sc || this.n >= this.cap) { this.flush(); cur.tex = e.t; this.setBlend(blend); this.setScissor(sc); this.gl.bindTexture(this.gl.TEXTURE_2D, e.t); }
    var v = this.vb, o = this.n * 48, dx = bx + cx - ax, dy = by + cy - ay;
    u0 = e.ux + u0 * e.uw; u1 = e.ux + u1 * e.uw; v0 = e.vy + v0 * e.vh; v1 = e.vy + v1 * e.vh;
    v[o] = ax; v[o + 1] = ay; v[o + 2] = u0; v[o + 3] = v0; v[o + 4] = r; v[o + 5] = g; v[o + 6] = b; v[o + 7] = a;
    v[o + 8] = bx; v[o + 9] = by; v[o + 10] = u1; v[o + 11] = v0; v[o + 12] = r; v[o + 13] = g; v[o + 14] = b; v[o + 15] = a;
    v[o + 16] = cx; v[o + 17] = cy; v[o + 18] = u0; v[o + 19] = v1; v[o + 20] = r; v[o + 21] = g; v[o + 22] = b; v[o + 23] = a;
    v[o + 24] = bx; v[o + 25] = by; v[o + 26] = u1; v[o + 27] = v0; v[o + 28] = r; v[o + 29] = g; v[o + 30] = b; v[o + 31] = a;
    v[o + 32] = dx; v[o + 33] = dy; v[o + 34] = u1; v[o + 35] = v1; v[o + 36] = r; v[o + 37] = g; v[o + 38] = b; v[o + 39] = a;
    v[o + 40] = cx; v[o + 41] = cy; v[o + 42] = u0; v[o + 43] = v1; v[o + 44] = r; v[o + 45] = g; v[o + 46] = b; v[o + 47] = a;
    this.n++;
  };
  Core.prototype.setScissor = function (sc) {
    var gl = this.gl; this.cur.sc = sc;
    if (!sc) { gl.disable(gl.SCISSOR_TEST); return; }
    var tg = this.target, H = tg && tg.fbo ? tg.h : this.canvas.height;
    gl.enable(gl.SCISSOR_TEST);
    if (tg && tg.fbo) gl.scissor(sc[0], sc[1], sc[2] - sc[0], sc[3] - sc[1]); else gl.scissor(sc[0], H - sc[3], sc[2] - sc[0], sc[3] - sc[1]);
  };
  Core.prototype.flush = function () {
    if (!this.n) return;
    var gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vb, 0, this.n * 48);
    gl.drawArrays(gl.TRIANGLES, 0, this.n * 6); GL.stats.batches++; GL.stats.quads += this.n; this.n = 0;
  };

  // an off-screen picture the night mask is drawn on: looks enough like a canvas (width, height) for render.js
  function Surf(core) { this.core = core; this._w = 2; this._h = 2; this.e = null; this.fbo = null; this.dirty = true; this.w = 2; this.h = 2; }
  Object.defineProperty(Surf.prototype, 'width', { get: function () { return this._w; }, set: function (v) { v = Math.max(1, v | 0); if (v !== this._w) { this._w = v; this.dirty = true; } } });
  Object.defineProperty(Surf.prototype, 'height', { get: function () { return this._h; }, set: function (v) { v = Math.max(1, v | 0); if (v !== this._h) { this._h = v; this.dirty = true; } } });
  Surf.prototype.ready = function () {
    var gl = this.core.gl;
    if (!this.dirty && this.fbo) return this;
    if (this.e) gl.deleteTexture(this.e.t); if (this.fbo) gl.deleteFramebuffer(this.fbo);
    this.w = this._w; this.h = this._h; this.e = this.core.mkTex(this.w, this.h);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.w, this.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.e.t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.dirty = false; this.core.cur.tex = null; this.core.cur.tgt = undefined; this.core.target = undefined;
    return this;
  };

  // ---------- the stand-in for CanvasRenderingContext2D ----------
  function Ctx(core, getTarget, sizeOf) {
    this.core = core; this.getTarget = getTarget; this.sizeOf = sizeOf; // target: a Surf, or null for the screen
    this.m = [1, 0, 0, 1, 0, 0]; this.stack = []; this.alpha = 1; this.comp = 'source-over'; this.blend = 0;
    this.fs = '#000'; this.ss = '#000'; this.lw = 1; this.sb = 0; this.cap = 'butt'; this.join = 'miter'; this.dash = []; this.fnt = '10px sans-serif'; this.ta = 'start'; this.tb = 'alphabetic';
    this.sc2 = null; this.scratch = null; this.sx = null; this.sdirty = 0; this.dr = null; this.vcomp = 0;
    this.ldo = 0; this.path = []; this.pk = 0; this.pbox = null; this.pcirc = null; this.clip_ = null; this.rectPath = null;
  }
  var P = Ctx.prototype;
  P.rectClipOnly = true; // clip() here only cuts to a single upright rectangle; drawing code that wants more asks this
  P.tgt = function () { var t = this.getTarget(); if (t && t.ready) t.ready(); return t; };
  P.dims = function () { var t = this.getTarget(); return t ? [t._w || t.w, t._h || t.h] : [this.core.canvas.width, this.core.canvas.height]; };
    // ----- state -----
  P.save = function () { this.scr(); this.stack.push({ m: this.m, alpha: this.alpha, comp: this.comp, fs: this.fs, ss: this.ss, lw: this.lw, sb: this.sb, cap: this.cap, join: this.join, dash: this.dash, font: this.fnt, ta: this.ta, tb: this.tb, clip: this.clip_, ldo: this.ldo }); this.sx.save(); };
  P.restore = function () {
    var s = this.stack.pop(); if (!s) return;
    if (s.clip !== this.clip_) this.vflush(); // a clip opened inside only ever covered what was drawn under it
    this.m = s.m; this.alpha = s.alpha; this.comp = s.comp; this.blend = BLEND[s.comp] || 0; this.fs = s.fs; this.ss = s.ss; this.lw = s.lw; this.sb = s.sb; this.cap = s.cap; this.join = s.join; this.dash = s.dash; this.fnt = s.font; this.ta = s.ta; this.tb = s.tb; this.clip_ = s.clip; this.ldo = s.ldo;
    if (this.sx) { this.sx.restore(); this.sdirty = 0xffff; }
  };
  P.setTransform = function (a, b, c, d, e, f) { this.m = [a, b, c, d, e, f]; this.sdirty |= 1; };
  P.translate = function (x, y) { var m = this.m; this.m = [m[0], m[1], m[2], m[3], m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; this.sdirty |= 1; };
  P.scale = function (x, y) { var m = this.m; this.m = [m[0] * x, m[1] * x, m[2] * y, m[3] * y, m[4], m[5]]; this.sdirty |= 1; };
  P.rotate = function (r) { var m = this.m, c = Math.cos(r), s = Math.sin(r); this.m = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[4], m[5]]; this.sdirty |= 1; };
  function def(name, key, bit, fn) { Object.defineProperty(P, name, { get: function () { return this[key]; }, set: function (v) { this[key] = v; this.sdirty |= bit; if (fn) fn.call(this, v); } }); }
  def('globalAlpha', 'alpha', 2); def('fillStyle', 'fs', 4); def('strokeStyle', 'ss', 8); def('lineWidth', 'lw', 16); def('lineCap', 'cap', 32); def('lineJoin', 'join', 64);
  def('font', 'fnt', 128); def('textAlign', 'ta', 256); def('textBaseline', 'tb', 512); def('shadowBlur', 'sb', 1024); def('lineDashOffset', 'ldo', 8192);
  Object.defineProperty(P, 'shadowColor', { get: function () { return this._sc || 'rgba(0,0,0,0)'; }, set: function (v) { this._sc = v; this.sdirty |= 2048; } });
  Object.defineProperty(P, 'globalCompositeOperation', { get: function () { return this.comp; }, set: function (v) { if (v !== this.comp) { this.comp = v; this.blend = BLEND[v] != null ? BLEND[v] : 0; } } });
  P.setLineDash = function (a) { this.dash = a || []; this.sdirty |= 4096; };
  P.scr = function () { // the scratch canvas for what is not a picture, brought up to date with the state
    var d = this.dims();
    if (!this.scratch) { this.scratch = document.createElement('canvas'); this.scratch.width = this.scratch.height = 1; this.sx = this.scratch.getContext('2d'); this.sx.lineJoin = 'round'; this.sdirty = 0xffff; }
    if (this.scratch.width !== d[0] || this.scratch.height !== d[1]) { this.scratch.width = d[0]; this.scratch.height = d[1]; this.sx.lineJoin = 'round'; this.sdirty = 0xffff; this.dr = null; }
    var s = this.sx, q = this.sdirty;
    if (q) {
      if (q & 1) s.setTransform(this.m[0], this.m[1], this.m[2], this.m[3], this.m[4], this.m[5]);
      if (q & 2) s.globalAlpha = this.alpha;
      if (q & 4) s.fillStyle = this.fs; if (q & 8) s.strokeStyle = this.ss; if (q & 16) s.lineWidth = this.lw; if (q & 32) s.lineCap = this.cap; if (q & 64) s.lineJoin = this.join;
      if (q & 128) s.font = this.fnt; if (q & 256) s.textAlign = this.ta; if (q & 512) s.textBaseline = this.tb; if (q & 1024) s.shadowBlur = this.sb;
      if (q & 2048) s.shadowColor = this._sc || 'rgba(0,0,0,0)'; if (q & 4096) s.setLineDash(this.dash); if (q & 8192) s.lineDashOffset = this.ldo;
      this.sdirty = 0;
    }
    return s;
  };
  // ----- gradients and text measuring live on the scratch canvas -----
  P.createRadialGradient = function (a, b, c, d, e, f) { return this.scr().createRadialGradient(a, b, c, d, e, f); };
  P.createLinearGradient = function (a, b, c, d) { return this.scr().createLinearGradient(a, b, c, d); };
  P.measureText = function (t) { return this.scr().measureText(t); };
  P.getImageData = function () { this.core.flush(); this.core.gl.finish(); return { data: [0, 0, 0, 0] }; };
  // ----- the dirty box of what the scratch canvas holds (device pixels) -----
  P.grow = function (x0, y0, x1, y1) { var r = this.dr; if (!r) this.dr = [x0, y0, x1, y1]; else { if (x0 < r[0]) r[0] = x0; if (y0 < r[1]) r[1] = y0; if (x1 > r[2]) r[2] = x1; if (y1 > r[3]) r[3] = y1; } };
  P.vflush = function () {
    var r = this.dr; if (!r) return; this.dr = null;
    var d = this.dims(), x0 = Math.max(0, Math.floor(r[0])), y0 = Math.max(0, Math.floor(r[1])), x1 = Math.min(d[0], Math.ceil(r[2])), y1 = Math.min(d[1], Math.ceil(r[3])), w = x1 - x0, h = y1 - y0;
    var core = this.core, gl = core.gl, st = core.stage;
    if (w > 0 && h > 0) {
      core.flush(); GL.stats.vec++;
      if (st.width !== w || st.height !== h) { st.width = w; st.height = h; } else st.getContext('2d').clearRect(0, 0, w, h);
      st.getContext('2d').drawImage(this.scratch, x0, y0, w, h, 0, 0, w, h);
      var e = core.upload(st, true, true);
      var tg = this.tgt(); core.bindTarget(tg);
      core.setBlend(this.vcomp); core.setScissor(null);
      core.quad(e, this.vcomp, tg, null, x0, y0, x1, y0, x0, y1, 0, 0, 1, 1, 1, 1, 1, 1); core.flush();
      var s = this.sx; s.save(); s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(x0 - 1, y0 - 1, w + 2, h + 2); s.restore(); // (clearRect honours a clip: the clip only ever covered what was drawn)
    }
  };
  // a vector op is about to paint on the scratch canvas: keep it in the right blend segment
  P.vstart = function () { if (this.dr && this.vcomp !== this.blend) this.vflush(); this.vcomp = this.blend; };
  // ----- pictures -----
  P.pre = function () { var tg = this.tgt(); if (this.dr) this.vflush(); this.core.bindTarget(tg); return tg; };
  P.drawImage = function (img, x, y, w, h) {
    if (!img.width || !img.height) return;
    this.pre(); var e = img instanceof Surf ? img.ready().e : this.core.upload(img);
    if (w === undefined) { w = img.width; h = img.height; }
    var a = this.alpha; this.emit(e, x, y, x + w, y + h, 0, 0, 1, 1, a, a, a, a);
  };
  P.emit = function (e, x0, y0, x1, y1, u0, v0, u1, v1, r, g, b, a) {
    var m = this.m, core = this.core, tg = this.getTarget();
    core.quad(e, this.blend, tg, this.clip_ && this.clip_.rect, m[0] * x0 + m[2] * y0 + m[4], m[1] * x0 + m[3] * y0 + m[5], m[0] * x1 + m[2] * y0 + m[4], m[1] * x1 + m[3] * y0 + m[5], m[0] * x0 + m[2] * y1 + m[4], m[1] * x0 + m[3] * y1 + m[5], u0, v0, u1, v1, r, g, b, a);
  };
  P.solid = function (x0, y0, x1, y1, col) { var a = col[3] * this.alpha; this.emit(this.core.white, x0, y0, x1, y1, 0, 0, 1, 1, col[0] * a, col[1] * a, col[2] * a, a); };
  P.clearRect = function (x, y, w, h) {
    var d = this.dims(), tg = this.pre(), m = this.m;
    if (m[0] === 1 && m[3] === 1 && !m[1] && !m[2] && !m[4] && !m[5] && x <= 0 && y <= 0 && w >= d[0] && h >= d[1]) { this.core.flush(); var gl = this.core.gl; gl.disable(gl.SCISSOR_TEST); this.core.cur.sc = null; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    var sb = this.blend, sa = this.alpha, sf = this.fs; this.blend = 2; this.alpha = 1; this.solid(x, y, x + w, y + h, [0, 0, 0, 1]); this.blend = sb; this.alpha = sa; this.fs = sf;
  };
  P.fillRect = function (x, y, w, h) {
    if (typeof this.fs === 'string') { this.pre(); this.solid(x, y, x + w, y + h, parseColor(this.fs)); return; }
    this.vstart(); var s = this.scr(); s.fillRect(x, y, w, h); this.growRect(x, y, w, h, 0);
  };
  P.growRect = function (x, y, w, h, pad) {
    var m = this.m, xs = [x, x + w, x, x + w], ys = [y, y, y + h, y + h], x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (var i = 0; i < 4; i++) { var px = m[0] * xs[i] + m[2] * ys[i] + m[4], py = m[1] * xs[i] + m[3] * ys[i] + m[5]; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
    pad += this.sb ? this.sb * 2 + 4 : 2; this.grow(x0 - pad, y0 - pad, x1 + pad, y1 + pad);
  };
  // ----- paths: recorded, painted on the scratch canvas only when needed; a lone circle is a picture -----
  P.beginPath = function () { this.path.length = 0; this.pk = 0; this.pbox = null; this.pcirc = null; this.rectPath = null; };
  P.addPt = function (x, y) { var m = this.m, px = m[0] * x + m[2] * y + m[4], py = m[1] * x + m[3] * y + m[5], b = this.pbox; if (!b) this.pbox = [px, py, px, py]; else { if (px < b[0]) b[0] = px; if (px > b[2]) b[2] = px; if (py < b[1]) b[1] = py; if (py > b[3]) b[3] = py; } };
  P.addCirc = function (x, y, rx, ry) { var m = this.m, px = m[0] * x + m[2] * y + m[4], py = m[1] * x + m[3] * y + m[5], r = Math.max(rx, ry) * Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])), b = this.pbox; if (!b) this.pbox = [px - r, py - r, px + r, py + r]; else { b[0] = Math.min(b[0], px - r); b[1] = Math.min(b[1], py - r); b[2] = Math.max(b[2], px + r); b[3] = Math.max(b[3], py + r); } };
  P.rec = function (op, a) { this.path.push(op, a, this.m); this.pcirc = null; if (op !== 4) this.pk = 2; this.rectPath = null; };
  P.moveTo = function (x, y) { this.addPt(x, y); this.rec(0, [x, y]); };
  P.lineTo = function (x, y) { this.addPt(x, y); this.rec(1, [x, y]); };
  P.closePath = function () { this.rec(5, []); };
  P.quadraticCurveTo = function (a, b, c, d) { this.addPt(a, b); this.addPt(c, d); this.rec(6, [a, b, c, d]); };
  P.bezierCurveTo = function (a, b, c, d, e, f) { this.addPt(a, b); this.addPt(c, d); this.addPt(e, f); this.rec(9, [a, b, c, d, e, f]); };
  P.arcTo = function (a, b, c, d, r) { this.addPt(a, b); this.addPt(c, d); this.rec(7, [a, b, c, d, r]); };
  P.rect = function (x, y, w, h) { var first = !this.path.length; this.addPt(x, y); this.addPt(x + w, y + h); this.path.push(8, [x, y, w, h], this.m); this.pcirc = null; this.pk = 2; this.rectPath = first ? [x, y, w, h, this.m] : null; };
  P.arc = function (x, y, r, a0, a1, ccw) {
    var first = !this.path.length; this.addCirc(x, y, r, r); this.path.push(2, [x, y, r, a0, a1, ccw], this.m); this.rectPath = null;
    if (first && Math.abs(a1 - a0) >= 6.28) { this.pcirc = [x, y, r, r, 0, this.m]; } else this.pcirc = null;
    this.pk = 2;
  };
  P.ellipse = function (x, y, rx, ry, rot, a0, a1, ccw) {
    var first = !this.path.length; this.addCirc(x, y, rx, ry); this.path.push(3, [x, y, rx, ry, rot, a0, a1, ccw], this.m); this.rectPath = null;
    if (first && Math.abs(a1 - a0) >= 6.28) this.pcirc = [x, y, rx, ry, rot, this.m]; else this.pcirc = null;
    this.pk = 2;
  };
  P.replay = function (s) {
    var p = this.path, last = null; s.beginPath();
    for (var i = 0; i < p.length; i += 3) {
      var op = p[i], a = p[i + 1], m = p[i + 2];
      if (m !== last) { s.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); last = m; }
      switch (op) { case 0: s.moveTo(a[0], a[1]); break; case 1: s.lineTo(a[0], a[1]); break; case 2: s.arc(a[0], a[1], a[2], a[3], a[4], a[5]); break; case 3: s.ellipse(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7]); break;
        case 5: s.closePath(); break; case 6: s.quadraticCurveTo(a[0], a[1], a[2], a[3]); break; case 7: s.arcTo(a[0], a[1], a[2], a[3], a[4]); break; case 9: s.bezierCurveTo(a[0], a[1], a[2], a[3], a[4], a[5]); break; case 8: s.rect(a[0], a[1], a[2], a[3]); break; }
    }
    if (last !== this.m) s.setTransform(this.m[0], this.m[1], this.m[2], this.m[3], this.m[4], this.m[5]);
  };
  P.fill = function () {
    var c = this.pcirc;
    if (c && typeof this.fs === 'string' && !this.sb) { // one filled circle or ellipse: a stretched, turned picture of a disc
      this.pre(); var col = parseColor(this.fs), a = col[3] * this.alpha, m = this.m, cm = c[5], core = this.core, cs = Math.cos(c[4]), sn = Math.sin(c[4]), tg = this.getTarget();
      var rx = c[2], ry = c[3], X = function (px, py) { var qx = c[0] + px * cs - py * sn, qy = c[1] + px * sn + py * cs; return [cm[0] * qx + cm[2] * qy + cm[4], cm[1] * qx + cm[3] * qy + cm[5]]; };
      var A = X(-rx, -ry), B = X(rx, -ry), C = X(-rx, ry); // the disc fills 62 of its 64 pixels
      var ex = (B[0] - A[0]) / 62, ey = (B[1] - A[1]) / 62, fx = (C[0] - A[0]) / 62, fy = (C[1] - A[1]) / 62;
      core.quad(core.disc, this.blend, tg, this.clip_ && this.clip_.rect, A[0] - ex - fx, A[1] - ey - fy, B[0] + ex - fx, B[1] + ey - fy, C[0] - ex + fx, C[1] - ey + fy, 0, 0, 1, 1, col[0] * a, col[1] * a, col[2] * a, a);
      return;
    }
    this.vstart(); var s = this.scr(); this.replay(s); s.fill(); this.growPath(0);
  };
  P.stroke = function () { this.vstart(); var s = this.scr(); this.replay(s); s.stroke(); this.growPath(this.lw * Math.max(Math.hypot(this.m[0], this.m[1]), Math.hypot(this.m[2], this.m[3])) * 0.75); };
  P.growPath = function (pad) { var b = this.pbox; if (!b) return; pad += this.sb ? this.sb * 2 + 4 : 2; this.grow(b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad); };
  P.clip = function () {
    this.vflush(); var r = this.rectPath, cur = this.clip_ ? this.clip_.rect : null;
    this.scr(); this.replay(this.sx); this.sx.clip(); this.sdirty |= 1; // the scratch canvas keeps the exact clip
    var m = r && r[4]; if (r && m[1] === 0 && m[2] === 0 && m[0] > 0 && m[3] > 0) {
      var x0 = Math.round(m[0] * r[0] + m[4]), y0 = Math.round(m[3] * r[1] + m[5]), x1 = Math.round(m[0] * (r[0] + r[2]) + m[4]), y1 = Math.round(m[3] * (r[1] + r[3]) + m[5]);
      if (cur) { x0 = Math.max(x0, cur[0]); y0 = Math.max(y0, cur[1]); x1 = Math.min(x1, cur[2]); y1 = Math.min(y1, cur[3]); }
      this.clip_ = { rect: [x0, y0, Math.max(x0, x1), Math.max(y0, y1)] };
    } else this.clip_ = this.clip_ || { rect: null };
  };
  P.fillText = function (t, x, y) { this.vstart(); var s = this.scr(); s.fillText(t, x, y); this.growText(t, x, y); };
  P.strokeText = function (t, x, y) { this.vstart(); var s = this.scr(); s.strokeText(t, x, y); this.growText(t, x, y); };
  P.growText = function (t, x, y) { var w = this.sx.measureText(t).width, sz = parseFloat(this.fnt) || 16, x0 = this.ta === 'center' ? x - w / 2 : this.ta === 'right' || this.ta === 'end' ? x - w : x; this.growRect(x0 - 4, y - sz * 1.2, w + 8, sz * 2.2, this.lw * 2); };

  // ---------- the backend render.js talks to ----------
  var core = null, screenCtx = null, nightCtx = null, nightSurf = null, canvas = null, fxState = null;

  GL.available = function () {
    if (GL.supported === null) { try { var c = document.createElement('canvas'); GL.supported = !!c.getContext('webgl2'); } catch (e) { GL.supported = false; } }
    return GL.supported;
  };
  // make (once) the GL canvas and its two contexts: the screen and the night mask
  GL.create = function (cv) {
    canvas = cv; core = new Core(cv);
    screenCtx = new Ctx(core, function () { return fxState && fxState.fbo ? fxState : null; }, null);
    nightSurf = new Surf(core);
    nightCtx = new Ctx(core, function () { return nightSurf; }, null);
    GL.ctx = screenCtx; GL.nctx = nightCtx; GL.night = nightSurf; GL.core = core;
    return GL;
  };
  GL.alive = function () { return !!core && !core.lost; };
  // ---- the finishing pass ----
  function mkFx() {
    var gl = core.gl;
    fxState = { fbo: null, w: 0, h: 0, e: null, bloom: [], passes: null };
    var q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    fxState.q = q; fxState.vao = gl.createVertexArray(); gl.bindVertexArray(fxState.vao); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    fxState.pMist = prog(gl, VS_Q, FS_MIST, ['a_pos']); fxState.pBright = prog(gl, VS_Q, FS_BRIGHT, ['a_pos']); fxState.pBlur = prog(gl, VS_Q, FS_BLUR, ['a_pos']); fxState.pFin = prog(gl, VS_Q, FS_FIN, ['a_pos']);
  }
  function target(w, h, filter) {
    var gl = core.gl, e = core.mkTex(w, h); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, e.t, 0);
    return { e: e, fbo: f, w: w, h: h };
  }
  function freeT(t) { if (t) { core.gl.deleteTexture(t.e.t); core.gl.deleteFramebuffer(t.fbo); } }
  GL.size = function (w, h) { // the picture's size in device pixels
    if (!core) return;
    canvas.width = w; canvas.height = h;
    if (fxState && fxState.fbo) { freeT(fxState.sceneT); freeT(fxState.b0); freeT(fxState.b1); freeT(fxState.m0); fxState.fbo = null; }
  };
  var fxOn = false;
  GL.useFx = function (on) { fxOn = !!on; if (!on && fxState && fxState.fbo) { freeT(fxState.sceneT); freeT(fxState.b0); freeT(fxState.b1); freeT(fxState.m0); fxState.fbo = null; } };
  function ensureFx() {
    if (!fxState) mkFx();
    if (!fxState.fbo) {
      var w = canvas.width, h = canvas.height, bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2), t = target(w, h);
      fxState.sceneT = t; fxState.fbo = t.fbo; fxState.w = w; fxState.h = h; fxState.e = t.e; fxState.b0 = target(bw, bh); fxState.b1 = target(bw, bh); fxState.m0 = target(Math.max(2, w >> 3), Math.max(2, h >> 3));
      core.cur.tex = null; core.target = undefined; core.cur.tgt = undefined;
    }
  }
  GL.begin = function (time) {
    var gl = core.gl;
    if (fxOn) ensureFx(); GL.time = time; GL.stats.quads = GL.stats.batches = GL.stats.vec = GL.stats.uploads = 0;
    core.begin(); fxOn ? 0 : 0;
  };
  GL.end = function (L) {
    screenCtx.vflush(); nightCtx.vflush(); core.flush();
    var gl = core.gl;
    if (fxOn && fxState && fxState.fbo) {
      var f = fxState, w = f.w, h = f.h;
      gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(f.vao); gl.bindBuffer(gl.ARRAY_BUFFER, f.q);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      // bright parts of the picture, then blurred twice (a quarter of the size is plenty for glow)
      gl.useProgram(f.pBright.p); gl.uniform1i(f.pBright.u.u_tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, f.b0.fbo); gl.viewport(0, 0, f.b0.w, f.b0.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, f.e.t); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.useProgram(f.pBlur.p); gl.uniform1i(f.pBlur.u.u_tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.b1.fbo); gl.bindTexture(gl.TEXTURE_2D, f.b0.e.t); gl.uniform2f(f.pBlur.u.u_dir, 1.6 / f.b0.w, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.b0.fbo); gl.bindTexture(gl.TEXTURE_2D, f.b1.e.t); gl.uniform2f(f.pBlur.u.u_dir, 0, 1.6 / f.b0.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      var d = (L && L.dpr) || 1, sp = (L && L.spare) || 0, mk = f.pMist, mist = GL.mist != null ? GL.mist : 0.55;
      gl.useProgram(mk.p); gl.bindFramebuffer(gl.FRAMEBUFFER, f.m0.fbo); gl.viewport(0, 0, f.m0.w, f.m0.h);
      gl.uniform1i(mk.u.u_mask, 0); gl.bindTexture(gl.TEXTURE_2D, nightSurf.ready().e.t); // the mask covers the screen plus `spare` css px all round
      gl.uniform1f(mk.u.u_time, GL.time || 0); gl.uniform2f(mk.u.u_px, w, h); gl.uniform4f(mk.u.u_maskMap, sp * d, sp * d, 1 / ((L.sw + 2 * sp) * d), 1 / ((L.sh + 2 * sp) * d)); gl.uniform1f(mk.u.u_mist, mist);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
      var p = f.pFin; gl.useProgram(p.p);
      gl.uniform1i(p.u.u_scene, 0); gl.uniform1i(p.u.u_bloom, 1); gl.uniform1i(p.u.u_mistT, 2);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, f.e.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, f.b0.e.t);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, f.m0.e.t);
      gl.uniform1f(p.u.u_bloomK, GL.bloom != null ? GL.bloom : 0.55);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
      gl.bindVertexArray(core.vao); gl.useProgram(core.main.p); core.cur.tex = null; core.cur.blend = -1; core.target = undefined; core.cur.tgt = undefined;
    }
  };
  GL.sweep = function () { if (core) { core.sweep(); core.reset(); } };
  root.LCGL = GL;
})(window);
