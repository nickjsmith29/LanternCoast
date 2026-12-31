# Capture mode (store videos and social shots)

Injected from outside by Playwright into a packed build. Nothing in `src/` knows about it and the packed file on disk
is never changed (`selfcheck` confirms it holds none of the tool's names). Needs Playwright's Chromium and `ffmpeg`.

```
node tools/cg-pack.mjs                                  # -> dist-cg/pack/index.html (or pass --build PATH below)
node tools/capture/capture.mjs bake                     # reach and save every shot's state (about 20 s)
node tools/capture/capture.mjs selfcheck                # run after bake
node tools/capture/capture.mjs stills                   # one still per shot and format + contact sheets
node tools/capture/capture.mjs record --shot n4-tide --format 16x9
```

Options: `--out DIR` (default `/tmp/capture`), `--shot a,b`, `--format 16x9,2x3,9x16,9x16-band`, `--seconds N`,
`--show-ui` (keep menus, HUD, tips, banners and floating numbers), `--no-marks` (also hide the towers' level pips,
"will be slowed" drops and Lamp Post glow).

Output: `presets/*.json`, `stills/<format>/*.png`, `contact-<format>.png`, `<shot>-<format>.mp4` with a `.json` beside it.
Video is h264, yuv420p, 60 fps at 1x, no audio. Allow about 15 s of rendering per second of film.

## Shots

| name | what | formats to film |
| --- | --- | --- |
| `n4-wave7-fight` | Night 4, last wave | 16x9, 2x3 |
| `n4-wave3-preview` | end of wave 3, dotted line of the next road | 16x9, 2x3 |
| `n4-tide` | low to high tide, card already picked (S1) | 16x9, 2x3, 9x16 (full-width band) |
| `n4-move` | the free move, through the tower panel's Move button and taps on the board | 16x9, 2x3, 9x16 |
| `n4-wave4-fire` | the moved tower firing (S2: `9x16-band`, then `9x16`) | all four |
| `n7-burst` | Lantern Burst on a group (S5) | 16x9, 2x3, 9x16 |
| `n12-oldfog` | the Old Fog from just above half health through the turn (S6) | 16x9, 2x3, 9x16 |
| `s3-build` | tap a lit spot, ring, tower placed | 9x16 |
| `s4-nomove` | same night, tower not moved, a life lost | 9x16 (band) |

## How the states are reached

`bake.mjs` takes the game rules out of the packed page and lets the bots in `tools/playtest/` play them at 1/60 s,
then saves the whole running game (`state.js`). Only the game's own actions are used; no lives, damage or shells are
written. Each preset records the build's SHA-256 and version, the repo commit and the seed, and is refused by any
other build: **bake again after every new build** and look at the stills again. The search is deterministic.

Night 4: a bot run is used only if waves 1 to 3 lose nothing, leaving one tower where it is loses a life in wave 4
with no Burst, and moving it from wet sand to dry grass loses none. Waves 1 to 4 of `n4-*`, `s3` and `s4` are one run,
so layouts match across cuts. The bot's own free move is held back, and wave 4 is played without a Burst both ways.
If no run qualifies, bake stops and says so; do not stage one.

## What the recorder changes in the page

- Virtual time (frames, timers, `performance.now`, `Date`, CSS animations) and seeded `Math.random`.
- A save in memory with the earlier nights won. Reduced motion off.
- The board's tile size per shot, so portrait pictures are cut from a wide page at native resolution.
- In the served copy only: the coast is painted further out (tall pictures), the lost-life number stays on the board
  when the side buttons are hidden, and the tower markers can be switched off. Each patch fails loudly if the game's
  code no longer matches.
- A card washed up by a tide turn is picked at once (Salvage if offered).

Framing and the scripted taps are in `shots.mjs`.

## Phone speed test page

```
node tools/capture/speed-page.mjs path/to/index.html [--out file.html]
```

Writes a separate page labelled TEST: one tap opens the Night 2 preparation scene, 30 s are timed in real time, then
build id, median and 95th-percentile frame time, frame count, pixel ratio and screen size fill the screen. No network,
save kept in memory. Make one from each build and compare on the same phone (sideways, Low Power Mode off). iPhone
Safari has to open it from a web address; the Files app preview does not run scripts.
