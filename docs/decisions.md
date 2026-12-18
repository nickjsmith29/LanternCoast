# Decisions

Choices made while building the first playable (spec: `docs/build-spec.md`).

## Rules and sim
- Tide flips when a wave is cleared (entering the build phase of wave 4, 7, 10, 13), not at the instant the wave starts. Players see the new route and flooded beach before building, and enemies never share the map with a tide change. The HUD tide chip counts "in N" waves, and "next wave" plus a banner appear during the wave before a turn.
- Spring Tide (daily) flips every 2 waves (low, low, high, high...).
- Beam: reveal lasts 0.25 s after leaving the cone, damage ignores armor (it is a damage-over-time), enemy radius widens the cone slightly. Lamp origin is (7.0, 10.4) so it matches the lamp in the lighthouse art (spec said ~10.2).
- Net slow and beam slow combine multiplicatively with a 25% speed floor; net slows do not stack (strongest wins).
- Mortar leads moving targets using the route, and lands where it is aimed (splash hits hidden enemies too).
- Rewind (Second Tide) restores the snapshot from the start of wave max(1, N-1) but guarantees at least 8 lives, otherwise a rewind into a 2-life state is pointless. Waves cleared are restored to the snapshot value.
- Countdown: auto-start (12 s) is off before wave 1, and for waves 1-3 while the tutorial is active. It also holds while a tutorial bubble is open. Non-tutorial and Daily runs only wait before wave 1.
- Lamp post tiles are not buildable (they are map decor).
- Daily Tide ignores village upgrades (fair leaderboard-style score) but Bell Buoy is available. Village houses still show lit on the map.
- Daily variation: each group count is scaled by 0.8-1.2 (seeded), 30% chance per wave that one group swaps type (wisp>crawler>puff>wisp), Thick Fog inserts a snuffer group from wave 3.

## Balance
- Wave compositions follow the spec. From wave 5 group counts scale by +16% per wave over 4, and spawn gaps shrink 3.5% per wave (floor 55%) so later waves get denser without becoming marathons. Harness results: see tools/sim-harness.mjs output.
- The snuffers are what make the beam (or a Bell Buoy) mandatory: the no-beam bot dies around wave 8-9, the bot that unlocks the Bell Buoy survives without a beam.
- Total play time at 1x is roughly 10 minutes of waves plus build time; 2x speed halves it.

## UI and tech
- Board tile size is the largest integer that fits; the bottom bar takes the leftover height so there is no dead space. App width is clamped to ~380-520 px on wide screens.
- All UI chrome is DOM (crisp text, real buttons); the board is one canvas with sprites rasterized once per size and device pixel ratio (capped at 2).
- Night: an offscreen overlay with `destination-out` light sprites; enemies, projectiles and effects draw on top so they glow as cool lights.
- A tap on an empty board tile starts the beam immediately; on a tower tile it waits for 250 ms or 10 px of movement (so tapping to select still works).
- After placing a tower the placing mode ends (avoids accidental repeats on touch). Tapping an occupied tile in placing mode selects that tower.
- Restart in the menu needs two taps (no confirm dialogs in a sandboxed iframe).
- Fonts (Fredoka, Nunito) are loaded at runtime from Google Fonts with system fallbacks, so offline or blocked fonts never break layout.
- Village upgrades are bought with pearls and applied at the start of the next normal run.
- Tutorial progress is stored in localStorage (`seen` flags plus `tutorialDone` after wave 5 or the first finished run).
