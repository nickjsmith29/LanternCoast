// Joins recorded shots into a CrazyGames preview video: cover first, then cuts only. No sound, text or speed change.
//   node tools/capture/store-cut.mjs --dir DIR --format 16x9|2x3 --cover cover.png [--crf 17]
// DIR holds the <shot>-<format>.mp4 files of `capture.mjs record ... --no-quick-tide`. The cover must already be the
// size of the video (1920x1080 or 1080x1620). See README.md, Store videos.
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { FORMATS } from './shots.mjs';

const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv[i + 1]; };
const dir = opt('dir'), format = opt('format'), cover = opt('cover'), crf = opt('crf', '17');
if (!dir || !cover || !['16x9', '2x3'].includes(format)) { console.error('usage: store-cut.mjs --dir DIR --format 16x9|2x3 --cover cover.png [--crf 17]'); process.exit(2); }

const COVER = 6; // frames: the cover is the first picture, then straight into play
// [shot, first recorded frame, frames] at 60 a second
const CUTS = [
  ['n4-wave7-fight', 0, 165], ['n4-wave3-preview', 45, 120], ['n4-tide', 0, 185], ['n4-move', 10, 175],
  ['n4-wave4-fire', 20, 165], ['n7-burst', 5, 145],
  ['n12-oldfog', 190, 168] // from just before the turn to the last clear look at the Old Fog in the high water
];
const probe = (file, what) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', `stream=${what}`, '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim();
const [W, H] = FORMATS[format];
if (probe(cover, 'width,height') !== `${W},${H}`) { console.error(`the cover must be ${W}x${H}`); process.exit(2); }
const inputs = ['-loop', '1', '-framerate', '60', '-t', '1', '-i', cover];
let graph = `[0]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1,trim=end_frame=${COVER},setpts=PTS-STARTPTS[v0];`;
CUTS.forEach(([shot, from, n], i) => {
  const file = path.join(dir, `${shot}-${format}.mp4`);
  if (+probe(file, 'nb_frames') < from + n) throw new Error(`${file} is too short`);
  inputs.push('-i', file);
  graph += `[${i + 1}]trim=start_frame=${from}:end_frame=${from + n},setpts=PTS-STARTPTS,setsar=1[v${i + 1}];`;
});
graph += [...CUTS, 0].map((_, i) => `[v${i}]`).join('') + `concat=n=${CUTS.length + 1}:v=1[o]`;
const out = path.join(dir, `lantern-coast-store-video-${format}.mp4`);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', graph, '-map', '[o]', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', crf,
  '-pix_fmt', 'yuv420p', '-r', '60', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log(`${out}: ${probe(out, 'width,height')}, ${+probe(out, 'nb_frames') / 60} s`);
