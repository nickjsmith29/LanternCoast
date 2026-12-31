/* Exact save and restore of a running game object, mid-wave included (the game's own keep.js only keeps a clear board).
   Loaded by Node (bake) and injected into the page by Playwright (capture). Never part of the game.
   The object graph is written with shared objects numbered and the game's own tables (nights, tower and fog types,
   routes) written as references by path, so a restored game points at the build's own objects again. */
(function (root) {
  'use strict';
  var TABLES = ['NIGHTS', 'ENEMY_DEFS', 'TOWER_DEFS', 'ROUTE', 'MAPS', 'FLOTSAM', 'FLASH', 'BELL', 'ENDLESS'];
  function tables(LC) {
    var map = new Map();
    function walk(o, path, depth) {
      if (!o || typeof o !== 'object' || map.has(o)) return;
      map.set(o, path);
      if (depth < 6) Object.keys(o).forEach(function (k) { walk(o[k], path.concat(k), depth + 1); });
    }
    TABLES.forEach(function (n) { walk(LC[n], [n], 0); });
    return map;
  }
  // screen and bookkeeping fields that are not game state: callbacks, the night keeper's handle, the drawing's own timers
  function skip(k, v) { return typeof v === 'function' || k.charAt(0) === '_' || k === 'lit'; } // lit: houses the player's village has lit
  function num(v) { return Number.isFinite(v) && !Object.is(v, -0) ? v : { $n: Object.is(v, -0) ? '-0' : String(v) }; }

  function pack(LC, G) {
    var ext = tables(LC), ids = new Map(), next = 0;
    function enc(v) {
      if (v === undefined) return { $u: 1 };
      if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
      if (typeof v === 'number') return num(v);
      if (typeof v !== 'object') throw new Error('cannot save a ' + typeof v);
      if (ext.has(v)) return { $x: ext.get(v) };
      if (ids.has(v)) return { $r: ids.get(v) };
      var id = next++; ids.set(v, id);
      if (Array.isArray(v)) return { $i: id, a: v.map(enc) };
      var proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null && Object.prototype.toString.call(v) !== '[object Object]') throw new Error('cannot save ' + Object.prototype.toString.call(v));
      var o = {};
      Object.keys(v).forEach(function (k) { if (!skip(k, v[k])) o[k] = enc(v[k]); });
      return { $i: id, o: o };
    }
    return enc(G);
  }

  // lays a saved game over G (a new game of the same night, which has already switched the map)
  function apply(LC, G, data) {
    var seen = [];
    function dec(v) {
      if (v === null || typeof v !== 'object') return v;
      if ('$u' in v) return undefined;
      if ('$n' in v) return Number(v.$n);
      if ('$x' in v) { var t = LC; v.$x.forEach(function (k) { t = t[k]; }); if (!t) throw new Error('saved reference is not in this build: ' + v.$x.join('.')); return t; }
      if ('$r' in v) return seen[v.$r];
      var out;
      if (v.a) { out = seen[v.$i] = new Array(v.a.length); v.a.forEach(function (x, i) { out[i] = dec(x); }); return out; }
      out = seen[v.$i] = v.$i === 0 ? G : {};
      if (out === G) Object.keys(G).forEach(function (k) { delete G[k]; });
      Object.keys(v.o).forEach(function (k) { out[k] = dec(v.o[k]); });
      return out;
    }
    return dec(data);
  }
  var api = { pack: pack, apply: apply, text: function (LC, G) { return JSON.stringify(pack(LC, G)); } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.__lccapState = api;
})(typeof window !== 'undefined' ? window : globalThis);
