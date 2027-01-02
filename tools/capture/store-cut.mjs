// Joins recorded shots into a CrazyGames preview video: cover first, then cuts only. No sound, text or speed change.
//   node tools/capture/store-cut.mjs --dir DIR --format 16x9|2x3 --cover cover.png [--crf 17]
// DIR holds the <shot>-<format>.mp4 files of `capture.mjs record ... --no-quick-tide`. The cover must already be the
// size of the video (1920x1080 or 1080x1620). See README.md, Store videos.
//   ... --keep approved.mp4 [--preset slow --crf 20 --maxrate 3050k --bufsize 6000k]
// changes only the last shot: every frame before it is copied from approved.mp4 without encoding it again (so give the
// settings that file was made with). Only the last shot has to be in DIR, and no cover is needed.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { FORMATS } from './shots.mjs';

const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv[i + 1]; };
const dir = opt('dir'), format = opt('format'), cover = opt('cover'), crf = opt('crf', '17');
const keep = opt('keep'), maxrate = opt('maxrate'), bufsize = opt('bufsize');
if (!dir || !(cover || keep) || !['16x9', '2x3'].includes(format)) { console.error('usage: store-cut.mjs --dir DIR --format 16x9|2x3 --cover cover.png [--crf 17]'); process.exit(2); }

const COVER = 6; // frames: the cover is the first picture, then straight into play
// [shot, first recorded frame, frames] at 60 a second
const CUTS = [
  ['n4-wave7-fight', 0, 165], ['n4-wave3-preview', 45, 120], ['n4-tide', 0, 185], ['n4-move', 10, 175],
  ['n4-wave4-fire', 20, 165], ['n7-burst', 5, 145],
  ['n12-oldfog-clear', 0, 156] // the blue line, the turn, the water coming in round the Old Fog; stops on a clear look at it
];
const probe = (file, what) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', `stream=${what}`, '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim();
const [W, H] = FORMATS[format];
const X264 = ['-an', '-c:v', 'libx264', '-preset', opt('preset', 'medium'), '-crf', crf, ...(maxrate ? ['-maxrate', maxrate, '-bufsize', bufsize] : []),
  '-pix_fmt', 'yuv420p', '-r', '60', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
const out = path.join(dir, `lantern-coast-store-video-${format}.mp4`);
if (keep) { replaceLast(); process.exit(0); }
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
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', graph, '-map', '[o]', ...X264, '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log(`${out}: ${probe(out, 'width,height')}, ${+probe(out, 'nb_frames') / 60} s`);

function replaceLast() {
  const [shot, from, n] = CUTS.at(-1), head = COVER + CUTS.slice(0, -1).reduce((a, c) => a + c[2], 0), file = path.join(dir, `${shot}-${format}.mp4`);
  if (path.resolve(keep) === path.resolve(out)) throw new Error('--keep and the new video are the same file');
  if (+probe(file, 'nb_frames') < from + n) throw new Error(`${file} is too short`);
  // the first `head` packets must be exactly the first `head` pictures, or the cut would drop or repeat one
  const pts = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', keep], { encoding: 'utf8' }).trim().split('\n').map((t) => Math.round(parseFloat(t) * 60));
  if (Math.max(...pts.slice(0, head)) !== head - 1) throw new Error(`${keep} cannot be cut at frame ${head} without encoding it again`);
  const a = path.join(dir, `.keep-${format}.mp4`), b = path.join(dir, `.last-${format}.mp4`), list = path.join(dir, `.join-${format}.txt`);
  const ff = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
  ff('-i', keep, '-map', '0:v', '-c', 'copy', '-frames:v', String(head), a);
  ff('-i', file, '-vf', `trim=start_frame=${from}:end_frame=${from + n},setpts=PTS-STARTPTS,setsar=1`, ...X264, b);
  const header = (f) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_data_hash', 'md5', '-show_entries', 'stream=extradata_hash', '-of', 'csv=p=0', f], { encoding: 'utf8' });
  if (header(a) !== header(b)) // one decoder header serves both parts; another --preset or --crf changes it, another --maxrate does not
    throw new Error('the two parts were encoded with different settings');
  fs.writeFileSync(list, [a, b].map((f) => `file '${path.resolve(f)}'\n`).join(''));
  ff('-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out);
  // decoded pictures of the kept part, old file against new
  const md5 = (f) => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-frames:v', String(head), '-f', 'framemd5', '-'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split(',').pop().trim());
  const x = md5(keep), y = md5(out);
  if (x.length !== head || x.some((h, i) => h !== y[i])) throw new Error('the kept part changed');
  // and the new part must decode inside the joined file exactly as it does alone
  const all = (f) => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'framemd5', '-'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split(',').pop().trim());
  const last = all(b), joined = all(out).slice(head);
  if (last.length !== n || joined.length !== n || last.some((h, i) => h !== joined[i])) throw new Error('the new part does not decode the same once joined');
  for (const f of [a, b, list]) fs.unlinkSync(f);
  console.log(`${out}: ${probe(out, 'width,height')}, ${probe(out, 'nb_frames')} frames, the first ${head} identical to ${path.basename(keep)}`);
}
