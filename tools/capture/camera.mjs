// The moving camera. The page paints the scene once, at one large fixed tile size, and every picture is a sub-pixel
// crop of that painting scaled down. So nothing is drawn differently at another zoom: same art, same palette, same
// line weight, and a move from a close-up to the tide view stays one game. Presets are in shots.mjs.
export const CAM_TILE = 130, CAM_DPR = 2; // css px per board tile: 260 painted px, the closest zoom any camera may ask for
const COLS = 16, ROWS = 8, PAINT = 13; // the served copy paints the coast 14 tiles past the board; stay inside it

const ease = (k) => k * k * k * (k * (k * 6 - 15) + 10); // still at both ends, no jerk
// keys: [[frame, {t, cx, cy}], ...]; t = output px per tile, cx, cy = the board point at the middle of the picture
export function camAt(keys, frame) {
  let i = 0; while (i < keys.length - 1 && frame >= keys[i + 1][0]) i++;
  const [f0, a] = keys[i], [f1, b] = keys[i + 1] || keys[i];
  if (frame <= f0 || f1 === f0) return a;
  const e = ease((frame - f0) / (f1 - f0)), t = Math.exp(Math.log(a.t) + (Math.log(b.t) - Math.log(a.t)) * e);
  // while zooming, the centre moves so that one board point stays put on screen: a straight push or pull, no swerve
  const w = Math.abs(b.t - a.t) > 0.5 ? (1 / a.t - 1 / t) / (1 / a.t - 1 / b.t) : e;
  return { t, cx: a.cx + (b.cx - a.cx) * w, cy: a.cy + (b.cy - a.cy) * w };
}

// How much coast has to be painted round the board for these pictures, in tiles (the same on both sides, so the
// game's edge shading stays even). Throws rather than ever showing where the painting ends.
export function margins(tracks, sizes, frames) {
  // At least this much, so that every preset's pictures come from the same painting (the painted pebbles and waves
  // depend on how far it reaches), and the shading the game puts on the screen's sides stays off the board.
  let mx = 3, my = 4;
  for (const [format, keys] of Object.entries(tracks)) {
    const [W, H] = sizes[format];
    for (let f = 0; f <= frames; f++) {
      const { t, cx, cy } = camAt(keys, f);
      if (t > CAM_TILE * CAM_DPR + 1e-6) throw new Error(`${format}: a zoom of ${t.toFixed(0)} px a tile is closer than the ${CAM_TILE * CAM_DPR} painted`);
      mx = Math.max(mx, Math.ceil(Math.max(W / t / 2 - cx, cx + W / t / 2 - COLS) + 0.5));
      my = Math.max(my, Math.ceil(Math.max(H / t / 2 - cy, cy + H / t / 2 - ROWS) + 0.5));
    }
  }
  if (mx > PAINT || my > PAINT) throw new Error(`the picture would reach ${Math.max(mx, my)} tiles past the board, further than the painting (${PAINT})`);
  return { mx, my };
}

// Runs in the page: cuts each wanted picture out of the canvas the game painted.
export function grabInPage(wanted) {
  const { LCR } = window, L = LCR.L, src = document.getElementById('scene');
  if (LCR.backend() !== '2d') throw new Error('the camera reads the canvas drawing only');
  const keep = (window.__lccamOut = window.__lccamOut || {});
  return wanted.map(({ format, W, H, t, cx, cy }) => {
    const k = L.T * L.dpr / t, sw = W * k, sh = H * k;
    const sx = (L.ox + cx * L.T) * L.dpr - sw / 2, sy = (L.oy - L.cy + cy * L.T) * L.dpr - sh / 2;
    if (sx < -0.01 || sy < -0.01 || sx + sw > src.width + 0.01 || sy + sh > src.height + 0.01) throw new Error(`${format}: the crop leaves the painted canvas`);
    const c = keep[format] || (keep[format] = Object.assign(document.createElement('canvas'), { width: W, height: H }));
    const x = c.getContext('2d', { alpha: false });
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(src, sx, sy, sw, sh, 0, 0, W, H);
    return c.toDataURL('image/png').slice('data:image/png;base64,'.length);
  });
}

// Runs in the page: how wide each tower on the board is painted, as a share of its tile (solid paint, not its shadow).
export function paintedInPage() {
  const { LCR, App } = window, out = {};
  for (const type of new Set(App.G.towers.map((t) => t.type))) {
    const c = LCR.Art.spr[`tower-${type}`], d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let a = c.width, z = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 160) { a = Math.min(a, x); z = Math.max(z, x); }
    out[type] = (z - a + 1) / c.width;
  }
  return out;
}

// Runs in the page: what a close-up should look at, for a shot that does not say: the tower and fog nearest each
// other, a crawler first.
export function focusInPage() {
  const { App } = window, G = App.G;
  let best = null;
  for (const t of G.towers) for (const e of G.enemies) {
    if (e.dead || !(e.x > 0 && e.x < 16 && e.y > 0 && e.y < 8)) continue;
    const d = Math.hypot(e.x - t.x, e.y - t.y) - (e.type === 'crawler' ? 1 : 0);
    if (!best || d < best.d) best = { d, cx: (t.x + e.x) / 2, cy: (t.y + e.y) / 2 };
  }
  return best ? { cx: best.cx, cy: best.cy } : G.towers[0] ? { cx: G.towers[0].x, cy: G.towers[0].y } : { cx: 8, cy: 4 };
}
