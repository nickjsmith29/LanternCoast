# Lantern Coast: first playable build spec

Browser tower defense, landscape phone first (16x8 board; a "turn your phone sideways" overlay covers portrait). Cozy harbor village at night; you keep the
lighthouse and defend against cute fog sprites rolling in from the sea.
Targets: single HTML page < 5 MB, loads < 3 s, playable immediately on load (no menu first),
runs of 15 waves, about 8-12 min at 1x speed.

## Tech
- Plain JS, HTML5 canvas, no libraries, no bundler. Classic scripts.
- `src/sim.js`: pure game logic (no DOM). Must run in Node (`module.exports` guard) so a headless
  balance harness can play it. Deterministic given a seed (use a seeded PRNG everywhere, never Math.random in sim).
- `src/render.js`, `src/ui.js`, `src/main.js` (or similar split): canvas drawing, input, HUD, overlays, audio.
- `index.html` loads `src/*.js` and SVGs from `assets/` for local dev (`python3 -m http.server`).
- `tools/build.mjs` (Node, no deps): produces `dist/lantern-coast.html`, ONE self-contained file: inline CSS+JS,
  every SVG inlined as a data: URI (strip the `<metadata>...</metadata>` block and the `xmlns:c2pa` attribute first).
  No external requests (the play counter aside): Fredoka and Nunito ship inside the page, from assets/fonts.
- Hosting is a sandboxed iframe: no alert/confirm/prompt, no Web Share, clipboard writeText only from a click (catch errors),
  localStorage may throw (wrap in try/catch, game must work without it). Audio only after a user gesture.
- Canvas sized to its container with devicePixelRatio (cap at 2). Rasterize each SVG once at load to an
  offscreen canvas at the needed pixel size.

## Assets (copy into repo `assets/`)
Source: /mnt/project-files/lantern-coast/art/ (read its README.md). Towers/enemies/house drawn at 2x;
tiles 64. Bell Buoy tower is drawn on water and may only be placed on shallow-water tiles.
tile-sand / tile-sand-flooded are the low/high tide pair. Palette: outline navy #0A1226, warm = player, cool/glowing = enemy.
Fonts Fredoka (headings/numbers) + Nunito (body).

## Layout (landscape, superseded the portrait layout)
- Board: 16 cols x 8 rows, all rows visible, tile size T = floor(min(width / 16, height / 8)) after the rails (main.js layout()).
  T >= 40 at 750x342 (Safari) and 46 at 844x390 (full screen). Board is vertically centered.
- Left rail (>= 54px, grows up to 72px): HUD chips stacked (lives, shells, wave, tide), pause, speed, menu.
- Right rail: Lantern Burst meter, Storm Bell, wave button, tower tray (scrolls vertically).
- The tower and lens panels float over the board (top or bottom, away from the selected tower).
- Short screens (max-height 600px): menus, cards and night select go two-column (style.css, last block).
- Portrait: #rotate overlay, game loop paused. orientation.lock('landscape') is tried after the first tap.
- Routes enter from the top or right edge and leave left, right or bottom; the two tide routes share an entry trunk.
- All touch targets >= 40px. Pointer events; touch-action:none on the canvas.

## Map (terrain, col 0..7 left to right, row 0..12 top to bottom)
```
r0  DDDDDDDD     D deep water (not buildable)
r1  WWWWWWWW     W shallow water (Bell Buoy only)
r2  SSSRSWWK     S sand: buildable; FLOODS at high tide
r3  SSSSSWWW     R rock: buildable, never floods
r4  SSSSSWWK     K dock: buildable, never floods, works at both tides
r5  SRSSSKWW     G grass: buildable
r6  SSSSSWWW     H house (decor-house): not buildable; village
r7  GGGGGGGG     L lighthouse 2x2 (tower-lighthouse at 128x128 game size), not buildable
r8  GGGGGGGG
r9  GHGGGGGG
r10 GGGGGGLL
r11 HGGGHGLL
r12 GHGGGHGG
```
Routes (tile-center waypoints; enemies spawn just above row 0, exit below row 12 = village; a leak costs lives):
- LOW tide route (beach): (1,-1) (1,3) (4,3) (4,5) (2,5) (2,8) (3,8) (3,13)
- HIGH tide route (sea lane): (6,-1) (6,8) (3,8) (3,13)
Every cell on either route is never buildable. Render route cells: on sand use tile-path at low tide and
tile-sand-flooded at high tide; on grass always tile-path; lane cells in water show a subtle current/flow
animation when that route is active. Show the active route clearly (faint glowing dotted arrows); during the
wave before a tide turn, also show the upcoming route as a ghost plus a banner "Tide turns next wave".
Houses: 5 decor houses. Their windows are dark until rebuilt in the village meta (see below); lit houses glow.
Add a few decor-lamp posts along the land road for atmosphere (not on route cells; decoration only).

## The Tide (signature mechanic)
- Tide changes at the start of waves 4, 7, 10, 13: waves 1-3 low, 4-6 high, 7-9 low, 10-12 high, 13-15 low.
- High tide: all S tiles (incl. route cells on sand) render as tile-sand-flooded with a 1.5 s animated
  transition (water creeping in). Towers on S tiles are "waterlogged" (updated in Round 1, see decisions.md): they keep firing at x0.6 rate,
  drawn with a blue tint and water ripples. Docks, rocks, grass, water towers unaffected.
- The enemy route switches accordingly. Tide only changes between waves, never with enemies on the map.
- Can't build on S tiles during high tide (they're underwater).

## Lighthouse beam (hands-on action)
- Origin: the lighthouse lamp (about tile coords x=7.0, y=10.2). The player presses and drags anywhere on the
  board where they're not placing a tower: the beam points from the lamp toward the finger while held.
- Cone: half-angle 13 deg, range 14 tiles (covers the board). Draw it as a warm translucent wedge (fx-beam can be
  used as a texture or just draw a gradient wedge) that brightens the night overlay.
- Effects on enemies inside: slowed 40%, revealed (snuffers become targetable), 8 dmg/s.
- Heat: rises 1/4 per second while on (4 s to full), cools 0.4/s when off. At 100% it overheats: shuts off and
  can't be used until heat falls to 0 (meter turns red, shows "Overheated"). Village upgrade improves cooling.
- Tap vs drag: pointerdown on a tile with a placed tower and release within 250 ms with < 10 px movement = select
  that tower. Otherwise a press that moves or holds = beam. While in "placing" mode a tap places instead.

## Towers
Costs in shells. Sell refunds 70% of total spent. 3 levels (base + 2 upgrades). Show range circle when placing
or selected. Fire projectiles with the fx-* sprites. Targeting: first (furthest along route) among targetable
enemies in range.
| Tower | Tiles | Cost | L1 | L2 (+cost) | L3 (+cost) |
| --- | --- | --- | --- | --- | --- |
| Harpoon (tower-harpoon, fx-harpoon) | land (S,R,K,G) | 50 | dmg 14, 1.4/s, range 2.6 | +60: dmg 24, 1.6/s | +110: dmg 40, 1.8/s, range 3.0, ignores armor |
| Net (tower-net, fx-net) | land | 60 | dmg 4, 0.8/s, range 2.2, splash 0.8, slow 45% 1.6 s | +60: slow 55% 2 s, splash 1.0 | +100: dmg 10, slow 60%, range 2.6 |
| Mortar (tower-mortar, fx-burst) | land | 100 | dmg 35, 0.45/s, range 3.6, min range 1.0, splash 1.1 | +90: dmg 60 | +150: dmg 95, splash 1.4 |
| Bell Buoy (tower-bell, fx-bell-ring) | W only (not route cells) | 100 | pulse every 1.5 s: dmg 12 to all in range 1.7; constantly reveals hidden enemies in range | +80: dmg 20, range 1.9 | +130: dmg 32, pulse also stuns 0.3 s |
Bell Buoy is LOCKED in the first run; unlocked by rebuilding the Chapel (village). Shop card shows a lock
and "Rebuild the Chapel" when locked.
Slow effects don't stack; strongest active slow applies (beam slow combines multiplicatively with net slow, floor 25% speed).

## Enemies
HP scales by x(1 + 0.12*(wave-1)) (daily rules may change). Speed in tiles/s. Health bar above each enemy when damaged.
Enemies glow (draw them after the night overlay so they read as cool lights in the dark). Small bob/wobble animation.
| Enemy | Sprite | HP | Speed | Reward | Lives cost | Trait |
| --- | --- | --- | --- | --- | --- | --- |
| Wisp | enemy-wisp | 30 | 1.6 | 4 | 1 | fast |
| Puff | enemy-puff | 110 | 0.75 | 9 | 2 | tanky |
| Crawler | enemy-crawler | 60 | 1.1 | 7 | 1 | armor 6 (flat reduction per hit, min 1; Net splash, the beam and L3 Harpoon ignore it) |
| Snuffer | enemy-snuffer | 45 | 1.3 | 8 | 1 | hidden: towers can't target it unless revealed by beam or a Bell Buoy in range; drawn at 35% alpha when hidden; snuffs out decor lamps it passes (cosmetic, relit at wave end) |
| Fog Whale | enemy-fogwhale | 1500 | 0.45 | 80 | 10 | boss, armor 2, drawn at 128x96 game size |

## Waves (15) and economy
Start: 20 lives, 130 shells. Wave clear bonus: 20 + wave (+10 on waves 1-5, +6 on waves 6-10). Calling the next wave early gives +1 shell per
remaining countdown second. Between waves a 10 s countdown auto-starts the next wave, EXCEPT before wave 1 and
during tutorial waves (1-3), which wait for the Next Wave button. Waves should last ~30-45 s at 1x.
Suggested composition (groups run in sequence; tune with the harness):
1: 8 wisp. 2: 10 wisp, 3 puff. 3: 12 wisp, 5 puff. 4 (first high tide): 10 wisp, 6 crawler.
5: 8 crawler, 6 puff. 6: 14 wisp, 5 snuffer, 4 puff. 7: 10 crawler, 8 snuffer.
8: 20 wisp fast burst, 8 puff. 9: 10 puff, 10 crawler, 6 snuffer. 10 (high): 1 fog whale + 12 wisp.
11: 14 crawler, 10 snuffer. 12: 16 puff, 12 wisp. 13: 18 crawler, 12 snuffer, 10 wisp.
14: 20 puff, 14 snuffer. 15: 2 fog whales + mixed escort.
Balance target (verify with the harness): a sensible automated strategy wins with some lives lost; a
do-nothing-but-1-tower strategy loses around wave 3-5; first-time human should usually reach wave 9+.

## Tutorial (first run only, tracked in localStorage)
One idea per wave, shown as a small speech bubble from the lighthouse keeper + pulsing highlight:
- Before wave 1: "Tap a tower, then a glowing tile to build." Highlight shop and valid tiles. After first tower:
  "Press play when ready."
- Before wave 2: "Tap your tower to upgrade it."
- Before wave 3: "Hold and drag on the sea to aim the lighthouse beam. It slows fog and reveals hidden sprites. Don't let it overheat."
- Before wave 4: "High tide! The fog takes the sea lane. Sand towers get waterlogged and fire slower."
- Before wave 6 (first snuffer): "Snuffers hide in the dark. Light them up with the beam."
Bubbles dismiss on tap or automatically after the player does the action.

## Second Tide (rewind)
Snapshot state at the start of each wave (wave index, shells, lives, towers with type/level/cell/spent, tide).
When lives hit 0: overlay "The fog reached the village" with "Second Tide: rewind to wave N-1" (uses the one rewind
per run; restores the snapshot taken at the start of wave max(1, N-1), in build phase) and "End run".
If already used, only results.

## End of run, stars, village (meta)
- Results overlay: Victory / Defeat, waves cleared, lives left, 3 stars for this map: win; win with >= 15 lives;
  win without rewind. Pearls earned (meta currency): 1 per wave cleared + 10 on win (+5 for a Daily Tide run).
  Buttons: Play again, Daily Tide, Village. Keep best stars in localStorage.
- Village screen (overlay): 5 buildings matching the 5 houses on the map; rebuilding lights that house on the map.
  Chapel (25 pearls): unlocks Bell Buoy. Net Loft (15): +30 starting shells. Lamplighters (20): beam cools 35% faster.
  Sea Wall (20): +5 lives. Shipwright (30): towers on docks and rocks get +15% range.
  First run pays ~15-25 pearls so the player can rebuild one or two things right away (show "Next: rebuild the Chapel to unlock the Bell Buoy").
- A menu (HUD button / pause) has: Resume, Restart, Daily Tide, Village, Sound on/off.

## Daily Tide

(Removed on 2026-12-26 and replaced by Uncharted Coast. Kept here as history, see docs/decisions.md.)
- Seed = local date YYYY-MM-DD hashed. Same map. Pick 2 rules from a list of ~8 with the seeded RNG, e.g.
  Spring Tide (tide turns every 2 waves), Thick Fog (+1 snuffer group in each wave from 3), Swift Fog (+20% speed),
  Lean Harvest (start with 75% shells), Bountiful Sea (+30% rewards, towers +20% cost), Bright Beam (beam cools 2x),
  Heavy Fog (+25% HP), Calm Night (wave bonus +50%). Wave compositions get seeded variation (+/-20% counts, a type swap).
- Daily runs: no tutorial, Bell Buoy available regardless. Score = 100 x waves cleared + 20 x lives + 500 if won.
  Save personal best per date and overall in localStorage.
- Results show a Copy button with a shareable text like:
  "Lantern Coast · Daily Tide 2026-12-18\nSpring Tide · Swift Fog\nWave 12/15 · 7 lives\n🟨🟨🟨🟨🟨🟨🟨🟨🟨🟨🟨🟨⬛⬛⬛\nScore 1340"
  (one square per wave: lit square cleared, dark not reached). Show "Copied" feedback; if clipboard fails, select the text in a box.

## Feel and polish (important; Nick found an earlier art pass amateurish)
- Night atmosphere: draw the scene, then a dark blue overlay (rgba(5,10,30,~0.45)) on an offscreen canvas with
  'destination-out' radial light holes at the lighthouse, lit houses, lamps, towers and the beam; then draw enemies,
  projectiles and effects on top. Animated water (shimmer offset), gentle tower idle animation, hit flashes,
  small particle bursts on kills, floating "+N" shells text, screen shake on boss arrival and on life loss (small).
- Placement ghost: valid tiles glow softly while placing; invalid tiles red tint; range circle.
- Speed toggle 1x/2x; pause stops the sim.
- Tiny WebAudio synthesized sounds (place, shoot per type, pop on kill, bell chime, tide whoosh, leak thud, win/lose
  jingles), muted toggle saved; never play before first user gesture.
- 60 fps on a mid phone: avoid per-frame allocations in hot loops; rasterized sprites only.

## Deliverables
- Repo files as above, `README.md` with how to run, build, play, and controls; `docs/decisions.md` listing choices made.
- `tools/sim-harness.mjs`: runs sim headless with a few scripted strategies, prints waves reached / lives per strategy.
- `tools/smoke.mjs`: Playwright (require('playwright'), chromium.launch(), no install) loads dist file at 390x844,
  places towers via clicks, starts waves, drags beam, runs at 2x for a while, asserts no console errors, saves screenshots
  to `shots/` (gitignored).
