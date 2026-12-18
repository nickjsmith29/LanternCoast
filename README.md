# Lantern Coast

A cozy night-time tower defense game. You keep the lighthouse of a harbor village while cute fog sprites roll in from the sea.
Build towers, steer the lighthouse beam with your finger, and survive the changing tides across 15 waves.

Plain JS + canvas, no dependencies. Portrait phone first, works on desktop too.

## Play

- Open `dist/lantern-coast.html` in a browser (works from `file://`, one self-contained file), or
- for development: `python3 -m http.server` in the repo root and open `http://localhost:8000/`.

## Controls

- Tap a tower card, then a glowing tile to build. Tap a placed tower to upgrade or sell it.
- Press and drag on the board (away from towers) to aim the lighthouse beam. It slows fog, reveals Snuffers and burns. Don't overheat it.
- Next wave button starts the wave (calling early pays +1 shell per remaining countdown second). Pause, 1x/2x speed and menu are in the top bar.
- Tide: waves 4-6 and 10-12 are high tide. Sand floods, sand towers go quiet and the fog uses the sea lane.
- Second Tide: when the fog reaches the village you may rewind once per run.
- Village: pearls from runs rebuild houses for permanent perks. Daily Tide: a seeded daily run with two rule twists and a shareable result.

## Build and test

```
node tools/build.mjs        # -> dist/lantern-coast.html
node tools/sim-harness.mjs  # headless balance harness (optional arg: runs per strategy)
node tools/smoke.mjs        # Playwright smoke test of dist (optional: --w 1280 --h 800); screenshots go to shots/
```

## AI playtester

`.claude/agents/playtester.md` is a Claude Code agent that plays the game and reports on mechanics and fun
(ask Claude Code to "run the playtester agent"). It uses two tools you can also run by hand:

```
node tools/playtest/lab.mjs [--runs 8] [--out playtest-out]           # 21 bot personas headless, ~15 s -> lab.md + lab.json
node tools/playtest/browser-play.mjs [--persona skilled|newcomer]     # plays the real build with taps and drags, screenshots + log
LC_SIM=/tmp/my-sim.js node tools/playtest/lab.mjs --out playtest-out/ab   # A/B a tuned copy of src/sim.js
```

Layout: `src/sim.js` (pure deterministic logic, Node-runnable), `src/render.js` (canvas), `src/ui.js` (HUD, overlays, input, tutorial),
`src/audio.js` (WebAudio synth), `src/store.js` (localStorage with fallback), `src/main.js` (loop). Art lives in `assets/`.
See `docs/decisions.md` for design choices.
