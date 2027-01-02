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
| `n12-oldfog-clear` | the same turn, close (camera `boss`), in a night played without Mortars, Nets or Foghorns, so nothing covers the Old Fog | 16x9, 2x3 |
| `s3-build` | tap a lit spot, ring, tower placed | 9x16 |
| `s4-nomove` | same night, tower not moved, a life lost | 9x16 (band) |
| `n10-turn`, `n10-lane` | Night 10: the tide coming in, then wave 7 on the water lane (joined by `film-cut.mjs`) | 16x9, 9x16 |
| `ad-take` | one unbroken take with a moving camera (see Filming camera) | 9x16, 1x1, 16x9 |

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

## Store videos (CrazyGames)

Record these seven shots in `16x9` and `2x3` with `--no-quick-tide`, then join them. Each format is filmed on its own; the
upright one is never a crop of the wide one.

```
for s in n4-wave7-fight n4-wave3-preview n4-tide n4-move n4-wave4-fire n7-burst n12-oldfog-clear; do
  node tools/capture/capture.mjs record --build $H --out DIR --shot $s --format 16x9 --no-quick-tide
done
node tools/capture/store-cut.mjs --dir DIR --format 16x9 --cover cover-1920x1080.png
```

CrazyGames wants 15 to 20 s, 1080p, 50 MB at most, no sound, no text, no cursor, no speed change, and the cover as the
first frame. The upright video needs the tall cover drawn at 1080x1620, not the 800x1200 file scaled up.

To change only the last shot of an approved video, film it alone and add `--keep approved.mp4` (usage in `store-cut.mjs`): the
frames before it are copied, not encoded again, and checked picture by picture. The store files of January 2 were made
with `--preset slow --crf 20 --maxrate 3050k --bufsize 6000k`. Lower only `--maxrate` if the file has to be smaller (7.5 MB fits in one email).

## The tide turn clip (Night 10)

```
node tools/capture/capture.mjs bake --build index.html --out DIR --only n10            # about 40 s
node tools/capture/film-cut.mjs --build index.html --out DIR --format 16x9 --stills 0,1,3.4,6,9.5   # look first
node tools/capture/film-cut.mjs --build index.html --out DIR --format 9x16             # then 16x9; a few minutes each
```

Output in `DIR/cut/`: `n10-tide-turn-<format>.mp4` (under 5 MB, crf raised from 20 until it is), `-best.mp4` (crf 14) and
a `.json` with the build, seed, what is hidden or changed, where the cut is and a beat list read from the game state.

**It is the game's own rules, with one hard cut.** Shot `n10-turn` is the last fog of wave 6 and the tide coming in.
Shot `n10-lane` is later in the same run, wave 7 on the water lane. From the first shot's state the only actions are a
player's: the washed-up card is picked, wave 7 is called 2.5 s after the turn (off screen) and one Lantern Burst is cast,
with a charge that was there. Nothing is built, upgraded or moved after the prep before wave 6, so the towers match across
the cut. The tide really turns only once wave 6 is gone and new fog needs about 15 s to reach the water road, which is why
there is a cut; do not show it as one unbroken moment. Presentation differs from play: bare board, no health bars or level
dots, thicker coming lane (`film-patches.mjs`, shared with the filming page), cropped upright picture.

## Phone speed test page

```
node tools/capture/speed-page.mjs path/to/index.html [--out file.html]
```

Writes a separate page labelled TEST: one tap opens the Night 2 preparation scene, 30 s are timed in real time, then
build id, median and 95th-percentile frame time, frame count, pixel ratio and screen size fill the screen. No network,
save kept in memory. Make one from each build and compare on the same phone (sideways, Low Power Mode off). iPhone
Safari has to open it from a web address; the Files app preview does not run scripts.

## Filming page (marketing clips)

```
node tools/cg-pack.mjs
node tools/capture/film-page.mjs dist-cg/pack/index.html --out /tmp/film/film.html
```

Writes a separate page titled "Lantern Coast filming page (staged scene)". Without `?capture` it is the game, saves
included. It works from any packed build and stops with a message if a line it changes has moved (it also bakes a
Night 4 state for `capture=real`, about 20 s).

**`?capture=flood` is staged. Players cannot see this in the game.** In the game only newly spawned fog takes the water
lane. Here, fog already walking the sand road turns onto it as the rising tide reaches it. The scene is Night 4's map with
set towers and a set crowd: about 26 fog, tougher than usual, all walking at one pace and leaving room to each other.
Before the flood the harpoon by the road pops any fog that gets far down the sand road, so the crowd stays the same size
and nobody is past the water when it comes. Do not present it as gameplay.

**`?capture=real`** stages nothing about the fog: the game's rules from the moment of Night 4's wave 3 with the most fog
on the sand (in the recorder's bot run that is only a handful). The last of them goes after about 27 s, then the tide
turns and wave 4 takes the water lane at about 31 s: cut the start off. It differs from play in that no tide card is offered, the countdown and cards never stop the
scene, and lives are topped up if they are about to run out.

Both: the player's save is not read or written, no network, muted, no health bars or level dots. An upright screen is
zoomed on columns 0 to 10 (the turn).

| parameter | effect |
| --- | --- |
| `&auto=SECONDS` | flood: start it by itself after this long |
| `&hud=1` | show the interface, health bars and level dots, and allow taps |
| `&wide=1` | upright screen: the whole board across the width, not the zoom |
| `&lane=normal` | the game's own thin lane (default: thicker, brighter, kept through the sweep) |
| `&sound=1` | sound (press a key or click once so the browser lets it play) |

| key | |
| --- | --- |
| F or Space | flood (flood mode) |
| N | call the next wave (real mode; also happens by itself after the sweep) |
| B | Lantern Burst on the thickest group, or at the mouse if it moved in the last 2 s. Flood mode always has a charge |
| R | start the scene again from the same state (stays paused if it was) |
| P | pause |
| H | show or hide the interface |

Film it and test it (virtual clock, same encoder as above):

```
node tools/capture/film-shoot.mjs /tmp/film/film.html --flood 2.5      # flood, 16x9 and 9x16, 10 s, 60 fps
node tools/capture/film-shoot.mjs /tmp/film/film.html --mode real --format 16x9 --seconds 38 --burst 35
node tools/capture/film-shoot.mjs /tmp/film/film.html --stills 1,4.3,6.9   # stills first: rendering is slow
node tools/capture/film-test.mjs dist-cg/pack/index.html /tmp/film/film.html
```

Also `--flood S` (3), `--burst S` (6.5), `--query "&lane=normal"`, `--crf N` (21), `--out DIR`.

## Filming camera

One moving camera for every zoom. The page paints the scene once at 260 px a board tile, with the coast painted round
the board, and each picture is a sub-pixel crop of that canvas scaled down (`camera.mjs`). So a close-up and the tide
view have the same art, palette and line weight. At the same size a crop is pixel for pixel the browser's screenshot of
the same painting. It reads the classic canvas drawing only, without the interface (`--show-ui` does not apply), and it
is slow: about half a second of rendering per frame. Shots filmed without a camera are as before.

Formats: `16x9`, `2x3`, `9x16`, `9x16-band` and `1x1` (1080 x 1080; camera only).

| preset | picture |
| --- | --- |
| `tide` | still, where the two roads part: columns 2 to 10 upright and square, the whole board in 16:9 |
| `close` | still, one tower, the road and fog (the shot's `plan.focus`, else the nearest tower and fog, a crawler first) |
| `move` | one eased pull, 1.8 s, from `close` to `tide`, starting a quarter second into the shot |
| `take` | `ad-take`'s own: close-up, one pull back round the Burst, then held (upright and square a column west of `tide`) |

```
H=dist-cg/pack/index.html
node tools/capture/capture.mjs bake --build $H --out DIR                      # the usual shots
node tools/capture/capture.mjs record --build $H --out DIR --shot n4-tide --format 9x16 --camera tide
node tools/capture/capture.mjs record --build $H --out DIR --shot n4-wave4-fire --format 1x1 --camera close
node tools/capture/capture.mjs record --build $H --out DIR --shot n4-tide --format 16x9 --camera move
node tools/capture/capture.mjs stills --build $H --out DIR --shot n4-tide --format 1x1 --camera tide --quick-tide
```

Presets live in `shots.mjs` (`TIDE`, `CLOSE_T`, `CAMERAS`). `--quick-tide` does what a player can: a real tap off the
board on the first frame after the tide starts to sweep (ui.js then hurries it), so the sweep takes 0.5 s instead of
2.5 s. `--no-quick-tide` turns it off where a shot has it on (`ad-take`). The tide tap changes no rule.

### The one-take ad (`ad-take`)

```
node tools/capture/capture.mjs bake --build $H --out DIR --only ad           # seconds while a known run still works
node tools/capture/film-take.mjs --build $H --out DIR --stills 0,1.4,3.3,4,9,13.9   # look first
node tools/capture/film-take.mjs --build $H --out DIR                        # 9x16, 1x1, 16x9; about 15 minutes
```

Output in `DIR/take/`: `ad-take-<format>.mp4` and a `.json` with the build, seed, every player action, the beats read
from the game state and each tower's painted width as a share of the frame. `film-take.mjs` exits with an error if a
life is lost, the Burst pops fewer than four, no fog reaches the new road or the quick sweep is not 0.4 to 0.6 s.
`capture.mjs record --shot ad-take --format 9x16` films one format alone.

**One unbroken take of the game's own rules, Night 3.** The bot plays waves 1 and 2, builds for wave 3 and holds its
Burst through it. The take starts late in wave 3. The only actions in it are a player's: one Burst, the card the tide
washes up, the tap that hurries the sweep and wave 4 called 0.2 s after the turn. No life, damage or shell value is
written. The coming-lane overlay is off. If a new build loses the known runs, bake searches again (many minutes) and
stops if nothing qualifies: do not stage one.

### Same game?

```
node tools/capture/same-game.mjs A.html B.html --out DIR
```

Compares the rules each build carries as text, then opens the same saved state and seed in both pages, plays 600 frames
with a Burst and a tide turn and compares the whole game state every 10th frame. Prints `identical` (exit 0) or the
first difference (exit 1). The state text leaves out fields starting with `_` and `lit` (drawing only, `state.js`).
