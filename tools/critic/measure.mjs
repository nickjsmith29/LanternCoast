// What layout-check and demo-check measure in the page: one picture of where every line and button is, and the
// contrast of every line against the pixels behind it. Both functions run in the browser (page.evaluate).
export function measure(notch) {
  const W = innerWidth, H = innerHeight, out = [];
  const name = (e) => (e.id ? '#' + e.id : e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/)[0] : e.tagName.toLowerCase());
  const short = (t) => t.replace(/\s+/g, ' ').trim().slice(0, 50);
  const overlay = document.getElementById('sheet') || document.querySelector('#overlay.show'); // a card over the map sits in a sheet: the map behind it is out of reach
  const rootEl = overlay || document.getElementById('app');
  const shown = (e) => { for (let q = e; q && q !== document.body; q = q.parentElement) { const s = getComputedStyle(q); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.15) return false; } return true; };
  const scroller = (e) => { for (let q = e.parentElement; q && q !== rootEl; q = q.parentElement) { const s = getComputedStyle(q); if (/(auto|scroll)/.test(s.overflowY + s.overflowX) && (q.scrollHeight > q.clientHeight + 1 || q.scrollWidth > q.clientWidth + 1)) { const b = q.getBoundingClientRect(); if (b.top >= -1 && b.bottom <= H + 1 && b.left >= -1 && b.right <= W + 1) return q; } } return null; };
  // the Village's lighthouse panel is opaque and lies over the scene: what has its middle under it is not on show
  const over = document.querySelector('#overlay.show .vg.panel .vg-panel');
  const under = (e, x, y) => { if (!over || over.contains(e)) return false; const b = over.getBoundingClientRect(); return x > b.left && x < b.right && y > b.top && y < b.bottom; };
  // every line of text that is on show
  const texts = [];
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || !el || el.closest('svg') || !shown(el)) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter((q) => q.width > 1 && q.height > 1);
    let hiddenAway = false; for (let p = el; p && p !== rootEl; p = p.parentElement) { const st = getComputedStyle(p), b = p.getBoundingClientRect(); if (/(hidden|clip)/.test(st.overflow) && (b.width < 4 || b.height < 4)) hiddenAway = true; }
    if (rects.some((q) => under(el, (q.left + q.right) / 2, (q.top + q.bottom) / 2))) continue;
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
  // a button's words must sit inside its drawn face, clear of the rim: "cut off" above lets a label run 3 px past it,
  // which is how "Unlock" sat over both edges of its gold button
  for (const b of rootEl.querySelectorAll('button, [role="button"]')) {
    if (!shown(b) || scroller(b)) continue;
    const s = getComputedStyle(b), box = b.getBoundingClientRect();
    if (!(s.backgroundImage !== 'none' || !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0) || box.width < 2) continue;
    const zoom = box.width / b.offsetWidth || 1;
    const lo = box.left + (parseFloat(s.borderLeftWidth) + 2) * zoom, hi = box.right - (parseFloat(s.borderRightWidth) + 2) * zoom;
    const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!n.textContent.trim() || el.closest('svg') || !shown(el)) continue;
      let own = false; for (let p = el; p !== b; p = p.parentElement) if (getComputedStyle(p).position === 'absolute') own = true; // a badge or plate hung on the button
      if (own) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      const q = [...r.getClientRects()].filter((q) => q.width > 1);
      if (q.some((q) => q.left < lo - 0.5 || q.right > hi + 0.5)) { out.push(['label too wide', '"' + short(n.textContent) + '" is wider than its button ' + name(b) + ' (' + Math.round(Math.max(...q.map((q) => q.width))) + ' px of words in ' + Math.round(box.width) + ' px)']); break; }
    }
  }
  for (const b of buttons) {
    const r = b.getBoundingClientRect(), label = short(b.getAttribute('aria-label') || b.innerText || name(b)) || name(b);
    if (scroller(b) || under(b, r.left + r.width / 2, r.top + r.height / 2)) continue;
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
  // no words are dropped: not by an ellipsis (above) and not by a line clamp
  for (const e of rootEl.querySelectorAll('*')) {
    const s = getComputedStyle(e);
    if (s.webkitLineClamp !== 'none' && shown(e) && e.clientHeight > 0 && e.scrollHeight > e.clientHeight + 1) out.push(['cut off', '"' + short(e.textContent) + '" is shortened after ' + s.webkitLineClamp + ' lines']);
  }
  // whatever is drawn like a button takes a tap in the middle of what is drawn: a bordered, rounded, filled shape with
  // words or a picture is either inside a button that the tap reaches, or one of the read-outs named here
  const READOUT = ['.chip', '.vg-chip', '.modal.lo .pvi', '#pv', '#pv *', '#res', '#res *', '#bubble', '#bubble *', '.pill', '.pill *', '.modal', '#tp', '#rules', '#boot *', '.ns .streak', '.vp-h', '.rv-quote', '.rv-tag', '.reveal', '.stats', '.stats *', '.log *:not(.lc):not(.lc *)', '#ns-card', '#ns-msg', '.vg-card', '.vg-panel', '.vc-art', '.vg-pip', '#tinfo', '#tinfo *', '.rt', '.rt *', '.rp', '.rp *', '.nw', '.dot'];
  const solid = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return false; const v = m[1].split(','); return v.length < 4 || +v[3] > 0.5; };
  for (const e of rootEl.querySelectorAll('*')) {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (r.height < 16 || r.height > 70 || r.width < 16 || r.width > 260 || e.closest('svg')) continue;
    if (!['Top', 'Right', 'Bottom', 'Left'].every((d) => parseFloat(s['border' + d + 'Width']) >= 1 && s['border' + d + 'Style'] === 'solid' && solid(s['border' + d + 'Color']))) continue;
    if (parseFloat(s.borderTopLeftRadius) < 6 || !(s.backgroundImage !== 'none' || solid(s.backgroundColor)) || !shown(e) || scroller(e)) continue;
    if (!e.textContent.trim() && !e.querySelector('img')) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx < 0 || cy < 0 || cx > W || cy > H || under(e, cx, cy)) continue;
    const own = e.closest('button, [role="button"], a[href], label, input, textarea');
    if (own) {
      if (own.disabled || own.matches('[aria-disabled="true"]')) continue;
      const h = document.elementFromPoint(cx, cy);
      if (!h || !own.contains(h)) out.push(['dead button', '"' + short(e.textContent || name(e)) + '" (' + name(e) + ') looks like part of a button and a tap on it does nothing']);
    } else if (!READOUT.some((q) => e.matches(q))) out.push(['dead button', '"' + short(e.textContent || name(e)) + '" (' + name(e) + ') is drawn like a button and is not one']);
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
export function contrast([png, lines]) {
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
