// Shared by icons.mjs and ios-assets.mjs: the lighthouse on a warm lamp glow, for square icons.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'tower-lighthouse.svg');

// The game art carries its own big halo, which reaches outside the 256 viewBox and is cut flat when used as an <img>.
// Drop it (from this copy only) and draw the glow in CSS instead.
const src = fs.readFileSync(file, 'utf8').replace(/<metadata[\s\S]*?<\/metadata>/g, '');
const bare = src.replace(/<circle[^>]*fill="url\(#bigHalo\)"[^>]*\/>/, '');
if (bare === src) throw new Error('bigHalo circle not found in tower-lighthouse.svg');
const light = 'data:image/svg+xml;base64,' + Buffer.from(bare).toString('base64');

export const BG = 'radial-gradient(circle at 50% 78%, #1d3a6b 0%, #0f1d3d 55%, #0A1226 100%)';
const LAMP_Y = 58, ART_MID = 123.5, ART_H = 237; // in the 256 viewBox; the drawing runs from y=5 to y=242

// Lighthouse plus glow on a size x size canvas. `fill` is the drawing's height as a share of the canvas, `drop` moves it
// down (also a share). The glow is centred on the lamp and reaches exactly 0 at the nearest edge.
export function lighthouse(size, fill, drop = 0) {
  const box = size * fill * 256 / ART_H;
  const left = (size - box) / 2, top = size * (0.5 + drop) - box * ART_MID / 256;
  const x = size / 2, y = top + box * LAMP_Y / 256;
  const r = Math.floor(Math.min(x, y, size - x, size - y));
  const stops = [[0, .95], [14, .78], [28, .54], [42, .34], [56, .19], [70, .09], [84, .03], [100, 0]]
    .map(([at, a]) => `rgba(255,${at < 30 ? 205 : 183},${at < 30 ? 120 : 90},${a}) ${at}%`).join(',');
  return `<div style="position:absolute;left:${x - r}px;top:${y - r}px;width:${2 * r}px;height:${2 * r}px;background:radial-gradient(circle closest-side,${stops})"></div>` +
    `<img src="${light}" style="position:absolute;left:${left}px;top:${top}px;width:${box}px;height:${box}px">`;
}
