// What is being filmed: the packed page, its hash and version, the repo commit, and its own copy of the game rules.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.join(HERE, '..', '..');
export const DEFAULT_BUILD = path.join(REPO, 'dist-cg', 'pack', 'index.html'); // node tools/cg-pack.mjs

export function readBuild(file) {
  file = path.resolve(file || DEFAULT_BUILD);
  if (!fs.existsSync(file)) throw new Error(`no packed game at ${file} (run: node tools/cg-pack.mjs, or pass --build PATH)`);
  const bytes = fs.readFileSync(file), html = bytes.toString('utf8');
  const version = /window\.LC_CONFIG=\{.*?"version":"([^"]+)"/.exec(html)?.[1];
  if (!version) throw new Error(`${file} is not a packed Lantern Coast page (no LC_CONFIG version)`);
  const git = (...a) => { try { return execFileSync('git', ['-C', REPO, ...a]).toString().trim(); } catch { return null; } };
  return { file, html, sha256: createHash('sha256').update(bytes).digest('hex'), version, commit: git('rev-parse', 'HEAD'), srcDirty: !!git('status', '--porcelain', '--', 'src', 'index.html', 'assets') };
}

// The rules as the packed page carries them, written out so Node can run them (the bots in tools/playtest/ use them).
export function extractSim(build, dir) {
  const code = build.html.split('<script>').map((x) => x.split('</script>')[0]).find((x) => x.includes('pure game logic'));
  if (!code) throw new Error('cannot find the game rules in the packed page');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `sim-${build.sha256.slice(0, 8)}.js`);
  fs.writeFileSync(file, code.replace(/<\\\/script/gi, '</script'));
  return file;
}
