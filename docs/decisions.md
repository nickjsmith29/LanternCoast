# Decisions

Choices made while building the first playable (spec: `docs/build-spec.md`).

## Rules and sim
- Tide flips when a wave is cleared (entering the build phase of wave 4, 7, 10, 13), not at the instant the wave starts. Players see the new route and flooded beach before building, and enemies never share the map with a tide change. The HUD tide chip counts "in N" waves, and "next wave" plus a banner appear during the wave before a turn.
- Spring Tide (daily) flips every 2 waves (low, low, high, high...).
- Beam (current numbers: see Round 1 below): reveal lasts 0.25 s after leaving the cone, damage ignores armor (it is a damage-over-time), enemy radius widens the cone slightly. Lamp origin is (7.0, 10.4) so it matches the lamp in the lighthouse art (spec said ~10.2).
- Net slow and beam slow combine multiplicatively with a 25% speed floor; net slows do not stack (strongest wins).
- Mortar leads moving targets using the route, and lands where it is aimed (splash hits hidden enemies too).
- Rewind (Second Tide) restores the snapshot from the start of wave max(1, N-1) but guarantees at least 8 lives, otherwise a rewind into a 2-life state is pointless. Waves cleared are restored to the snapshot value.
- Countdown: auto-start (10 s) is off before wave 1, and for waves 1-3 while the tutorial is active. It also holds while a tutorial bubble is open. Non-tutorial and Daily runs only wait before wave 1.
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

## Round 1 playtest changes
Playtest findings and the owner's comments (holding the beam all game is excessive; flipping the tide by selling sand towers is a chore) led to these changes.
- Beam damage bug: damage() clamps each hit to >= 1, so the beam did 1/dt hp/s (60 hp/s in game, 7.5x the design). The beam now uses an exact path (`rawDamage`): 8 hp/s base whatever the step size, no armor, no minimum hit. The lab's integrity probe checks this.
- Snuffers stay revealed for 3 s after the beam touches them (was 0.25 s), so a quick flick works instead of holding. Bell reveal is unchanged.
- Lighthouse Lens: a shell sink and new beam abilities, three tiers bought in order (costs x costMul); `G.lens` is saved in the Second Tide snapshot.
  Lens I 120 (12 hp/s, cooling +40%), Lens II 250 (cone half-width 13 to 19 degrees, 16 hp/s), Lens III "Clockwork Keeper" 450 (auto mode).
  Auto mode runs only while the player is not holding the beam: it turns (5 rad/s max) to the hidden, unrevealed enemy furthest along, else the most advanced enemy, at 60% damage, stops at heat 0.9 and resumes at 0.3, so it never hard-overheats. A player hold always wins and is full power.
  UI: the beam meter is tappable and opens a lens panel in the bottom panel area; the meter shows the tier ("Beam II", an AUTO badge) and a "Lens <cost>" chip that glows when affordable. A one-time toast appears the first time Lens I is affordable.
- Tide without chores: sand towers are no longer silenced at high tide. They are waterlogged: fire rate and bell pulse rate x0.6 (blue tint and ripples). Building on sand at high tide is still blocked and the route still switches. Nobody needs to sell towers before a flip any more.
- Tower counters: Crawler armor 4 to 8 (the beam ignores it; piercing Harpoon L3, Mortar and Bell handle it, Net damage is clamped to 1). Puffs are fluffy: non-piercing harpoon hits deal 50%. First-appearance toasts per enemy type in a normal run (not Daily): Crawlers "Armored...", Puffs "Fluffy...". Snuffers keep their tutorial bubble and the Fog Whale its toast.
- Storm Tide: unlocked by the first normal-mode win (`normalWins` in the store; an old save with stars > 0 counts). Enemy HP x1.35, 15 starting lives (Sea Wall still adds 5), village upgrades apply, best stars kept in `stormStars` separately from `stars`. Buttons on the menu and end overlay; locked shows "Win a run to unlock". Daily Tide enemies get HP x1.15 on top of their rules.
- Economy: kill rewards x0.8 from wave 8 on; wave clear bonus 20 + 3w became 20 + 2w.
- First minute: wave 1 is 7 wisps then 1 puff. The first tutorial bubbles (build, press play, upgrade) sit at the bottom of the board above the bottom bar so the top rows stay visible while placing.
- Session length: late waves were too long (casual about 15 min at 1x, target 8-12). Per-wave count growth from wave 5 is +11% per wave over 4 (was +16%); gap scaling is unchanged.
- Playtest tools: bots know the lenses (skilled buys with cost + 60 reserve once most towers are upgraded, casual buys Lens I/II from wave 8 and III when rich, newcomer Lens I only when 200 shells above cost, beam-only buys whatever it can, no-beam buys none), the sell-before-tide logic is gone, personas storm-casual and storm-skilled were added, and the report has waterlogged and lens tables. browser-play buys lenses through the real UI only.

## Round 2 tuning
Direction: Normal is for new and casual players, Storm Tide (unlocked by the first win) is the skilled players' challenge. Numbers are lab means over 8 runs per persona (`playtest-out/r1` before, `playtest-out/r2` after); bot changes are listed with them because several "before" numbers moved with bot realism alone.
- Bot realism: the newcomer now notices a faded Snuffer about half the time (decided once per Snuffer) and flicks the beam at it with the usual noise and delay. Everybody holds the beam on the Fog Whale (newcomer with its aim noise/delay, casual with small noise). Casual builds like a person with spare shells: it keeps upgrading after 12 towers, places up to 14, picks among the 5 best cells and spreads same-type towers. Newcomer upgrades up to 2 towers per prep (70% of preps). Skilled treats the lens as a build step (Lens I at wave 5, II at wave 8, III at wave 11) and saves shells for it; casual buys lenses from waves 7/10/12 with leftovers. Bell build order puts the Bell after four land towers.
- Normal: enemy HP growth 12% to 21% per wave; all fog 10% faster (`FOG_SPEED`, shorter waves, mortar lead now includes it); gap scaling 3.5%/wave (floor 0.55) to 5%/wave (floor 0.45); kill rewards from wave 8 x0.8 to x0.45; clear bonus 20+2w to 20+w; snuffer count growth halved and snuffer counts trimmed on waves 6/7/9 (5/8/6 to 4/6/5) so the no-beam build is not dead by wave 8; wave 14 becomes 14 wisps, 18 puffs, 14 snuffers (was 20 puffs, 14 snuffers); countdown 12 s to 10 s; Crawler armor 8 to 6; Net splash ignores armor (nets are nets, Net was dealing 1 damage to Crawlers); Lens costs 120/250/450 to 100/200/350.
- Storm Tide: HP x1.35 flat became x1.05, rising by 0.27 per wave after wave 11 (x2.1 on wave 15), fog speed x1.04 on top of normal, 15 lives. Reason: the skilled bot is far stronger than the casual bot, so a flat multiplier either does nothing to skilled or kills casual on wave 5; the late ramp only bites a full, upgraded army. UI text, toast, README and the smoke check were updated.
- Playtest tools: `lab.mjs --only id1,id2`, personas storm-optimizer / storm-mono-harpoon / storm-mono-mortar, the lab reads the countdown from `LC.COUNTDOWN`.

| measure (8 runs) | R1 | R2 | band |
| --- | --- | --- | --- |
| Newcomer, Normal | 0% wins, cleared 9.0 | 50%, cleared 11.9 | 35-65% |
| Casual, Normal | 100%, 17.6 lives | 88%, 17.0 lives (winners about 19) | 85-100%, 8-16 lives |
| Skilled / Optimizer, Normal | 100%, 20 lives | 100%, 20 lives | 100% |
| Casual session at 1x | 13.5 min | 12.4 min (winners) | <= 12.5 |
| Skilled Lens end tier | I at wave 15 | I w5, II w8, III w13 | II mid-run, III in some |
| Beam-only / No-beam (no Bell) cleared | 10.0 / 8.5 | 8.0 / 9.6 | <= ~10 / > 8 |
| Storm, Skilled | 100%, 15 of 15 lives | 63%, 3.1 lives | 55-90% |
| Storm, Casual | 75%, 9.3 lives | 25%, 1.0 lives | 15-50% |
| Storm Harpoon-only / Mortar-only | win (mortar 100%) | 0% / 0% | worse than mixed |
| Waves with a core persona at tension >= 0.5 | 14 missing | all 15 | all |

## Round 3 tuning
Numbers are lab means over 8 runs per persona (`playtest-out/r2` before, `playtest-out/r3` after; tuning sweeps used 16-24 runs for the noisy personas, `playtest-out/sweep3-*`).
- Newcomer early spikes. A per-leak breakdown showed the lives went to Puffs on waves 3 and 5 (fluffy: non-piercing Harpoons deal half), plus the first sea-lane waves (4 and 6: wisps and snuffers on the short high lane while the first 4-5 towers sit on the beach lane). Fixes: wave 3 is 14 wisps + 3 puffs (was 12 + 5), wave 5 is 6 crawlers + 4 puffs (was 8 + 6), wave 6 is 3 snuffers + 3 puffs (was 4 + 4), wave 12 has 14 puffs (was 16); non-piercing Harpoon damage vs Puffs 50% to 65% (the Fluffy toast still points to Nets and Mortars); wave clear bonus is 20 + wave, plus 10 on waves 1-5 and 6 on waves 6-10, so a first build keeps up with the waves. The "Tide turns next wave" toast now says "the fog will switch lanes".
- Mortar-only dominance. Mortar cost 90 to 100. Blast damage falls off to 60% at the edge of the circle (`SPLASH_FALLOFF` 0.4), and fast Wisps take 50% blast damage (`nimble`, shells are slow). Net splash is untouched (slow only). Mortar-only (Normal) went from 100% wins, 10 lives, to 88% wins, 8.8 lives against 20 for skilled mixed; every mortar-only run still leaks the first Fog Whale (10 lives), so it can no longer win by margin. Skilled with Mortar banned is 100%, 19 lives, and skilled still builds mortars; Storm mortar-only stays 0%.
- Beam reach. The auto beam moved from Lens III to Lens II. Lens I 90 shells (12 hp/s, cools 40% faster), Lens II 160 "Clockwork Keeper" (cone 32 degrees, auto at 60% power when you let go), Lens III 300 "Master Lens" (cone 38 degrees, 16 hp/s, auto at 80%). Costs were 100/200/350. The UI shows the AUTO badge from Lens II. Casual (saves for lenses from wave 6) now has Lens I at wave 7.1, auto at 8.1 and Lens III at 12.0 (end tier 2.8 vs 0.9) and still loses lives on the Whale and wave 12 (75% wins, 14.8 lives). Beam-only clears 7.6 waves (8.0 before), wins 0%.
- Storm Tide retune (the same changes made it harder): HP multiplier base 1.05 to 1.0 and +0.27 to +0.24 per wave after wave 11.
- Tools. Lab flags: "Beam alone carries deep" only above 10 cleared waves; session target 8-12.5 min; "Too easy" is INFO outside Storm (WARN kept for Storm); the dominant-strategy flag now ignores mono builds that keep under 60% of the skilled build's lives (listed as INFO instead). Casual bot saves for lenses (I from wave 6, II from wave 8, III from wave 11, needs 8 towers). The Optimizer's tie break is the plan order (balanced first) instead of "most shells left", which made it hoard and meet the Whale with 7 towers. browser-play: skilled places one sand tower early (waterlogged shot), screenshots of the first Armored/Fluffy/tide toasts, of the auto beam firing and of every lens tier above I.

| measure (8 runs) | R2 | R3 | band |
| --- | --- | --- | --- |
| Newcomer wins / lives lost w3, w5 | 50% / 3.5, 8.1 | 63% / 0.0, 1.9 (worst early wave w6 3.3) | 35-65%, early waves ~3 |
| Casual wins / lives | 88% / 17.0 | 75% / 14.8 | 85-100% (missed: the casual bot now spends shells on lenses instead of towers), not 20 |
| Casual lens end tier | 0.9 | 2.8 (auto by wave 8) | III by wave 10-12 |
| Skilled / Optimizer, Normal | 100%, 20 | 100%, 20 | 100% |
| Mortar-only, Normal | 100%, 10 lives | 88%, 8.8 lives | clearly worse than mixed |
| Beam-only cleared | 8.0 | 7.6 | < 10 |
| Storm skilled / casual | 63% / 25% | 75% / 13% | 55-90% / 15-50% |
| Storm optimizer | 100%, 5 lives | 100%, 5 lives | |
