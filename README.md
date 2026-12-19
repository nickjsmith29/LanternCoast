# Lantern Coast

A cozy night-time tower defense game. You keep the lighthouse of a harbor village while cute fog sprites roll in from the sea.
Play a 12-night campaign: every night you win unlocks the next night and a new tower, enemy or mode (Net, Mortar, Lens, Lamp Post, Bell Buoy, Foghorn, Tide Mill, Kelp Snare, Crab Pot, Daily Tide, pearls, then Storm Tide). Night 12 is the full 15-wave Long Night.

Plain JS + canvas, no dependencies. Portrait phone first, works on desktop too.

## Play

- Open `dist/lantern-coast.html` in a browser (works from `file://`, one self-contained file), or
- for development: `python3 -m http.server` in the repo root and open `http://localhost:8000/`.

## Controls

- Tap a tower card, then a glowing tile to build. Tap a placed tower to upgrade or sell it.
- Press and drag on the board (away from towers) to aim the lighthouse beam. It slows fog, reveals Snuffers (they stay revealed for 3 s) and burns. Don't overheat it.
- Tap the beam meter to open the Lighthouse Lens panel: Lens I 90 shells (stronger, cools faster), Lens II 160 "Clockwork Keeper" (wider cone, and the beam aims itself at 60% power when you let go), Lens III 300 (stronger beam, auto at 80%).
- Next wave button starts the wave (calling early pays +1 shell per remaining countdown second). Pause, 1x/2x speed and menu are in the top bar.
- Tide: waves 4-6 and 10-12 are high tide. Sand floods (no building there), sand towers get waterlogged and fire 40% slower, and the fog uses the sea lane.
- Second Tide: when the fog reaches the village you may rewind once per run.
- Night select is the home screen (the first launch drops you straight into Night 1). The shop only lists towers you have unlocked and scrolls sideways when there are more than four. Winning a night for the first time shows an unlock reveal card. The Keeper's Log (menu or night select) is an almanac of every tower and enemy you have met, with tips. Old saves keep working: an earlier normal win opens all 12 nights.
- New towers: Lamp Post (buffs neighbours, lights fog), Foghorn (pushes enemies back), Tide Mill (income each wave), Kelp Snare (placed on the route, snares), Crab Pot (water tiles, hits enemies standing in water, cracks shells). New enemies: Drifter (splits in two) and Shellback (shell soaks damage and blocks slows).
- Village: pearls from runs rebuild houses for permanent perks. Daily Tide: a seeded daily run with two rule twists and a shareable result. Storm Tide (unlocked by your first win): fog is a little faster, gets much tougher in the last waves, and you start with 15 lives; its stars are tracked separately.

## Install, analytics and save backups (Phase 0)

- `node tools/build.mjs` also writes `dist/index.html`, `manifest.webmanifest`, `sw.js` and the icons/share image from `pwa/`. Host the whole `dist/` folder over HTTPS and the game installs to the home screen and plays offline. Set `SITE_URL=https://your.domain/` at build time so the share image tag is absolute (needed by most link previews). Regenerate the icons with `node tools/icons.mjs`.
- Analytics: `src/analytics.js`, `LCAn.track(event, props)`. Anonymous install id, no personal data. Events are only sent when you build with `LC_ANALYTICS_URL=https://your.endpoint/collect` (POST, `text/plain` JSON body `{id, s, v, ev:[{e, t, p}]}`); without it nothing leaves the device. Players can switch it off in Menu > Analytics. Events: app_open, first_tower, wave_start, wave_end, night_start, night_end, quit_mid_night, unlock_seen, daily_start, daily_end, share. `paywall_seen` and `purchase` are defined but fire from Phase 3.
- Save safety: the game asks the browser for persistent storage, Menu > Save code exports/imports the whole save as one `LC1.` line, and iPhone Safari players get a one-time Add to Home Screen tip after their first win. Save format is now v2 (old saves migrate, nothing resets).

## Build and test

```
node tools/build.mjs        # -> dist/lantern-coast.html
node tools/sim-harness.mjs  # headless balance harness (optional arg: runs per strategy)
node tools/pwa-test.mjs     # Phase 0 over HTTP: analytics batches and opt-out, manifest, offline service worker, save code across browsers (~50 s)
node tools/smoke.mjs        # Playwright smoke test of dist (optional: --w 1280 --h 800); screenshots go to shots/
```

## AI playtester

`.claude/agents/playtester.md` is a Claude Code agent that plays the game and reports on mechanics and fun
(ask Claude Code to "run the playtester agent"). It uses two tools you can also run by hand:

```
node tools/playtest/lab.mjs [--runs 8] [--out playtest-out]           # 23 bot personas headless, ~35 s -> lab.md + lab.json
node tools/playtest/lab.mjs --campaign [--runs 16] [--nights 1-12] [--personas newcomer,casual,skilled,optimizer] [--no-ablate] [--stress 1.6]   # per night per persona table, unlock impact, ablation; ~3 min at 16 runs -> campaign.md + campaign.json
node tools/playtest/browser-play.mjs [--persona skilled|newcomer] [--night N]   # plays the real build with taps and drags (night N goes through the night select and the reveal card), screenshots + log
LC_SIM=/tmp/my-sim.js node tools/playtest/lab.mjs --out playtest-out/ab   # A/B a tuned copy of src/sim.js
```

Layout: `src/sim.js` (pure deterministic logic, Node-runnable), `src/render.js` (canvas), `src/ui.js` (HUD, overlays, input, tutorial), `src/screens.js` (night select, unlock reveal, Keeper's Log),
`src/audio.js` (WebAudio synth), `src/store.js` (localStorage with fallback), `src/main.js` (loop). Art lives in `assets/`.
See `docs/decisions.md` for design choices.

## Phase 2 features
Three maps (Harbor, Kelp Cove, Ice Pier) across 28 nights, Endless and Weekly Tide modes, a 15-building village with lamp colours, Calm/Normal/Stormy per night, and a choice of two final forms for every tower.
