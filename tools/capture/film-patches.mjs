// Presentation-only patches to a served copy of a packed game, shared by the filming page (film-page.mjs) and the recorder
// (record.mjs, shots with `film: true`). Each does nothing unless the page sets the window flag it looks at:
// __filmBare (no health bars, level dots, drops or build lights), __filmThick (thicker, brighter coming lane),
// __filmLane ('low' | 'high': show the coming lane for that tide). Each is [line in the game, what it becomes].
export const FILM_PATCHES = [
  // no build lights or "will be slowed" drops in a bare picture
  ['function drawDrops(G, now) {', 'function drawDrops(G, now) { if (window.__filmBare) return;'],
  ['function drawBuildLights(G, ui, now) {', 'function drawBuildLights(G, ui, now) { if (window.__filmBare) return;'],
  // no health bars or level dots in a bare picture
  ['function drawPips(t) {', 'function drawPips(t) { if (window.__filmBare) return;'],
  ['if ((e.hp < e.maxhp - 0.01 || e.shell > 0) && al > 0.5) {', 'if (!window.__filmBare && (e.hp < e.maxhp - 0.01 || e.shell > 0) && al > 0.5) {'],
  // the coming lane: thicker, brighter, and kept through the sweep
  ['var wide = Math.max(2.2, T * 0.075);', "var thick = window.__filmThick; if (thick) col = name === 'high' ? '#7fd6ff' : '#ffd66b'; var wide = Math.max(2.2, T * 0.075) * (thick ? 1.8 : 1);"],
  ["ctx.strokeStyle = 'rgba(5,10,32,0.22)'; ctx.lineWidth = wide * 3.6;", "ctx.strokeStyle = 'rgba(5,10,32,0.22)'; ctx.lineWidth = wide * (thick ? 2.6 : 3.6);"],
  ['ctx.globalAlpha = 0.92; ctx.strokeStyle = col; ctx.lineWidth = wide; ctx.stroke();', 'if (thick) { ctx.shadowColor = col; ctx.shadowBlur = T * 0.3; } ctx.globalAlpha = thick ? 1 : 0.92; ctx.strokeStyle = col; ctx.lineWidth = wide; ctx.stroke(); ctx.shadowBlur = 0;'],
  ['var next = comingTide(G);', 'var next = window.__filmLane || comingTide(G);'],
];
