# Lantern Coast

A cozy night-time tower defense game. You keep the lighthouse of a harbor village while cute fog sprites roll in from the sea.
Play a 12-night campaign: every night you win unlocks the next night and a new tower, enemy or mode (Net, Mortar, Lens, Lamp Post, Bell Buoy, Foghorn, Tide Mill, Kelp Snare, Crab Pot, the Village, pearls, then Storm Tide). Night 12 is the full 15-wave Long Night.

Plain JS + canvas, no dependencies. Portrait phone first, works on desktop too.

## Play

- Open `dist/lantern-coast.html` in a browser (works from `file://`, one self-contained file), or
- for development: `python3 -m http.server` in the repo root and open `http://localhost:8000/`.

## Controls

- Tap a tower card, then a glowing tile to build. Tap a placed tower to upgrade or sell it.
- Tap a spot to fire a Lantern Burst: 0.3 s later a pool of light lands there and every fog inside takes damage that grows with how many it catches (one fog 24, three 60 each, eight 150 each). Lit fog is revealed and takes 30% more from towers for 4 s. It clears fog banks and relights doused towers. 2 charges, 12 s to recharge each. Tapping a dark tower mid-wave bursts over it.
- Storm Bell (button, from Night 5): stuns and reveals every fog, relights doused towers and clears fog banks. Long cooldown.
- Keeper's lens tree (village): permanent upgrades for the Flash and the Bell, bought with pearls, free respec.
- Next wave button starts the wave (calling early pays 3 shells per remaining countdown second; after a tide turn the timer waits for you). Pause, 1x/2x speed and menu are in the top bar.
- Tide: the sea moves during a night. On Night 1 it first comes in after wave 3, and the full 15-wave nights have high water on waves 4-6 and 10-12. Sand floods (no building there), sand towers get waterlogged and fire 40% slower, and the fog uses the sea lane. From Night 4 you can haul one tower after each turn.
- Second Tide: when the fog reaches the village you may rewind once per run.
- Night select is the home screen (the first launch drops you straight into Night 1). The shop only lists towers you have unlocked and scrolls sideways when there are more than four. Winning a night for the first time shows an unlock reveal card. The Keeper's Log (menu or night select) is an almanac of every tower and enemy you have met, with tips. Old saves keep working: an earlier normal win opens all 12 nights.
- New towers: Lamp Post (buffs neighbours, lights fog), Foghorn (pushes enemies back), Tide Mill (income each wave), Kelp Snare (placed on the route, snares), Crab Pot (water tiles, hits enemies standing in water, cracks shells). New enemies: Drifter (splits in two) and Shellback (shell soaks damage and blocks slows).
- Uncharted Coast (map screen, opens once Night 4 is won): a new coast from a seed every run, 15 waves, one of three finds to keep after every second wave, then "Keep going", where the fog toughens fast, a named twist arrives every three waves and shells buy more finds. Score is the waves you survived. The coast's six-letter code, or a `?coast=CODE` link, plays the same coast again. A run in progress survives a reload, and the Keeper's Log lists the finds you have met, the families you have won with and the coasts you have charted. Rules live in `src/uncharted.js`, screens in `src/uncharted-ui.js`. Check the coast maker with `node tools/uncharted-check.mjs 500` and the balance with `node tools/playtest/uncharted.mjs --seeds 60 --dt 0.033 --worst 10`.
- Village: pearls from runs rebuild houses for permanent perks. Night 3 brings it home with enough pearls for the first house.
- Storm Tide (unlocked by your first win): fog is a little faster, gets much tougher in the last waves, and you start with 15 lives; its stars are tracked separately.

## Install, analytics and save backups (Phase 0)

- `node tools/build.mjs` also writes `dist/index.html`, `manifest.webmanifest`, `sw.js` and the icons/share image from `pwa/`. Host the whole `dist/` folder over HTTPS and the game installs to the home screen and plays offline. Set `SITE_URL=https://your.domain/` at build time so the share image tag is absolute (needed by most link previews). Regenerate the icons with `node tools/icons.mjs`.
- Analytics: `src/analytics.js`, `LCAn.track(event, props)`. Anonymous install id, no personal data. Events are only sent when you build with `LC_ANALYTICS_URL=https://your.endpoint/collect` (POST, `text/plain` JSON body `{id, s, v, ev:[{e, t, p}]}`); without it nothing leaves the device. Players can switch it off in Menu > Analytics. Events: app_open, first_tower, wave_start, wave_end, night_start, night_end, quit_mid_night, unlock_seen, uncharted_start, uncharted_end, share. `paywall_seen` and `purchase` are defined but fire from Phase 3.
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
`src/mapscene.js` (the map scene after a first win),
`src/story.js` (every story line of the lost fleet: text and the boat count only),
`src/audio.js` (WebAudio synth), `src/store.js` (localStorage with fallback), `src/main.js` (loop). Art lives in `assets/`.
See `docs/decisions.md` for design choices.
