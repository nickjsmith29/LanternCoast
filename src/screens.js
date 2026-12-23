/* Lantern Coast - campaign screens: night select (painted coast maps), unlock reveal card, Keeper's Log. */
(function (root) {
  'use strict';
  var LC = root.LC, LCS = root.LCS, LCA = root.LCA, UI = root.LCUI, Camp = UI.camp, App = root.App, Story = root.LCStory;
  function $(id) { return document.getElementById(id); }
  var ic = UI.ic;

  // ---- what each night reward is, as the player reads it ----
  function rewardInfo(rw) {
    switch (rw.kind) {
      case 'tower':
        var def = LC.TOWER_DEFS[rw.id];
        return { art: 'tower-' + rw.id, name: def.name, line: def.blurb + '.', tag: 'New tower', short: def.name };
      case 'lens':
        return { art: 'ui-stormbell', name: 'Storm Bell', line: 'Ring it to stun all the fog, reveal what\'s hiding and relight any towers that went dark. It takes a while to recharge.', tag: 'New ability', short: 'Storm Bell' };
      case 'mode':
        return { art: 'ui-daily', name: 'Daily and Weekly Tide', line: 'A new challenge every day with two twists, and a bigger one every week with three. Share your score with friends.', tag: 'New modes', short: 'Tide modes' };
      case 'pearls':
        return { art: null, name: '+' + rw.n + ' pearls', line: 'Pearls have washed ashore. Spend them in the village on upgrades you keep.', tag: 'Reward', short: '+' + rw.n + ' pearls' };
      case 'lamp':
        return { art: 'ui-moonlamp', name: 'Moonlight Lamp', line: 'Your lighthouse now shines silver-blue. It\'s just for looks, and it\'s yours to keep.', tag: 'New look', short: 'Moonlight lamp' };
      case 'node':
        return { art: 'lens-' + (rw.id === 'k_bell' ? 'bell' : 'lens'), name: LC.KEEPER_TREE.filter(function (k) { return k.id === rw.id; })[0].name, line: 'Here\'s a free upgrade. ' + (rw.id === 'k_bell' ? 'Your Storm Bell now recharges in 35 seconds, for good.' : LC.KEEPER_TREE.filter(function (k) { return k.id === rw.id; })[0].desc + ', and it\'s yours for good.'), tag: 'Keeper upgrade', short: 'Keeper upgrade' };
      case 'storm':
        return { art: 'ui-storm', name: 'Storm Tide', line: 'The Long Night again, but the fog is faster and gets tougher toward the end. For keepers who want a real fight.', tag: 'New mode', short: 'Storm Tide' };
    }
    return { art: null, name: '?', line: '', tag: '', short: '?' };
  }
  UI.rewardInfo = rewardInfo;
  function artHtml(info, cls) {
    return info.art ? ic(info.art, cls) : ic('ui-pearl', 'pearl big ' + (cls || ''));
  }
  // ---------- night select: three painted coasts, one per screen, with a lantern on the road for every night ----------
  var LOCK = '<svg class="lk" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" fill="#FFD98A" stroke="#0A1226" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#FFD98A" stroke-width="2.5"/></svg>';
  var STAR = 'M12 2.5l2.9 6 6.6.8-4.8 4.6 1.2 6.5L12 17.2 6.1 20.4l1.2-6.5L2.5 9.3l6.6-.8z';
  function miniStars(n) {
    var h = '';
    for (var i = 1; i <= 3; i++) h += '<svg viewBox="0 0 24 24"><path d="' + STAR + '" fill="' + (i <= n ? '#FFD25A' : '#1b2747') + '" stroke="#0A1226" stroke-width="2.6" stroke-linejoin="round"/></svg>';
    return '<span class="ms">' + h + '</span>';
  }
  var STAR1 = '<svg class="st1" viewBox="0 0 24 24"><path d="' + STAR + '" fill="#FFD25A" stroke="#0A1226" stroke-width="2" stroke-linejoin="round"/></svg>';

  // Each coast is a 22x10 map drawn for this screen (D deep, W water, S sand, I ice, R rock, G wooded grass, M open meadow).
  // Everything on it is placed in the map's own columns and rows: `at` are the lanterns, `from` and `to` where the road comes in and leaves.
  var COASTS = [
    { map: 'harbor', first: 1, rows: [
      'DDDDDDDDDDDDDDDDDDDDDD',
      'DWWWWWWWWWWWDDDWWWWWWW',
      'WWSSSWWWSSSSSWWWWWRSSW',
      'SSGGSSWSSGGGSSWWWSSGGS',
      'GGGMGGSGGGMGGGSWSSGGGG',
      'GGMMGGGGMMMMGGSSSGGMMG',
      'GMMGGMMGGMMGGMMGGMMGGG',
      'GGGGGGGGGGGGGGGGSSSGGG',
      'GGGMMGGGGGMMGGSSWWWSSG',
      'GGGGGGGGGGGGGSWWWWWWWS'],
      from: [[1.0, -0.9], [1.2, 1.2]], at: [[2.7, 2.9], [4.7, 4.3], [2.9, 6.1], [5.8, 6.4], [7.5, 4.7], [8.6, 2.6], [11.4, 2.4], [12.3, 4.5], [11.0, 5.6], [14.2, 5.6], [15.9, 4.4], [18.7, 3.3]], to: [[21, 4.2], [23, 4.0]],
      houses: [[4.9, 2.9, 'netloft'], [5.9, 5.2, 'chapel'], [10.0, 5.0, 'lamp'], [13.6, 3.3, 'seawall'], [17.4, 5.9, 'shipwright'], [1.1, 4.4, 'chapel'], [8.8, 7.5, 'netloft']],
      light: [20.0, 2.5] },
    { map: 'kelp', first: 13, rows: [
      'DDDDDDDDDDDDDDDDDDDDDD',
      'WWWWWWDDDDDDDDWWWWWWWW',
      'GGSWWWSSSWWWWSSSSSSSGG',
      'GGGSSWSGSWWWWSGGGGGGGG',
      'GGGGSWSGSWWWWSSGGGMGGS',
      'GGMGSSSGGSSSSSGGGMMGSW',
      'GGGGGGGGGGGGGGGGGMGGSW',
      'GMMGGGGGGGGGGGGGGGGGSS',
      'GGGGGGSSSSGGGGGGGGGGGG',
      'GGGGSSWWWWSSGGGGGGGGGG'],
      from: [[-1, 6.4], [0.8, 6.3]], at: [[2.9, 5.6], [3.9, 2.9], [8.0, 2.8], [8.8, 5.6], [12.0, 6.3], [13.2, 3.6], [16.2, 2.5], [18.4, 4.9]], to: [[21, 5.6], [23, 5.4]],
      houses: [[1.4, 3.4, 'netloft'], [6.3, 5.4, 'lamp'], [10.3, 4.5, 'seawall'], [15.6, 5.3, 'chapel'], [17.6, 6.9, 'shipwright']],
      light: [6.3, 4.3] },
    { map: 'ice', first: 21, rows: [
      'DDDDDDDDDDDDDDDDDDDDDD',
      'WWWWWWWWWWWDDWWWWWWWWW',
      'IIIIIIIIWWWWWIIIIIWWRW',
      'IIGGGIIWWWIIIIIIIIIWWW',
      'IIGGGIIWWIIIGGIIWIIIII',
      'IIIGIIIIWIIGGGIWWIIGGI',
      'IIIIIWWIIIIIGIIIWIGGGG',
      'GIIIIIIIIIIIIIIIIIGGGG',
      'GGGIIIIGGGIIIIIGGGGGGG',
      'GGGGGGGGGGGGGGGGGGGGGG'],
      from: [[-1, 4.0], [0.9, 3.8]], at: [[2.9, 3.0], [6.0, 2.6], [6.4, 5.4], [9.7, 6.2], [10.9, 3.5], [14.3, 2.7], [15.0, 5.7], [18.9, 4.2]], to: [],
      houses: [[2.2, 5.2, 'chapel'], [4.2, 4.0, 'netloft'], [12.6, 4.6, 'lamp'], [18.6, 6.6, 'seawall']],
      light: [20.2, 2.9] }
  ];
  var BOSS = { 12: 1, 20: 1, 28: 1 };

  function insets() {
    if (root.__lcInsets) return root.__lcInsets;
    var p = document.createElement('div');
    p.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(p);
    var cs = root.getComputedStyle(p), v = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    document.body.removeChild(p);
    return v;
  }
  // screen geometry: the safe margins, and the box the lanterns live in (clear of the title above and the buttons and card below)
  function geom() {
    var w = root.innerWidth, h = root.innerHeight, ins = insets(), o = { w: w, h: h, dpr: Math.min(2, root.devicePixelRatio || 1) };
    o.l = Math.max(10, ins.l); o.r = Math.max(10, ins.r); o.t = Math.max(8, ins.t); o.b = Math.max(9, Math.round((ins.b || 0) * 0.6));
    o.narrow = w - o.l - o.r < 600;
    var k = o.k = w >= 1000 && h >= 600 ? 1.35 : 1; // tablets and desktops: bigger lanterns and controls
    o.x0 = o.l + (o.narrow ? 68 : 76) * k; o.x1 = w - o.r - (o.narrow ? 68 : 76) * k;
    o.y0 = o.t + (o.narrow ? 70 : 76) * k;
    // the road may dip lower on the left (only the row of buttons is there) than on the right, where the card stands
    o.y1 = Math.max(o.y0 + 130, h - o.b - 102 * k);
    o.y1r = Math.max(o.y0 + 90, h - o.b - (o.narrow ? 196 : w - o.l - o.r < 760 ? 180 : 164) * k);
    o.cardX = w - o.r - Math.min(430 * k, w - o.l - o.r - (o.narrow ? 280 : 326) * k);
    o.T = Math.round(Math.max(30, Math.min(52, h / 10.2, w / 17)));
    o.key = [w, h, o.dpr, o.l, o.r, o.t, o.b].join(',');
    return o;
  }
  // piecewise-linear stretch between map units and screen px, so the road sits inside the box on any screen
  function stretch(u, px) {
    return function (v, back) {
      var a = back ? px : u, b = back ? u : px, i = 1;
      while (i < a.length - 1 && v > a[i]) i++;
      return b[i - 1] + (v - a[i - 1]) * (b[i] - b[i - 1]) / (a[i] - a[i - 1]);
    };
  }
  function frameOf(C, g) {
    var fx = stretch([-1, 2.7, 18.8, 23], [-1 / 3.7 * g.x0, g.x0, g.x1, g.w + 2 * g.T]);
    if (C.first !== 1) fx = stretch([-1, 2.9, 18.6, 23], [-g.T, g.x0, g.x1, g.w + 2 * g.T]);
    function low(x) { var t = Math.max(0, Math.min(1, (x - g.cardX + 110) / 100)); return g.y1 + (g.y1r - g.y1) * t * t * (3 - 2 * t); }
    function fy(v, x) { return stretch([0, 2.4, 6.4, 10], [0, g.y0, low(x), g.h])(v); }
    function row(y, x) { return stretch([0, 2.4, 6.4, 10], [0, g.y0, low(x), g.h])(y, true); }
    function pt(q) { var x = fx(q[0]); return { x: x, y: fy(q[1], x) }; }
    return { fx: fx, row: row, pt: pt, nodes: C.at.map(pt) };
  }
  // a smooth curve through the lead-in, every lantern and the way out (centripetal Catmull-Rom), sampled about every 5px
  function curve(P) {
    var out = [], i, k;
    function knot(a, b) { return Math.max(1e-3, Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y))); }
    for (i = 0; i < P.length - 1; i++) {
      var p1 = P[i], p2 = P[i + 1], p0 = P[i - 1] || { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y }, p3 = P[i + 2] || { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y };
      var t1 = knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3), n = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 5));
      for (k = 0; k < n; k++) {
        var t = t1 + (t2 - t1) * k / n;
        var mix = function (a, b, ta, tb) { var f = (t - ta) / (tb - ta); return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; };
        var a1 = mix(p0, p1, 0, t1), a2 = mix(p1, p2, t1, t2), a3 = mix(p2, p3, t2, t3);
        var q = mix(mix(a1, a2, 0, t2), mix(a2, a3, t1, t3), t1, t2);
        q.seg = i; out.push(q);
      }
    }
    var last = P[P.length - 1]; out.push({ x: last.x, y: last.y, seg: P.length - 2 });
    return out;
  }

  // ---------- painting ----------
  var lands = {}, shots = {}, shotSize = ''; // terrain per coast and finished pictures per coast and progress, for one screen size
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function rnd(i) { var s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function land(ci, g) {
    var key = ci + '|' + g.key; if (lands[key]) return lands[key];
    var C = COASTS[ci], F = frameOf(C, g), T = g.T, cols = Math.ceil(g.w / T), nrows = Math.ceil(g.h / T), rows = [], r, c;
    var keep = C.houses.map(F.pt).concat([F.pt(C.light)], F.nodes);
    for (r = 0; r < nrows; r++) {
      var line = '';
      for (c = 0; c < cols; c++) {
        // the map is read through a slow wobble, so its square cells never show up as ruler edges
        var x = (c + 0.5) * T, y = (r + 0.5) * T;
        var u = F.fx(x, true) + 0.45 * Math.sin(r * 1.7 + c * 0.45 + ci), v = F.row(y, x) + 0.3 * Math.sin(c * 1.25 + ci * 2) + 0.18 * Math.sin(c * 0.55 + 1);
        var ch = C.rows[Math.max(0, Math.min(9, Math.floor(v)))].charAt(Math.max(0, Math.min(21, Math.floor(u))));
        if (ch === 'W' && rnd(c * 31 + r * 7 + ci) < 0.035) ch = 'R';
        if (ch === 'M') ch = 'L'; // open ground: no trees or bushes
        if (ch === 'G' && keep.some(function (p) { return Math.abs(p.x - x) < T * 1.1 && p.y - y > -T * 1.3 && p.y - y < T * 1.2; })) ch = 'L';
        line += ch;
      }
      rows.push(line);
    }
    var P = C.from.map(F.pt).concat(F.nodes, C.to.map(F.pt)), road = curve(P);
    var cv = window.LCTerrain.paint({ map: C.map, rows: rows, route: road.map(function (q) { return { x: q.x / T, y: q.y / T }; }), T: T, dpr: g.dpr, w: g.w, h: g.h });
    return (lands[key] = { cv: cv, rows: rows, road: road, lead: C.from.length, F: F });
  }

  function glow(c, x, y, r, rgb, a) {
    var gr = c.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); gr.addColorStop(0.45, 'rgba(' + rgb + ',' + a * 0.45 + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // a small fishing boat in the game's outlined cartoon style; (x, y) is the middle of its waterline, s its length
  function boat(c, x, y, s, flip, kind) {
    var sail = ['#FFF4DC', '#FFB199', '#9fe0d2', '#FFE09a'][kind % 4];
    c.save(); c.translate(x, y); c.lineJoin = 'round'; c.lineCap = 'round';
    c.fillStyle = 'rgba(3,8,26,0.38)'; c.beginPath(); c.ellipse(0, s * 0.1, s * 0.6, s * 0.13, 0, 0, 6.283); c.fill();
    c.strokeStyle = 'rgba(220,244,255,0.55)'; c.lineWidth = Math.max(1, s * 0.04);
    c.beginPath(); c.moveTo(-s * 0.66, s * 0.08); c.quadraticCurveTo(-s * 0.5, s * 0.16, -s * 0.3, s * 0.13); c.moveTo(s * 0.28, s * 0.15); c.quadraticCurveTo(s * 0.5, s * 0.18, s * 0.68, s * 0.07); c.stroke();
    c.scale(flip, 1);
    var ink = '#0A1226', lw = Math.max(1.4, s * 0.06);
    c.strokeStyle = ink; c.lineWidth = lw * 1.5; c.beginPath(); c.moveTo(0, -s * 0.1); c.lineTo(0, -s * 0.82); c.stroke();
    c.strokeStyle = '#a9713f'; c.lineWidth = lw * 0.6; c.stroke();
    c.strokeStyle = ink; c.lineWidth = lw; c.fillStyle = sail;
    c.beginPath(); c.moveTo(s * 0.05, -s * 0.76); c.quadraticCurveTo(s * 0.46, -s * 0.52, s * 0.4, -s * 0.22); c.quadraticCurveTo(s * 0.22, -s * 0.27, s * 0.05, -s * 0.23); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#c9d3ee'; c.beginPath(); c.moveTo(-s * 0.05, -s * 0.66); c.quadraticCurveTo(-s * 0.3, -s * 0.42, -s * 0.34, -s * 0.24); c.lineTo(-s * 0.05, -s * 0.24); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#b8763c'; c.beginPath(); c.moveTo(-s * 0.54, -s * 0.2); c.quadraticCurveTo(0, -s * 0.07, s * 0.58, -s * 0.24); c.quadraticCurveTo(s * 0.44, s * 0.12, s * 0.18, s * 0.13); c.lineTo(-s * 0.24, s * 0.13); c.quadraticCurveTo(-s * 0.46, s * 0.08, -s * 0.54, -s * 0.2); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#e8b974'; c.lineWidth = lw * 0.7; c.beginPath(); c.moveTo(-s * 0.46, -s * 0.13); c.quadraticCurveTo(0, -s * 0.01, s * 0.5, -s * 0.16); c.stroke();
    c.strokeStyle = '#7a4a24'; c.beginPath(); c.moveTo(-s * 0.34, s * 0.03); c.quadraticCurveTo(0, s * 0.07, s * 0.33, s * 0.02); c.stroke();
    c.fillStyle = '#FFE7A3'; c.strokeStyle = ink; c.lineWidth = lw * 0.6; c.beginPath(); c.arc(-s * 0.42, -s * 0.31, s * 0.08, 0, 6.283); c.fill(); c.stroke();
    c.restore();
  }
  // one boat for every night won, each in the open water nearest its lantern
  function moorings(C, L, g, won, pip) {
    var lh = L.F.pt(C.light), props = C.houses.map(function (h) { var p = L.F.pt(h); return { x: p.x, y: p.y, h: g.T * 1.2 }; }).concat([{ x: lh.x, y: lh.y, h: g.T * 1.8 }]);
    var T = g.T, taken = [], out = [], n;
    function wet(x, y) { var row = L.rows[Math.floor(y / T)]; var ch = row && row.charAt(Math.floor(x / T)); return ch === 'W' || ch === 'D'; }
    function spotsFor(k) { // open water for a boat drawn k times its usual size
    var spots = [], x, y;
    for (y = g.t + 58; y < g.h - 10; y += 7) for (x = g.l + 4; x < g.w - g.r - 4; x += 7) {
      if (!wet(x, y) || !wet(x - T * 0.55 * k, y) || !wet(x + T * 0.55 * k, y) || !wet(x, y + T * 0.2 * k) || !wet(x, y - T * 0.45 * k)) continue;
      if (y > (x > g.cardX - 30 ? g.y1r : g.y1) + 26) continue;
      if ((x < g.l + 54 || x > g.w - g.r - 54) && Math.abs(y - (g.y0 + g.y1) / 2) < 44) continue; // the arrows
      if (y - T * 1.1 * k < g.t + 56 && (x - T * 0.7 * k < g.l + 215 || x + T * 0.7 * k > g.w - g.r - 230)) continue; // the coast's name and the star and pearl chips
      if (L.road.some(function (q) { return Math.abs(q.x - x) < T * 0.95 && Math.abs(q.y - y) < T * 0.85; })) continue;
      if (L.F.nodes.some(function (q) { return Math.hypot(q.x - x, q.y - y) < 52; })) continue;
      if (pip && Math.hypot(pip.x + pipAt.x * g.k - x, pip.y + pipAt.y * g.k - y) < 48) continue;
      if (props.some(function (q) { return Math.abs(q.x - x) < T * 1.2 && y - q.y < T * 0.9 && q.y - y < q.h; })) continue; // not on a house or the lighthouse
      spots.push([x, y]);
    }
    return spots;
    }
    var sizes = [1, 0.78, 0.62], pools = [];
    for (n = 0; n < C.at.length; n++) {
      if (!won(C.first + n)) continue;
      var q = L.F.nodes[n], best = null, bd = 1e9;
      var size = 1;
      sizes.some(function (k, i) { // smaller, tighter moorings once the open water runs short
        (pools[i] = pools[i] || spotsFor(k)).forEach(function (s) {
          var d = Math.hypot(s[0] - q.x, (s[1] - q.y) * 1.3) + rnd(s[0] * 3 + s[1]) * 60;
          if (d < bd && !taken.some(function (t) { return Math.abs(t[0] - s[0]) < T * 0.75 * (k + t[2]) && Math.abs(t[1] - s[1]) < T * 0.5 * (k + t[2]); })) { bd = d; best = s; size = k; }
        });
        return !!best;
      });
      if (best) { taken.push([best[0], best[1], size]); out.push({ x: best[0], y: best[1], size: size, k: C.first + n }); }
    }
    return out.sort(function (a, b) { return a.y - b.y; });
  }

  // state: won(n), next night, built(building), reached (false: a coast still in the fog)
  function picture(ci, g, st) {
    var C = COASTS[ci], key = ci + '|' + g.key, sig = C.at.map(function (_, i) { return st.won(C.first + i) ? 1 : 0; }).join('') + '|' + st.next + '|' + C.houses.map(function (h) { return st.built(h[2]) ? 1 : 0; }).join('') + '|' + st.reached + '|' + Math.round(pipAt.x) + ',' + Math.round(pipAt.y);
    if (shots[key] && shots[key].sig === sig) return shots[key].cv;
    var L = land(ci, g), F = L.F, T = g.T, W = g.w, H = g.h, cv = mk(W * g.dpr, H * g.dpr), c = cv.getContext('2d'), spr = window.LCArt.img, i;
    c.scale(g.dpr, g.dpr);
    c.drawImage(L.cv, 0, 0, W, H);
    var lp = F.pt(C.light), ls = T * 2.1;
    var houses = C.houses.map(function (h) { var p = F.pt(h); return { x: p.x, y: p.y, lit: st.built(h[2]) && st.reached }; }).filter(function (p) { return p.y > g.t + 66; });
    // lighthouse on its rock, houses, boats
    function blob(x, y, rx, ry, col) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 6.283); c.fill(); }
    blob(lp.x + T * 0.1, lp.y + ls * 0.36, T * 1.05, T * 0.42, 'rgba(4,10,30,0.45)');
    blob(lp.x, lp.y + ls * 0.33, T * 0.95, T * 0.34, '#3f4a70'); blob(lp.x - T * 0.12, lp.y + ls * 0.3, T * 0.7, T * 0.22, '#6a759c');
    houses.sort(function (a, b) { return a.y - b.y; }).forEach(function (p) {
      var s = T * 1.15;
      blob(p.x + s * 0.08, p.y + s * 0.34, s * 0.45, s * 0.13, 'rgba(4,10,30,0.4)');
      if (spr['decor-house']) c.drawImage(spr['decor-house'], p.x - s / 2, p.y - s / 2, s, s);
      if (!p.lit) { c.save(); c.globalAlpha = 0.45; blob(p.x, p.y + s * 0.08, s * 0.26, s * 0.24, '#0a1230'); c.restore(); }
    });
    if (spr['tower-lighthouse']) c.drawImage(spr['tower-lighthouse'], lp.x - ls / 2, lp.y - ls / 2 - T * 0.15, ls, ls);
    if (C.map === 'kelp') { // kelp standing in the shallows, clear of the plank walk
      c.lineCap = 'round';
      for (i = 0; i < 260; i++) {
        var kx = rnd(i * 3.7 + 1) * W, ky = 50 + rnd(i * 5.3 + 2) * (H - 60), kr = L.rows[Math.floor(ky / T)];
        if (!kr || !/[W]/.test(kr.charAt(Math.floor(kx / T))) || L.road.some(function (q) { return Math.abs(q.x - kx) < T * 0.6 && Math.abs(q.y - ky) < T * 0.6; })) continue;
        for (var s = -1; s <= 1; s++) {
          var sx = kx + s * T * 0.13, sh = T * (0.34 + rnd(i + s) * 0.24);
          c.strokeStyle = s ? '#1c6b4c' : '#53b57a'; c.lineWidth = Math.max(2, T * 0.07);
          c.beginPath(); c.moveTo(sx, ky); c.bezierCurveTo(sx + T * 0.14, ky - sh * 0.35, sx - T * 0.14, ky - sh * 0.65, sx + s * T * 0.06, ky - sh); c.stroke();
        }
      }
    }
    var boats = st.reached ? moorings(C, L, g, st.won, F.nodes[st.next - C.first]) : [];
    boats.forEach(function (b) { boat(c, b.x, b.y, T * (0.8 + rnd(b.k + 5) * 0.22) * b.size, rnd(b.k) < 0.5 ? -1 : 1, b.k); });
    // night: a blue dusk with holes cut where the lamps are
    var night = mk(W / 2, H / 2), n = night.getContext('2d');
    n.scale(0.5, 0.5);
    n.fillStyle = 'rgba(5,10,36,' + ((st.reached ? 0.5 : 0.62) - (C.map === 'ice' ? 0.1 : 0)) + ')'; n.fillRect(0, 0, W, H);
    n.globalCompositeOperation = 'destination-out';
    function hole(x, y, r, a) { glow(n, x, y, r, '255,255,255', a); }
    hole(lp.x, lp.y - T * 0.4, T * 3.6, 0.95);
    if (st.reached) {
      F.nodes.forEach(function (p, k) { var no = C.first + k; if (st.won(no)) hole(p.x, p.y, T * 2.1, 0.8); else if (no === st.next) hole(p.x, p.y, T * 2.8, 1); });
      houses.forEach(function (p) { if (p.lit) hole(p.x, p.y + T * 0.1, T * 1.5, 0.8); });
      boats.forEach(function (b) { hole(b.x, b.y - T * 0.2, T * 1.1, 0.7); });
    }
    F.nodes.forEach(function (p) { hole(p.x, p.y, T * 1.4, 0.28); });
    for (i = 0; i < 7; i++) hole(rnd(i + ci * 9) * W, (0.3 + rnd(i + 40) * 0.6) * H, T * 4, 0.16); // moonlight patches
    c.drawImage(night, 0, 0, W, H);
    // warm light added back on top
    c.globalCompositeOperation = 'lighter';
    glow(c, lp.x, lp.y - ls * 0.42, T * 2.3, '255,205,120', 0.5);
    var bg = c.createLinearGradient(lp.x, lp.y - ls * 0.42, lp.x - (lp.x > W / 2 ? 1 : -1) * T * 8, lp.y - ls * 0.42);
    bg.addColorStop(0, 'rgba(255,226,150,0.34)'); bg.addColorStop(1, 'rgba(255,226,150,0)');
    c.fillStyle = bg; c.beginPath(); c.moveTo(lp.x, lp.y - ls * 0.42); c.lineTo(lp.x - (lp.x > W / 2 ? 1 : -1) * T * 8, lp.y - ls * 0.42 - T * 1.5); c.lineTo(lp.x - (lp.x > W / 2 ? 1 : -1) * T * 8, lp.y - ls * 0.42 + T * 0.4); c.fill();
    if (st.reached) {
      houses.forEach(function (p) { if (p.lit) { glow(c, p.x, p.y + T * 0.14, T * 0.5, '255,190,90', 0.75); glow(c, p.x, p.y + T * 0.3, T * 1.3, '255,160,70', 0.22); } });
      boats.forEach(function (b) { var f = rnd(b.k) < 0.5 ? -1 : 1; glow(c, b.x - f * T * 0.39, b.y - T * 0.29, T * 0.45, '255,210,120', 0.8); glow(c, b.x, b.y + T * 0.12, T * 0.55, '255,170,80', 0.2); });
      F.nodes.forEach(function (p, k) { var no = C.first + k; if (st.won(no)) glow(c, p.x, p.y, T * 1.2, '255,170,70', 0.3); else if (no === st.next) glow(c, p.x, p.y, T * 1.9, '255,190,90', 0.45); });
      // the road lantern-lit as far as the keeper has come
      var far = st.next - C.first + L.lead, last = -1e9, run = 0;
      for (i = 1; i < L.road.length; i++) {
        var q = L.road[i]; run += Math.hypot(q.x - L.road[i - 1].x, q.y - L.road[i - 1].y);
        if (q.seg >= far || run - last < 15) continue;
        last = run; glow(c, q.x, q.y, 6.5, '255,214,130', 0.85);
      }
    }
    c.globalCompositeOperation = 'source-over';
    // fireflies
    if (st.reached) for (i = 0; i < 22; i++) {
      var fx = rnd(i * 3 + ci) * W, fy = (0.25 + rnd(i * 7 + 2) * 0.7) * H, row = L.rows[Math.floor(fy / T)];
      if (row && /[GL]/.test(row.charAt(Math.floor(fx / T)))) { glow(c, fx, fy, 7, '255,230,140', 0.55); c.fillStyle = '#FFF3B0'; c.fillRect(fx - 1, fy - 1, 2, 2); }
    }
    // shade under the title and the buttons, so they read on any picture
    var tg = c.createLinearGradient(0, 0, 0, 84); tg.addColorStop(0, 'rgba(4,8,26,0.72)'); tg.addColorStop(1, 'rgba(4,8,26,0)'); c.fillStyle = tg; c.fillRect(0, 0, W, 84);
    var bgr = c.createLinearGradient(0, H - 110, 0, H); bgr.addColorStop(0, 'rgba(4,8,26,0)'); bgr.addColorStop(1, 'rgba(4,8,26,0.7)'); c.fillStyle = bgr; c.fillRect(0, H - 110, W, 110);
    var vg = c.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.68); vg.addColorStop(0, 'rgba(3,6,20,0)'); vg.addColorStop(1, 'rgba(3,6,20,0.45)'); c.fillStyle = vg; c.fillRect(0, 0, W, H);
    if (!st.reached) { // still out in the fog
      c.fillStyle = 'rgba(120,138,190,0.2)'; c.fillRect(0, 0, W, H);
      for (i = 0; i < 46; i++) {
        var px = rnd(i * 5 + ci) * W * 1.1 - W * 0.05, py = rnd(i * 11 + 3) * H, rr = T * (1.6 + rnd(i) * 2.6);
        c.save(); c.translate(px, py); c.scale(1.9, 0.7); glow(c, 0, 0, rr, '196,208,240', 0.2); c.restore();
      }
    }
    shots[key] = { sig: sig, cv: cv };
    return cv;
  }

  // ---------- painting ahead: one job per idle slot, never while a finger is down ----------
  var down = false, touched = -1e9;
  ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) {
    root.addEventListener(t, function () { if (t !== 'pointermove') down = t === 'pointerdown'; touched = performance.now(); }, true);
  });
  function ahead(jobs, alive) {
    if (!jobs.length) return;
    setTimeout(function () {
      function run() {
        if (!alive()) return;
        if (!down && !(UI.mapScene && UI.mapScene.active) && performance.now() - touched > 600) jobs.shift()();
        ahead(jobs, alive);
      }
      if (root.requestIdleCallback) root.requestIdleCallback(run, { timeout: 1500 }); else run();
    }, 350);
  }

  // ---------- Pip stands beside the next night, on a side where no other lantern or its stars get covered ----------
  var SIDES = [-135, -45, 180, 0, 135, 45, -90, 90], pipAt = { x: -31, y: -32 }; // from the lantern's middle, before --k
  function placePip(F, C, k, next, boxes) {
    var me = F.nodes[next - C.first], best = null;
    [43, 50, 58].forEach(function (d) {
      SIDES.forEach(function (deg) {
        var dx = Math.cos(deg * Math.PI / 180) * d, dy = Math.sin(deg * Math.PI / 180) * d, x = me.x + dx * k, y = me.y + dy * k, bad = 0, R = 22 * k;
        boxes.forEach(function (b) { var far = Math.hypot(x - Math.max(b[0], Math.min(b[2], x)), y - Math.max(b[1], Math.min(b[3], y))); if (far < R) bad += R - far + 1; });
        F.nodes.forEach(function (p, i) {
          if (p === me) return;
          var far = Math.hypot(x - p.x, y - p.y) - R - (BOSS[C.first + i] ? 30 : 25) * k; // the lantern, its ring and padlock
          if (far < 0) bad -= far;
        });
        if (!best || bad < best.bad - 0.5) best = { bad: bad, x: dx, y: dy };
      });
    });
    pipAt = best;
  }
  // what else on a coast Pip must not sit on: stars under won lanterns, the boss badges and the controls on screen
  function solids(el, F, C, k) {
    var out = [];
    F.nodes.forEach(function (p, i) {
      var n = C.first + i, big = BOSS[n] ? 4 : 0;
      if (Camp.won(n)) out.push([p.x - 22 * k, p.y + (17 + big) * k, p.x + 22 * k, p.y + (36 + big) * k]);
      if (BOSS[n]) out.push([p.x + 7 * k, p.y - 35 * k, p.x + 37 * k, p.y - 11 * k]);
    });
    Array.prototype.forEach.call(el.querySelectorAll('#ns-card, .ns-top .tt, .ns-chips, .ns-bar, .ns-arrow:not([hidden])'), function (q) { var r = q.getBoundingClientRect(); out.push([r.left, r.top, r.right, r.bottom]); });
    out.push([-99, -99, 0, root.innerHeight + 99], [root.innerWidth, -99, root.innerWidth + 99, root.innerHeight + 99]);
    return out;
  }

  // ---------- what the card says ----------
  var NUM = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times', 'seven times'];
  function tideLine(N) {
    var turns = 0, i;
    if (!N.tides) return N.n === 12 ? 'The tide turns four times.' : '';
    for (i = 1; i < N.tides.length; i++) if (N.tides.charAt(i) !== N.tides.charAt(i - 1)) turns++;
    return turns ? 'The tide turns ' + (NUM[turns] || turns + ' times') + '.' : N.tides.charAt(0) === 'H' ? 'The tide stays high.' : 'The tide stays low.';
  }
  function sentence(t) { return /[.!?]$/.test(t) ? t : t + '.'; }
  function stormMedal(n) { return !!((LCS.data.stormWon || {})[n] || (n === 12 && LCS.data.stormWins)); }
  // the run waiting behind the map (opened from the pause menu): night n itself, not finished yet
  function running(G) { return !!G && G.phase !== 'victory' && G.phase !== 'defeat'; }
  function cardHtml(n, held) {
    var N = LC.NIGHTS[n], won = Camp.won(n), open = Camp.unlocked(n), rw = rewardInfo(N.reward), next = Camp.next();
    var h = '<div class="cd-t"><div class="cd-h"><b>Night ' + n + ': ' + N.name + '</b><em class="wv">' + N.total + ' waves</em></div>' +
      '<span class="nsb">' + (n === next && !won ? Story.before(n) : sentence(N.sub)) + '</span>' +
      '<span class="chl">' + STAR1 + (won >= 3 ? 'You\'ve earned all three stars here.' : sentence(LC.challengeText(n))) + '</span>' +
      '<span class="ft"><span class="td">' + tideLine(N) + '</span>' +
      '<span class="rw' + (won ? ' got' : '') + '">' + (won ? artHtml(rw) + '<em>You won ' + rw.short.replace(/^\+/, '') + ' here.</em>' : '<i class="q">?</i><em>Win this night to find out what you\'ll get.</em>') + '</span></span></div>';
    if (!open) return h + '<div class="cd-go lock">' + LOCK + '<span>Win Night ' + (n - 1) + ' first</span></div>';
    var storm = Camp.storm() && (won >= 3 || (n === 12 && won > 0)) && !(held && held.storm);
    return h + '<div class="cd-go' + (held ? ' held' : '') + '"><button id="ns-play">' + (held ? 'Resume' : 'Play') + '</button>' + (held ? '<button class="stm" id="ns-over">Start over</button>' : '') +
      (storm ? '<button class="stm' + (stormMedal(n) ? ' on' : '') + '" data-n="' + n + '" aria-label="Play this night on Storm Tide for a medal">' + ic('ui-storm') + 'Storm</button>' : '') + '</div>';
  }

  function barBtn(id, art, name, ok, extra) {
    return '<button class="mode' + (ok ? '' : ' lock') + '" id="' + id + '"><span class="mi">' + ic(art) + (extra || '') + '</span><b>' + name + '</b></button>';
  }
  var navBack = null, resizing = 0;
  root.addEventListener('resize', function () {
    clearTimeout(resizing);
    resizing = setTimeout(function () { if (document.querySelector('#overlay .ns') && root.innerWidth > root.innerHeight) UI.showNights(navBack); }, 250);
  });

  UI.showNights = function (back) {
    navBack = back;
    var d = LCS.data, next = Camp.next(), LAST = Camp.last(), g = geom(), n;
    if (g.key !== shotSize) { shotSize = g.key; lands = {}; shots = {}; } // big canvases: keep only the current size's
    var st = { won: function (k) { return Camp.won(k); }, next: next, built: function (b) { return !!d.upgrades[b]; } };
    var coastOf = function (k) { return k >= 21 ? 2 : k >= 13 ? 1 : 0; }, home = coastOf(next);
    var paused = back && running(App.G) && !App.G.daily && !App.G.endless ? App.G.night : 0, start = paused ? coastOf(paused) : home; // from the pause menu the map opens on that night
    var held = function (k) { var G = App.G; return back && running(G) && !G.daily && !G.endless && G.night === k ? G : null; };
    var html = '<div class="ns"><div class="ns-coasts">';
    COASTS.forEach(function (C, ci) {
      var F = frameOf(C, g);
      html += '<section class="ns-coast" data-c="' + ci + '">';
      F.nodes.forEach(function (p, k) {
        n = C.first + k;
        var won = Camp.won(n), open = Camp.unlocked(n), isNext = open && !won && n === next;
        html += '<button class="nc' + (won ? ' won' : '') + (isNext ? ' next' : '') + (!open ? ' lock' : '') + (BOSS[n] ? ' long' : '') + '" data-n="' + n + '" style="left:' + p.x.toFixed(1) + 'px;top:' + p.y.toFixed(1) + 'px" aria-label="Night ' + n + ', ' + LC.NIGHTS[n].name + '">' +
          '<span class="node"><b>' + n + '</b>' + (open ? '' : LOCK) + '</span>' + (BOSS[n] ? ic('enemy-oldfog', 'emb') : '') + (won ? miniStars(won) : '') +
          (isNext ? '<span class="pip">' + ic('who-pip') + '</span>' : '') + '</button>';
      });
      html += '</section>';
    });
    var tot = Camp.stars(), homeBoats = Story.home(d.campaign.won), streak = Camp.daily() ? UI.streak() : 0;
    html += '</div><div class="ns-top">' + (back ? '<button class="bk-btn" id="ns-back" aria-label="Back">&lsaquo;</button>' : '') +
      '<div class="tt"><h1 id="ns-name"></h1><small class="boats">' + homeBoats + ' of ' + Story.FLEET + ' boats ' + (homeBoats === 1 ? 'is' : 'are') + ' home</small></div>' +
      '<div class="ns-chips"><span class="chip"><b>' + tot + '</b> of ' + (LAST * 3) + STAR1 + '</span><span class="chip">' + ic('ui-pearl') + '<b>' + d.pearls + '</b></span></div></div>' +
      '<div class="ns-dots"><i></i><i></i><i></i></div>' +
      '<button class="ns-arrow prev" aria-label="Previous coast"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>' +
      '<button class="ns-arrow nxt" aria-label="Next coast"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>' +
      '<div class="ns-bar">' +
      barBtn('ns-vil', 'decor-house', 'Village', true) + barBtn('ns-log', 'ui-book', 'Keeper\'s Log', true) +
      barBtn('m-daily', 'ui-daily', 'Daily', Camp.daily(), Camp.daily() && !UI.dailyDone(0) ? '<i class="dot"></i>' : '') +
      barBtn('m-weekly', 'ui-weekly', 'Weekly', Camp.daily()) +
      barBtn('m-endless', 'ui-endless', 'Endless', Camp.won(8) >= 1) +
      barBtn('m-storm', 'ui-storm', 'Storm', Camp.storm()) +
      (streak ? '<small class="streak">' + streak + '-day streak</small>' : '') + '</div>' +
      '<div id="ns-card"></div><div id="ns-msg" role="status"></div></div>';
    UI.overlay(html, 'full nights');

    var el = document.querySelector('#overlay .ns'), panes = el.querySelectorAll('.ns-coast'), arrows = el.querySelectorAll('.ns-arrow'), dots = el.querySelectorAll('.ns-dots i');
    el.style.setProperty('--l', g.l + 'px'); el.style.setProperty('--r', g.r + 'px'); el.style.setProperty('--t', g.t + 'px'); el.style.setProperty('--b', g.b + 'px');
    el.style.setProperty('--k', g.k); el.style.setProperty('--mid', Math.round((g.y0 + g.y1) / 2) + 'px');
    if (g.narrow) el.classList.add('narrow');
    el.style.setProperty('--bar', el.querySelector('.ns-bar').offsetWidth + 'px');
    // the long form of the boat count, where the header has room for it
    var boats = el.querySelector('.ns-top .boats');
    if (homeBoats === 1) {
      var short_ = boats.textContent; boats.textContent = 'One boat is home, and ' + (Story.FLEET - 1) + ' are still out there.';
      if (boats.getBoundingClientRect().right > el.querySelector('.ns-chips').getBoundingClientRect().left - 8) boats.textContent = short_;
    }
    var cur = -1, sel = 0, scene = null;
    function resume() { App.ui.paused = false; UI.closeOverlay(); }
    // leaving a run that has a wave behind it takes a second tap
    var armed = null, msgT = 0;
    function msg(t) { var m = $('ns-msg'); armed = null; m.textContent = t; m.classList.add('show'); clearTimeout(msgT); msgT = setTimeout(hush, 2800); }
    function hush() { var m = $('ns-msg'); armed = null; clearTimeout(msgT); if (m) m.classList.remove('show'); }
    function leave(key, go) {
      if (back && running(App.G) && App.G.wave > 0 && armed !== key) { msg('Tap again to leave tonight\'s run'); armed = key; return; }
      go();
    }
    function play(k) { if (held(k)) resume(); else leave('n' + k, function () { UI.startRun('night', k); }); }
    function paint(ci) {
      var pane = panes[ci], cv = picture(ci, g, { won: st.won, next: next, built: st.built, reached: Camp.unlocked(COASTS[ci].first) });
      if (cv.parentNode !== pane) { cv.className = 'ns-art'; pane.insertBefore(cv, pane.firstChild); }
    }
    function select(k) {
      sel = k;
      Array.prototype.forEach.call(el.querySelectorAll('.nc'), function (b) { b.classList.toggle('sel', +b.getAttribute('data-n') === k); });
      var card = $('ns-card'); card.innerHTML = cardHtml(k, held(k));
      if (k === LAST && Camp.won(LAST)) card.querySelector('.nsb').textContent = Story.ALL_HOME; // there is no next night to tell of
      UI.on('#ns-play', function () { LCA.unlock(); play(k); });
      UI.on('#ns-over', function () { LCA.unlock(); var mode = App.G.storm ? 'storm' : 'night'; leave('o' + k, function () { UI.startRun(mode, k); }); });
      UI.on('#ns-card .stm[data-n]', function () { LCA.unlock(); leave('s' + k, function () { UI.startRun('storm', k); }); });
    }
    function show(ci) {
      if (ci === cur || ci < 0 || ci > 2) return;
      paint(ci);
      if (cur >= 0) hush();
      var C = COASTS[ci], k, dir = ci > cur ? 1 : -1;
      for (k = 0; k < 3; k++) panes[k].className = 'ns-coast' + (k === ci ? ' on' : (k < ci ? ' before' : ' after'));
      if (cur >= 0) panes[ci].classList.add(dir > 0 ? 'fromR' : 'fromL');
      cur = ci;
      $('ns-name').textContent = LC.MAPS[C.map].name;
      arrows[0].hidden = ci === 0; arrows[1].hidden = ci === 2;
      arrows[0].classList.toggle('home', home < ci); arrows[1].classList.toggle('home', home > ci);
      for (k = 0; k < 3; k++) dots[k].className = k === ci ? 'on' : '';
      // the card follows the coast: the next night if it's here, else the furthest night reached, else the first
      var pick = C.first;
      if (paused && coastOf(paused) === ci) pick = paused;
      else if (coastOf(next) === ci) pick = next;
      else for (k = C.first; k < C.first + C.at.length; k++) if (Camp.unlocked(k)) pick = k;
      if (!sel || coastOf(sel) !== ci) select(pick);
    }
    var pip = el.querySelector('.pip');
    if (pip) {
      var HC = COASTS[home], HF = frameOf(HC, g);
      $('ns-card').innerHTML = cardHtml(next, held(next)); $('ns-name').textContent = LC.MAPS[HC.map].name;
      el.querySelector('.ns-arrow.prev').hidden = home === 0; el.querySelector('.ns-arrow.nxt').hidden = home === 2;
      placePip(HF, HC, g.k, next, solids(el, HF, HC, g.k));
      pip.style.left = (23 + pipAt.x - 19).toFixed(1) + 'px'; pip.style.top = (23 + pipAt.y - 19).toFixed(1) + 'px';
    }
    // a first win is waiting to be shown: paint its "before" now, ahead of the finished coast
    var won = UI.pendingScene;
    if (!back) UI.pendingScene = 0;
    if (!back && won && UI.mapScene && Camp.won(won) && (won === LAST || next === won + 1)) {
      var WC = COASTS[coastOf(won)], WF = frameOf(WC, g), pipFor = function (ci, k) { // where Pip stands beside night k
        var keep = pipAt; placePip(frameOf(COASTS[ci], g), COASTS[ci], g.k, k, solids(el, frameOf(COASTS[ci], g), COASTS[ci], g.k)); var at = pipAt; pipAt = keep; return at;
      };
      scene = UI.mapScene.prepare({ el: el, g: g, night: won, next: next, last: LAST, from: coastOf(won), to: home, homeBoats: homeBoats, won: st.won, built: st.built, paint: paint,
        pipFrom: pipFor(coastOf(won), won), pipTo: pip ? { x: pipAt.x, y: pipAt.y } : null });
    }
    show(start);
    if (scene) scene.start();
    // while nothing is happening: first the board behind Play, then the other coasts, so both open at once
    ahead([function () { if (!back) root.LCR.draw(App.G, App.ui, performance.now() / 1000); }].concat([0, 1, 2].filter(function (ci) { return ci !== start; }).sort(function (a, b) { return Math.abs(a - start) - Math.abs(b - start); }).map(function (ci) { return function () { paint(ci); }; })), function () { return el.parentNode; });
    var swiped = false, from = null;
    el.addEventListener('pointerdown', function (ev) { from = { x: ev.clientX, y: ev.clientY }; swiped = false; });
    el.addEventListener('pointerup', function (ev) {
      if (!from) return;
      var dx = ev.clientX - from.x, dy = ev.clientY - from.y; from = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) { swiped = true; setTimeout(function () { swiped = false; }, 0); show(cur + (dx < 0 ? 1 : -1)); }
    });
    Array.prototype.forEach.call(el.querySelectorAll('.nc'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (swiped) return; // the end of a swipe is not a tap
        var k = +b.getAttribute('data-n'); LCA.unlock(); LCA.play('tap');
        var again = k === sel; // only a lantern that was selected before this tap starts
        show(coastOf(k));
        if (again && Camp.unlocked(k)) play(k);
        else select(k);
      });
    });
    UI.on('.ns-arrow.prev', function () { show(cur - 1); });
    UI.on('.ns-arrow.nxt', function () { show(cur + 1); });
    function mode(sel, open, args, locked) { UI.on(sel, function () { if (open) leave(sel, function () { UI.startRun.apply(UI, args); }); else msg(locked); }); }
    mode('#m-storm', Camp.storm(), ['storm', 12], 'Win Night 12 to unlock Storm Tide.');
    mode('#m-daily', Camp.daily(), ['daily'], 'Win Night 3 to unlock the Daily Tide.');
    mode('#m-weekly', Camp.daily(), ['weekly'], 'Win Night 3 to unlock the Weekly Tide.');
    mode('#m-endless', Camp.won(8) >= 1, ['endless'], 'Win Night 8 to unlock Endless.');
    UI.on('#ns-vil', function () { UI.showVillage(function () { UI.showNights(back); }); });
    UI.on('#ns-log', function () { UI.showLog(function () { UI.showNights(back); }); });
    UI.on('#ns-back', function () { if (back) back(); });
  };

  // ---------- unlock reveal ----------
  UI.showReveal = function (G, r) {
    var n = G.night, N = LC.NIGHTS[n], rw = N.reward, info = rewardInfo(rw), d = LCS.data;
    var spark = '', vg = Story.VILLAGERS[n];
    for (var i = 0; i < 10; i++) spark += '<i style="--a:' + (i * 36) + 'deg;--d:' + (0.35 + (i % 4) * 0.12).toFixed(2) + 's;--r:' + (84 + (i % 3) * 14) + 'px"></i>';
    var quote = vg ? '<div class="rv-quote">' + (vg.art ? ic(vg.art, 'face') : '') + '<div><p>\u201C' + vg.quote + '\u201D</p><b>' + vg.name + '</b></div></div>' : '';
    var html = '<div class="reveal"><div class="rv-head"><div class="rv-won"><span>Night ' + n + ' cleared</span><div class="stars sm">' + UI.starsHtml(r.stars) + '</div></div>' +
      '<small>' + N.name + ' \u00B7 +' + r.pearls + (G.bonusPearls ? ' +' + G.bonusPearls + ' bonus' : '') + ' pearls \u00B7 ' + r.lives + (r.lives === 1 ? ' life' : ' lives') + ' left</small></div>' +
      '<div class="rv-body"><div class="rv-art"><div class="rays"></div><div class="halo"></div><div class="sparks">' + spark + '</div>' + artHtml(info, 'art') + '</div>' +
      '<div class="rv-text"><div class="rv-tag">' + info.tag + '</div><h2>' + info.name + '</h2><p class="what">' + info.line + '</p>' + quote + '</div></div>';
    // the gold button goes on to the map, which shows the win and has the next night ready to play
    var more = n < Camp.last(), primary = more ? 'On to Night ' + (n + 1) : 'All nights', second = '';
    var act = function () { UI.showNights(); };
    if (rw.kind === 'mode' && rw.id === 'daily') second = '<button class="btn alt" id="rv-daily">Try the Daily Tide</button>';
    else if (rw.kind === 'storm') { if (more) second = '<button class="btn alt" id="rv-storm">Try Storm Tide</button>'; else { primary = 'Try Storm Tide'; act = function () { UI.startRun('storm', 12); }; } }
    html += UI.dailyNote(n) + UI.homeTipHtml() + '<div class="rv-foot"><button class="btn alt" id="rv-nights">All nights</button><button class="btn alt" id="rv-share">Share</button>' + second + '<button class="btn glow" id="rv-go">' + primary + '</button></div></div>';
    UI.overlay(html, 'reveal-bg');
    UI.track('unlock_seen', { night: n, kind: rw.kind, id: rw.id || rw.type || '', stars: r.stars });
    LCA.play('reveal');
    UI.on('#rv-go', act);
    if (second) { UI.on('#rv-daily', function () { UI.startRun('daily'); }); UI.on('#rv-storm', function () { UI.startRun('storm', 12); }); }
    UI.on('#rv-nights', function () { UI.showNights(); });
    UI.on('#rv-share', function () { UI.share(G, r, $('rv-share')); });
  };

  // ---------- save code (export / import) ----------
  UI.showSaveCode = function (back) {
    var html = '<div class="modal sc"><h2>Save code</h2><p class="sub">This code holds all your progress. Keep a copy as a backup, or paste it on another phone or browser to pick up where you left off.</p>' +
      '<div class="sccols"><div class="scc"><p class="sub">Your code</p><textarea class="share" id="sc-out" readonly rows="3"></textarea><button class="btn alt" id="sc-copy">Copy my code</button></div>' +
      '<div class="scc"><p class="sub">Restore from a code</p><textarea class="share" id="sc-in" rows="3" placeholder="Paste a code that starts with LC1."></textarea>' +
      '<button class="btn alt" id="sc-go">Restore</button></div></div><div class="scmsg" id="sc-msg"></div><button class="btn dim" id="sc-back">Back</button></div>';
    UI.overlay(html);
    var out = $('sc-out'), msg = $('sc-msg');
    out.value = LCS.exportCode();
    function say(t, bad) { msg.textContent = t; msg.className = 'scmsg' + (bad ? ' bad' : ''); }
    UI.on('#sc-copy', function () {
      out.focus(); out.select(); try { out.setSelectionRange(0, 99999); } catch (e) { /* ignore */ }
      var ok = false;
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(out.value).then(function () { say('Copied.'); }, function () { say('Select the text above and copy it.'); }); ok = true; } } catch (e) { ok = false; }
      if (!ok) say('Select the text above and copy it.');
    });
    var armed = false;
    UI.on('#sc-go', function () {
      var v = $('sc-in').value;
      if (!v.trim()) { say('Paste a save code first.', true); return; }
      if (!armed) { armed = true; $('sc-go').textContent = 'Tap again to replace this save'; say('This will replace your progress on this device.'); return; }
      var res = LCS.importCode(v);
      if (!res.ok) { armed = false; $('sc-go').textContent = 'Restore'; say(res.error, true); return; }
      say('Got it. Loading your save...');
      setTimeout(function () { try { root.location.reload(); } catch (e) { UI.boot(); } }, 500);
    });
    UI.on('#sc-back', function () { if (back) back(); else UI.closeOverlay(); });
  };

  // ---------- Keeper's Log ----------
  UI.showLog = function (back) {
    var sel = null;
    function entries() {
      var out = [];
      LC.TOWER_ORDER.forEach(function (t) {
        var def = LC.TOWER_DEFS[t], ok = Camp.tower(t), un = Camp.unlockNight(t);
        out.push({ kind: 'tower', id: t, art: 'tower-' + t, ok: ok, name: def.name, desc: def.blurb + '.', tip: def.tip, hint: un ? 'Win Night ' + un + ' to unlock it.' : '' });
      });
      Camp.logFog().forEach(function (t) {
        var def = LC.ENEMY_DEFS[t], ok = Camp.enemy(t);
        out.push({ kind: 'enemy', id: t, art: 'enemy-' + t, ok: ok, name: def.name, desc: def.desc, tip: def.tip, note: Story.NOTES[t], hint: t === 'oldfog' ? 'You\'ll meet it on Night 12.' : 'You haven\'t met this one yet.' });
      });
      return out;
    }
    var all = entries();
    function render() {
      var lg = Camp.logCount(), h = '<div class="log"><div class="log-top"><button class="bk-btn" id="lg-back" aria-label="Back">&lsaquo;</button><div class="tt"><h1>Keeper\'s Log</h1><small>' + lg.have + ' of ' + lg.all + ' discovered</small></div></div><div class="log-body">';
      ['tower', 'enemy'].forEach(function (k) {
        h += '<h3>' + (k === 'tower' ? 'Defenders' : 'Fog') + '</h3><div class="grid">';
        all.filter(function (e) { return e.kind === k; }).forEach(function (e) {
          var on = sel && sel.kind === e.kind && sel.id === e.id;
          h += '<button class="lc' + (e.ok ? '' : ' unk') + (on ? ' on' : '') + '" data-k="' + e.kind + '" data-i="' + e.id + '"><span class="la">' + ic(e.art, e.ok ? '' : 'sil') + (e.ok ? '' : '<b>?</b>') + '</span><span class="ln">' + (e.ok ? e.name : '???') + '</span></button>';
        });
        h += '</div>';
      });
      h += '</div><div class="log-detail">';
      if (!sel) h += '<p class="empty">Tap a picture to read about it.</p>';
      else if (!sel.ok) h += '<div class="ld-head"><div class="ld-art"><span class="la unk">' + ic(sel.art, 'sil') + '<b>?</b></span></div><div class="ld-tx"><div class="tn">Undiscovered</div><div class="td">' + sel.hint + '</div></div></div>';
      else h += '<div class="ld-head"><div class="ld-art">' + ic(sel.art) + '</div><div class="ld-tx"><div class="tn">' + sel.name + '</div><div class="td">' + sel.desc + '</div></div></div>' + (sel.note ? '<div class="nan">' + ic('who-nan', 'face') + '<div><b>Nan\'s note</b>' + sel.note + '</div></div>' : '') + '<div class="tip"><b>Tip</b> ' + sel.tip + '</div>';
      h += '</div></div>';
      UI.overlay(h, 'full');
      var body = document.querySelector('.log-body'); if (body && render.scroll) body.scrollTop = render.scroll;
      Array.prototype.forEach.call(document.querySelectorAll('#overlay .lc'), function (b) {
        b.addEventListener('click', function (ev) {
          ev.stopPropagation(); LCA.play('tap');
          var kind = b.getAttribute('data-k'), id = b.getAttribute('data-i');
          render.scroll = document.querySelector('.log-body').scrollTop;
          sel = all.filter(function (e) { return e.kind === kind && e.id === id; })[0];
          render();
        });
      });
      UI.on('#lg-back', function () { if (back) back(); else UI.closeOverlay(); });
    }
    sel = all.filter(function (e) { return e.ok; }).pop() || all[0];
    render();
  };

  // ==== STUB of Builder A's UI.mapKit, for the map scene. Delete this whole block when the real kit is merged. ====
  if (!UI.mapKit) {
    var paintMoorings = moorings, awayOnce = 0;
    // one fixed mooring per night: ignore where Pip stands, and let one night's boat be left out
    moorings = function (C, L, g, won) { return paintMoorings(C, L, g, won, null).filter(function (b) { return b.k !== awayOnce; }); };
    UI.mapKit = {
      coasts: COASTS, geom: geom, frameOf: frameOf, land: land, boat: boat, glow: glow,
      coastOf: function (k) { return k >= 21 ? 2 : k >= 13 ? 1 : 0; },
      picture: function (ci, g, st) {
        var key = ci + '|' + g.key; delete shots[key]; awayOnce = st.awayBoat || 0;
        var cv = picture(ci, g, st);
        if (awayOnce) delete shots[key];
        awayOnce = 0; return cv;
      },
      spots: function (ci, g) {
        return moorings(COASTS[ci], land(ci, g), g, function () { return true; }).map(function (b) {
          return { x: b.x, y: b.y, size: g.T * (0.8 + rnd(b.k + 5) * 0.22) * b.size, flip: rnd(b.k) < 0.5 ? -1 : 1, k: b.k }; // size: the boat's length in px
        });
      },
      oldFogAt: function (ci, g, next) {
        var C = COASTS[ci], p = frameOf(C, g).nodes[next - C.first];
        return p && BOSS[next] ? { x: p.x + 4 * g.k, y: p.y - 44 * g.k, scale: 1, alpha: 1 } : null;
      }
    };
  }
  // ==== end of STUB ====
})(window);
