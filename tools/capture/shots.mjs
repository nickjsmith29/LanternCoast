// The shots. Frame numbers count from the preset's saved state (60 frames = 1 s of play at 1x). Frames before
// `from` are played but not recorded, so that shots and sparks are already in the air when filming starts.
// Framing per format: t = output pixels per board tile (the board is 16 x 8 tiles), cx = column at the middle of
// the picture. The crop is taken from a landscape page at native resolution; nothing is scaled.
// A shot filmed through a camera preset (below, or --camera) is painted large once and scaled down instead (camera.mjs).
export const FORMATS = { '16x9': [1920, 1080], '2x3': [1080, 1620], '9x16': [1080, 1920], '9x16-band': [1080, 1920], '1x1': [1080, 1080] };

const BAND = { t: 67.5, cx: 8 }; // 9:16 tide shots: the whole board across the width
const WIDE = { t: 120, cx: 8 };  // 16:9: the whole board across the width
const FORK = { t: 154, cx: 6.5 };  // 9:16 on the fork and the water lane: columns 3 to 10

// ---- camera presets: cx, cy = the board point (in tiles) at the middle of the picture, t = output px per tile ----
// 'tide': where the two roads part. Upright and square show columns 2 to 10 (134 px a tile: the narrowest tower here,
// the net, is then painted over 8% of the frame width; a harpoon near 10%). The wide picture shows the whole board.
const FORKVIEW = { t: 134, cx: 6, cy: 4 };
export const TIDE = { '16x9': { t: 124, cx: 8, cy: 4 }, '2x3': FORKVIEW, '9x16': FORKVIEW, '9x16-band': FORKVIEW, '1x1': FORKVIEW };
// 'close': one tower, the road and fog; the point looked at comes from the shot (plan.focus) or the scene itself.
export const CLOSE_T = { '16x9': 260, '2x3': 240, '9x16': 240, '9x16-band': 240, '1x1': 240 };
// 'boss': the Old Fog large enough to know at 200 px wide, with the shoreline and the water coming in round it
const BOSS_T = { '16x9': 200, '2x3': 165, '9x16': 165, '9x16-band': 165, '1x1': 165 };
const close = (f, focus) => ({ t: CLOSE_T[f], cx: focus.cx, cy: focus.cy });
const MOVE_FRAMES = 108; // 1.8 s
// each preset gives a format's keyframes [frame, {t, cx, cy}]
export const CAMERAS = {
  tide: (f) => [[0, TIDE[f]]],
  close: (f, focus) => [[0, close(f, focus)]],
  boss: (f, focus) => [[0, f === '16x9' ? { t: BOSS_T[f], cx: focus.cx, cy: focus.cy }
    : { t: BOSS_T[f], cx: focus.cx - 0.32, cy: focus.cy + 0.9 }]], // tall: lower, for less empty sea, and left, so the column of towers is whole
  move: (f, focus, shot) => [[shot.from + 15, close(f, focus)], [shot.from + 15 + MOVE_FRAMES, TIDE[f]]],
  // ad-take's own: the close-up, then one pull back that lands just after the Burst and stays. Upright and square stop
  // a column west of 'tide', so the next wave is whole as it walks in down the left-hand road.
  take: (f, focus, shot, plan) => {
    const wide = f === '16x9' ? TIDE[f] : { ...TIDE[f], cx: 5.2 }, near = close(f, focus), land = plan.cast.frame + 18;
    return [[0, near], [land - MOVE_FRAMES + 12, near], [land + 12, wide]];
  },
};

export const SHOTS = {
  'n4-wave7-fight': { from: 60, to: 240, still: (p) => p.still,
    frame: { '16x9': { t: 150, cx: 6.4 }, '2x3': { t: 135, cx: 5 }, '9x16': { t: 165, cx: 4.8 } } },
  'n4-wave3-preview': { from: 60, to: 225, still: () => 150,
    frame: { '16x9': WIDE, '2x3': { t: 134, cx: 6 }, '9x16': BAND } },
  'n4-tide': { from: 0, to: 200, still: () => 80,
    frame: { '16x9': WIDE, '2x3': { t: 134, cx: 6 }, '9x16': BAND } },
  'n4-move': { from: 0, to: 200, still: () => 105, move: true,
    frame: { '16x9': WIDE, '2x3': { t: 124, cx: 9.8 }, '9x16': { t: 120, cx: 9.8 } },
    actions(p) {
      const { from, to } = p.move, path = [];
      for (let i = 1; i <= 45; i++) { const k = i / 45, e = k * k * (3 - 2 * k); path.push([70 + i, { hover: [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e] }]); }
      return [[25, { tap: from }], [55, { button: '#b-haul' }], ...path, [130, { tap: to }]];
    } },
  'n4-wave4-fire': { from: 30, to: 270, still: (p) => p.firstShot + 45,
    frame: { '16x9': { t: 135, cx: 11 }, '2x3': { t: 135, cx: 9.8 }, '9x16': { t: 145, cx: 9.6 }, '9x16-band': BAND } },
  'n7-burst': { from: 40, to: 240, still: (p) => p.cast.frame + 30,
    // the tight crops follow the Burst
    frame: { '16x9': WIDE, '2x3': (p) => ({ t: 150, cx: p.cast.x }), '9x16': (p) => ({ t: 165, cx: p.cast.x }) },
    actions: (p) => [[p.cast.frame, { cast: [p.cast.x, p.cast.y] }]] },
  'n12-oldfog': { from: 20, to: 410, still: (p) => p.turnAt - 105,
    frame: { '16x9': WIDE, '2x3': { t: 134, cx: 4.9 }, '9x16': { t: 120, cx: 5 } } },
  // the same moment for the store videos: a night played without Mortars, Nets or Foghorns, so nothing covers the Old Fog
  // (bake.mjs, bakeOldFogClear). Filmed close, through the boss camera.
  'n12-oldfog-clear': { from: 60, to: 228, still: () => 150, camera: 'boss' },
  's3-build': { from: 0, to: 160, still: () => 60, ring: true,
    frame: { '16x9': WIDE, '2x3': { t: 150, cx: 7 }, '9x16': { t: 180, cx: 6.5 } },
    actions: (p) => [[25, { tap: [p.build.c, p.build.r] }], [85, { ring: p.build.type }]] },
  's4-nomove': { from: 20, to: 260, still: (p) => p.leakAt + 12, keepLeak: true,
    frame: { '16x9': WIDE, '2x3': { t: 98, cx: 10.5 }, '9x16': BAND } },
  // Night 10, the tide coming in before wave 7: two shots, joined by film-cut.mjs. `film`: bare board, thick coming lane.
  'n10-turn': { from: 30, to: 172, still: () => 60, film: true, lane: 'high', frame: { '16x9': WIDE, '9x16': FORK } },
  'n10-lane': { from: 5, to: 425, still: (p) => p.cast.frame + 24, film: true, lane: 'high', frame: { '16x9': WIDE, '9x16': FORK },
    actions: (p) => [[p.cast.frame, { cast: [p.cast.x, p.cast.y] }]] },
  // one unbroken take, real rules (bake.mjs, bakeTake): the last fog of a wave in close-up, a Burst that clears the
  // board, the pull back, the tide turning, the next wave called and walking onto the water road
  'ad-take': { from: 0, to: 840, still: (p) => p.cast.frame + 24, film: true, lane: 'off', camera: 'take', quickTide: true,
    actions: (p) => [[p.cast.frame, { cast: [p.cast.x, p.cast.y] }], [p.call.frame, { button: '#b-next' }]] },
};
