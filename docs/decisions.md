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
- Fonts (Fredoka, Nunito) ship in assets/fonts (OFL, latin subset; a few symbols they lack come from a DejaVu subset) and are inlined by the build, so the offline download looks right and no visitor's browser asks another company for anything.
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

## Night campaign
Goal: the excitement of unlocking the next upgrade and seeing what it does differently. 12 nights on the current map, 20 lives each, stars and pearls per night. Winning a night for the first time opens the next night and gives a reward: 1 Net, 2 Mortar, 3 Lens, 4 Lamp Post, 5 Bell Buoy, 6 Foghorn, 7 Tide Mill, 8 Kelp Snare, 9 Crab Pot, 10 Daily Tide, 11 pearls, 12 (the full 15-wave Long Night) Storm Tide. The Chapel (village) now means "Bell Buoys cost 20% less" instead of unlocking the Bell.
- Nights are data (`NIGHTS` in `src/sim.js`): fixed tower set, lens on/off, a tide string (L/H per wave), shells, hp growth, explicit wave groups and a `cmul` count multiplier used for tuning (1.5, 2, 3, 1.3, 1.6, 0.6, 0.9, 0.7, 0.55, 1.3, 0.45 for nights 1-11). Night 12 uses the classic schedule untouched, so the Long Night and Storm Tide keep the round-3 numbers. `G.total` replaces the old fixed 15.
- Night features: 1 wisps, 2 puffs, 3 crawlers, 4 first high tide and the Lens, 5 snuffers and the Lamp Post, 6 Drifters, 7 mixed, 8 Fog Whale, 9 Shellbacks, 10 tide every 2 waves, 11 everything.
- New towers (3 levels each). Lamp Post 70 shells: neighbours fire up to 25/35/45% faster (no stacking), reveals fog in range. Foghorn 120: pushes enemies back 1.4/1.5/1.8 tiles every 3.5/3/2.5 s (max 3 pushes per enemy with 25% diminishing; bosses are slowed instead). Tide Mill 70: pays 22/34/48 shells at the end of each wave (60% when waterlogged). Kelp Snare 40: sits on route tiles, snares 2.5/3/3.5 s, snared enemies take +25% damage; re-snare immunity 1.5 s after release (a lock bug: snare time equal to recharge held enemies forever, so wave never ended). Crab Pot 90: water tiles only, 90/140/200 damage to enemies standing on water or the dock, ignores armor, doubles shell damage. Bell Buoy cost 100 to 85.
- New enemies. Drifter splits into 2 wisps on death (spawn queue). Shellback has a ~60 damage shell that absorbs hits and ignores slows until cracked; Mortar and Crab Pot crack it at double.
- Screens (`src/screens.js`): night select (home screen; first launch goes straight into Night 1), unlock reveal card, Keeper's Log with 16 entries. The shop shows only unlocked towers and scrolls with snap past 4. Hint bubbles introduce each new tower once.
- Saves: `campaign = {won:{n:stars}, log:{enemies,towers}}`. An old save with a normal win or stars opens all nights (won 1-12) and marks the 5 old enemies as seen.
- Tools: `lab.mjs --campaign` (bots get campaign build policies: forced first purchase of the night's new tower for the curious personas, situational rules, spend-share tracking), `browser-play.mjs --night N`, smoke covers night select, reveal and log.

Campaign lab, 16 runs per cell (`playtest-out/campaign-final/campaign.md`), win rate / average lives left:

| Night | Newcomer | Casual | Skilled | Optimizer |
|---|---|---|---|---|
| 1 First Light | 100% / 20.0 | 100% / 20.0 | 100% / 20.0 | 100% |
| 2 Puffs Drift In | 100% / 20.0 | 100% / 20.0 | 100% / 20.0 | 100% |
| 3 Armored Crawlers | 100% / 18.2 | 100% / 20.0 | 100% / 20.0 | 100% |
| 4 First Tide | 88% / 12.6 | 100% / 20.0 | 100% / 20.0 | 100% |
| 5 Snuffers in the Dark | 94% / 11.5 | 100% / 19.7 | 100% / 20.0 | 100% |
| 6 Drifters | 63% / 4.5 | 100% / 12.2 | 100% / 20.0 | 100% |
| 7 Busy Harbor | 56% / 3.8 | 100% / 14.9 | 100% / 20.0 | 100% |
| 8 The Fog Whale | 50% / 2.8 | 94% / 10.3 | 100% / 20.0 | 100% / 19.0 |
| 9 Shellbacks | 88% / 6.9 | 94% / 14.2 | 100% / 19.4 | 100% / 16.0 |
| 10 Spring Tide | 63% / 3.3 | 100% / 18.1 | 100% / 20.0 | 100% |
| 11 Everything at Once | 38% / 3.1 | 100% / 15.7 | 100% / 19.4 | 100% / 20.0 |
| 12 The Long Night | 56% / 5.5 | 94% / 15.5 | 100% / 19.4 | 100% / 20.0 |

Unlock impact (spend share of the new tower on its first night): Net 35% casual / 37% skilled, Mortar 31 / 26, Lens 24 / 25, Lamp Post 14 / 23, Bell 11 / 0, Foghorn 11 / 15, Tide Mill 13 / 11, Kelp 11 / 8, Crab Pot 8 / 7. Build shift vs the previous night (total variation distance) is 0.14-0.40.

Known deviations from the targets:
- Nights 1-3 are gentle on purpose: the newcomer wins 100% even at 3x the fog because Harpoons and the first wisps are strong; they are tutorial nights, below the 50-90% band.
- Night 9 newcomer (88%) and nights 4-5 (88-94%) sit above their bands; 6-8, 10 and 11 are in or near the 35-70% band.
- Skilled sits at 100% with few lives lost until nights 9, 11 and 12 (about 19.4 lives), so the pressure on later nights is light.
- Spend share is under ~15% for Bell (skilled and optimizer never buy it, it is a niche tower once Lamp Post and Foghorn exist), Kelp, Crab Pot and Mill for some personas.
- Ablation (stressed 1.6x fog) does not show every new tower as a net gain for the casual bot: Foghorn (9.8 vs 14.1 lives) and Tide Mill (9.4 vs 13.4) cost it more than they give on the night they appear (the bot invests shells in them that a mono-Harpoon-minded build would spend on damage), and Kelp (44% vs 100%) clearly hurts the casual bot, though in a fixed-build A/B 2 Kelps beat 1 extra Harpoon. Lamp Post helps the newcomer, Crab Pot is neutral. Bot placement for Kelp and Foghorn is likely worse than a human's; treat these as a to-do for another tuning pass.
- Full-run lab (not campaign) is unchanged from round 3 except Bell variants (cost 85).

## Campaign tuning
Numbers: `playtest-out/campaign-r2/campaign.md` (16 runs per cell, optimizer 8, ablation stress 1.6x HP growth) against `campaign-final` before.
Diagnosis (fixed-build A/B and persona ablations):
- Foghorn: the tower was fine. In a fixed build a Foghorn on the right tile (1,8 / 1,7) beat the same shells in Harpoons by a lot; the bot put it on prime Harpoon tiles chosen by late-route coverage and bought it as 4th tower at wave 3. Bot fix: placement scores the dps of the guns covering the spot fog is pushed back to, buy after 5 shooters. Numbers were still raised (push 2.6/2.8/3.2 tiles, every 3/2.6/2.2 s, 12/20/32 dmg) because ablation stayed neutral.
- Tide Mill: the tower was weak, not the bot. At 22/wave a mill needs about 8 waves to beat a Harpoon, and an early mill costs the first high tide. Now cost 55, pays 48/68/94; bots buy it on prep 2 or 3 only while 6+ waves remain.
- Kelp Snare: the mechanic was weak (one fog per trigger; 2 Kelps lost to 2 Harpoons in a fixed build). Now it snares every fog within 1.3 tiles of the first (`area`), 3.5/4/4.5 s, recharge 2.5/2.5/2.2. Bot Kelps were also scattered by the newcomer; newcomer now uses the same tile scoring.
- Crab Pot: weak numbers (one hit per 2.8 s) and a bot policy of 2 pots + upgrades before the defence stood; the old Spring Tide also ended on a low tide so the pots were dead weight in the last wave. Now 180/290/430 dmg every 1.9/1.6/1.3 s, night 10 tides LLHHLLHHH, second pot only after 7 shooters.
- Bell: weak numbers (8 dps area). Now 30/46/68 per 1.1 s, range 1.8/2.0/2.0. Side effect on the classic full run: Bell variants are stronger (No-beam + Bell now wins 8/8, was 0/8); core personas and Storm are unchanged.
- Lamp Post: fine; it only vanished from builds after night 5, bots now keep one.
- Common cause: all losses were in waves 3-5 (before the new tower can be afforded) while late waves were free. Nights 5-11 now use `hpGrow2` (HP growth is convex: low early, steep late) and `wm` per-wave multipliers that flatten the early cliffs, so the final waves are where the tower matters. The Fog Whale gets half of that extra HP.
- Bot policy (campaign only): the night's tower is bought first (casual/skilled two copies, newcomer one) with its first upgrade exempt from the lens fund, earlier unlocks stay in the build once a Mortar and 5 core towers exist; the classic full-run bots are untouched.
- UI: hint bubble hidden while an overlay or pause is open; the "Long Night" mode button is gone (night 12 card is the Long Night), two mode buttons remain (Storm, Daily).
- Tools: `LC_TUNE` env (JSON path patches), `runGame` `keep` option, `--stress` now scales HP growth (default 1.3).

Win rate / lives, before (campaign-final) and after:

| Night | Newcomer | Casual | Skilled |
|---|---|---|---|
| 4 | 88/12.6 -> 88/12.6 | 100/20 -> 100/20 | 100/20 |
| 5 | 94/11.5 -> 81/8.5 | 100/19.7 -> 100/17.2 | 100/20 |
| 6 | 63/4.5 -> 75/4.6 | 100/12.2 -> 100/11.4 | 100/20 |
| 7 | 56/3.8 -> 69/5.0 | 100/14.9 -> 94/11.3 | 100/20 -> 100/19.9 |
| 8 | 50/2.8 -> 50/3.8 | 94/10.3 -> 100/14.3 | 100/20 |
| 9 | 88/6.9 -> 56/5.7 | 94/14.2 -> 81/9.5 | 100/19.4 -> 100/20 |
| 10 | 63/3.3 -> 31/2.5 | 100/18.1 -> 100/17.1 | 100/20 |
| 11 | 38/3.1 -> 50/2.0 | 100/15.7 -> 88/6.9 | 100/19.4 -> 100/18.8 |
| 12 | 56/5.5 -> 63/6.2 | 94/15.5 -> 94/13.1 | 100/19.4 -> 100/20 |

Spend share on the first night (casual / skilled): Bell 30 / 31, Foghorn 32 / 35, Mill 18 / 11, Kelp 23 / 16, Crab Pot 26 / 20 (before 11/0, 11/15, 13/11, 11/8, 8/7). Old towers on nights 9-12 keep harpoon 14-25%, net 6-9%, mortar 7-14%, lamp 5-13%.

Ablation, with vs without, win / lives left, normal (stressed 1.6x in brackets, lives): Bell casual 100/11.4 vs 75/4.6; skilled 20 vs 19.3 (17.2 vs 11.6). Foghorn casual 94/11.3 vs 69/6.9; skilled 19.9 vs 15.4 (16.7 vs 5.4). Mill casual 100/14.3 vs 94/10.7; skilled 20 vs 11.9. Kelp casual 81/9.5 vs 75/3.9; skilled flat at 20 (19.8 vs 19.1 stressed). Crab Pot casual 100/17.1 vs 88/13.6 (stressed 56% vs 38%); skilled flat (19.2 vs 19.9 stressed, slightly worse).

Full-run lab (8 runs) is unchanged from round 3 for newcomer 63%, casual 75/14.8, skilled 100/20, optimizer 100/20, Storm casual 13%, skilled 75%, optimizer 100%.
Not reached: skilled still loses almost no lives on nights 9-10 (it sits at 20 until night 11), so Kelp and Crab Pot show no skilled margin; the casual-to-skilled gap is too wide for one difficulty setting to bite both. The Optimizer has no ablation run.

## Phase 1 (first session and day 1)

- Daily Tide now opens after Night 3 (was Night 10). Night 10's reward is the Moonlight lamp (a silver-blue beam colour), cosmetic only. Old saves keep Daily if they had Night 10 or a Long Night win.
- Stars on nights 1-12: star 1 = win, star 2 = lose at most 2 lives, star 3 = that night's challenge (`CHALLENGES` in `src/sim.js`, shown on the night card). Storm Tide keeps the old rule (win, 15+ lives, no Second Tide). Old saves keep the best stars they already earned.
- Campaign lab, 16 runs, after the change: win rates are identical to the "after" column above (sim balance did not change; the Night 1 sturdy Wisp only applies to the tutorial run). New columns `stars` and `star3` in `campaign.json`. Skilled bot averages 2.32 stars on nights 4-12 (target: under 2.6). The bots do not plan for challenges, so a player who does can reach 3 stars more often than the bots do; watch real star-3 rates in analytics (`night_end` carries stars) and tune challenges, not difficulty.
- Night 1 tutorial: the first Wisp of wave 1 has 5x HP and 1.25x speed and the beam prompt appears 2 s into the wave, so the beam is used in the first 20 s.

## Core-fun phase (specs 1-4 and 6 of the gameplay fun pass; spec 5 not built)

Built: Beam Flash (tap the sea, 2 charges, 2.5 s, 24 hp/s, recharge 7 s) and Storm Bell (button, unlocked after Night 3, 50 s) replace the held beam and the shell-bought lens. Wave preview chips with a tide/boss forecast. Early call during prep (3 shells per second left, max 30) and during a wave once it has finished spawning (clear bonus now, plus 15 + live fog up to 40; takes 5 s off both cooldowns; not across a tide turn). Prep countdown is 8 s of real time. Per-night fog HP multipliers, a fog bank finale (last wave 1.5x fog, banner), stars 1/2/3 = win / lose 5 or fewer / lose none without Second Tide. Feedback: combo callouts and a rising pop, shake on 6+, wave progress bar, boss bar, leak flash, dawn/dusk, slow motion on the last kill, drum layer on the finale, charge chimes. Snuffers douse the nearest tower within 1.2 tiles for 5 s (Lamp Post aura protects; Flash, Bell or Storm Bell relight). The Fog Whale breathes a fog bank at 66% and 33% (6 wisps, untargetable inside, cleared by Flash or Storm Bell) and speeds up below 20%. Lamp Post now buffs every tower within 2 tiles (20/28/36%). Clockwork Keeper is a Menu setting after Night 5.
Not built: spec 5 (split routes, Haul, Kelp highlights), the Old Fog Night 12 boss, the bug list, bots for new Haul. The difficulty toggle and branching upgrades from PR 5 are not in this branch.

Lab (`node tools/playtest/fun.mjs`, 12 runs for the persona table, win % / lives lost / ability share of damage):

| Night | Newcomer | Casual | Skilled |
|---|---|---|---|
| 1-3 | 100 / 0 / 5-7% | 100 / 0 / 39-49% | 100 / 0 / 45-59% |
| 4 | 100 / 1.6 / 33% | 100 / 0 / 44% | 100 / 0 / 58% |
| 5 | 50 / 15.6 / 25% | 92 / 6.3 / 26% | 100 / 1.3 / 36% |
| 6 | 83 / 12.8 / 26% | 100 / 9.5 / 26% | 100 / 3.1 / 27% |
| 7 | 100 / 8.1 / 24% | 75 / 15.3 / 25% | 100 / 7.8 / 31% |
| 8 | 58 / 15.6 / 30% | 100 / 6.3 / 30% | 100 / 4.1 / 36% |
| 9 | 58 / 11.4 / 29% | 83 / 8.8 / 28% | 100 / 0.1 / 30% |
| 10 | 58 / 14.2 / 15% | 92 / 9.4 / 14% | 100 / 0 / 16% |
| 11 | 75 / 16.3 / 22% | 92 / 15 / 24% | 100 / 4.2 / 25% |
| 12 | 33 / 17.8 / 21% | 100 / 11.3 / 23% | 100 / 2.5 / 24% |

Before (Phase 1 branch, 16 runs, held beam): skilled 100% on every night with 17-20 lives left, casual 94-100% on nights 5-12 except nights 7 and 11 (69-94%), newcomer 6/16 to 10/16 on nights 10-12. Taps are easier for bots than the held beam, so the numbers had to be pushed back with fog HP.

Acceptance checks, honestly:
- Abilities deal 15 to 25% of damage on Nights 5-12: partly. Casual and skilled sit at 14-36% (skilled 24-36% on nights 5-9). Flash was cut from 30 to 24 hp/s to help.
- Skilled without casting: wins Nights 1-4 (loses 0 to 6 lives, night 4 is rough) and loses at least 6 lives on every night 7-11 (passes).
- Manual beats Clockwork Keeper by 3+ lives at 1.3x HP on nights 7-12: fails. Skilled manual and Keeper are within about 1 life on nights 7-12 (manual wins by 1.9 lives only on night 5). The Keeper needs to be weaker, or the skilled bot casts too passively.
- Skilled that always early-calls loses 3 to 8 lives on nights 7-11: fails, it loses 0 to 3 (10 on night 11). Shells and finish time were not measured.
- Skilled loses 1 to 4 lives on nights 6-11 and wins 95%+: partly. Wins 100%; lives lost 3.1, 7.8, 4.1, 0.1, 0, 4.2 on nights 6-11.
- Casual 75 to 90% on nights 5-12: partly (92, 100, 75, 100, 83, 92, 92, 100). Newcomer 60%+ on nights 1-8: fails on nights 5 and 8 (50%, 58%).
- Not measured: first shot within 3 s, time with no fog in range, night lengths, the harpoon-only and new-tower-ignored checks, 60 fps with 45 fog, and the spec 6 acceptance checks (no-answer Night 5 build, whale kill needing 2 casts).

### Core-fun follow-up (same branch)
Added: Haul (once per tide turn and once at the start, free, build phase; selected-tower panel), Kelp placement highlights (gold ring where both tides cross, red dot where sand floods), two extra dock/rock cells beside the sea lane, the Old Fog Night 12 finale (3,600 HP, same fog-bank and wisp phases as the Whale, tide flips at half health and Haul refreshes, 20 lives if it leaks), and the doc's bug list: real-time countdown (done earlier), a warning when starting with no towers, one tide-turn toast, the beam cone stops at victory, Daily rule descriptions in the start toast, Daily button reads "played today", Night 12 card shows "Tide turns 4x", the victory line changes after a 10-life leak, the village hint suggests Sea Wall first. Fog now starts 1.6 tiles in on campaign nights (first shot sooner). Flash is 20 hp/s (spec says 30; ability share needed it), Keeper casts at 40% power and only when the lead is past 40% of the route. Nights 2, 3 and 6 cmul changed to 1.2, 1.6 and 0.7. Night HP multipliers are now 1.0, 1.05, 0.85, 0.95, 1.05, 1.05, 0.95, 0.85 for nights 5-12.

Final lab, 12 runs (win % / lives lost / ability share), nights 4-12:
| Night | Newcomer | Casual | Skilled |
|---|---|---|---|
| 4 | 100 / 0.8 / 29% | 100 / 0.1 / 32% | 100 / 0 / 45% |
| 5 | 75 / 13.8 / 21% | 92 / 5.1 / 20% | 100 / 0.3 / 28% |
| 6 | 67 / 15.3 / 24% | 100 / 7.2 / 19% | 100 / 3.9 / 20% |
| 7 | 100 / 7.3 / 21% | 75 / 12 / 18% | 100 / 7.3 / 23% |
| 8 | 58 / 15.4 / 26% | 100 / 2.8 / 23% | 100 / 1.2 / 28% |
| 9 | 67 / 10.3 / 26% | 92 / 7.7 / 22% | 100 / 0.4 / 23% |
| 10 | 83 / 12 / 13% | 83 / 9.7 / 11% | 100 / 0 / 11% |
| 11 | 75 / 15 / 19% | 92 / 13.9 / 18% | 100 / 0.8 / 18% |
| 12 | 8 / 18.3 / 13% | 100 / 6.6 / 19% | 100 / 0.8 / 17% |

Measured (8-run probe, `fun.mjs`): first shot after a wave starts is 1.4 to 3.2 s on Nights 1-7 and 2.9 to 4.4 s on Night 8 and later (target 3 s). Session length at 1x including the 8 s countdowns, skilled: Night 1 2.4 min, Night 2 4.0, Night 3 4.8, Night 4 4.6, Nights 5-11 3.7 to 5.9, Night 12 about 11 (targets 2, 3, 3.5, 4, 4.5-6.5, 9-10). Night 12 waves still run up to 143 s because its classic waves were not reshaped. Frame rate: headless Chromium (software rendering) held 16.6 ms frames, p95 16.8 ms, with 45 fog on screen; not tried on a phone.
Still open: the two lanes still share their last five tiles (the map has no free lane to split onto), manual vs Keeper-only is 3.4 lives apart on average (at 1.3x HP, nights 7-12; 1.8 to 4.4 per night), always-calling skilled loses 0 to 3 lives and its shells and finish time were not measured, newcomer is 58% on Night 8 and 8% on Night 12, Night 12 pacing, Haul and the new abilities have no bot support for Haul.

### Lane split, Haul bot and retune (same branch)
The high-tide lane now runs down column 5 and exits at (5,13); the low-tide lane keeps column 3. The two lanes share no tile (was five). Two lamps and a house moved off the new lane. Column 4 between them is a tile both lanes can reach. The bots haul (skilled and casual; newcomer never): once per tide turn the tower that sees the fewest cells of the coming lane moves to the cell that sees the most. Haul lifted casual from 60-80% to 92-100% on nights 5-12 and skilled to 100%. Night 12: spawn gaps are 0.6x, fog HP multiplier 0.7, Old Fog 3,000 HP; skilled finishes in about 8 minutes. HP multipliers for nights 5-12 are now 1.0, 0.95, 0.8, 0.95, 0.9, 1.05, 0.85, 0.7.

Lab, 12 runs, nights 4-12 (win % / lives lost / ability share / first shot in s), before the Night 6 tweak (newcomer 58% there):
| Night | Newcomer | Casual | Skilled |
|---|---|---|---|
| 4 | 100 / 1.7 / 28% / 2.2 | 100 / 0 / 33% / 1.4 | 100 / 0 / 38% / 1.6 |
| 5 | 83 / 10.2 / 18% / 1.7 | 100 / 1.5 / 21% / 1.0 | 100 / 0 / 24% / 1.3 |
| 6 | 58 / 16.6 / 23% / 2.4 | 92 / 10.5 / 18% / 1.7 | 100 / 2.6 / 19% / 2.2 |
| 7 | 67 / 13.4 / 21% / 2.2 | 100 / 9.7 / 18% / 1.3 | 100 / 2.6 / 23% / 1.7 |
| 8 | 75 / 16.8 / 26% / 2.5 | 100 / 1.7 / 23% / 1.3 | 100 / 0.6 / 24% / 2.2 |
| 9 | 58 / 12.5 / 27% / 2.5 | 100 / 10.6 / 22% / 2.0 | 100 / 4.3 / 25% / 2.8 |
| 10 | 50 / 14.7 / 13% / 1.9 | 92 / 4.8 / 11% / 1.7 | 100 / 0 / 11% / 1.2 |
| 11 | 50 / 15.3 / 19% / 2.6 | 100 / 12.8 / 19% / 1.6 | 100 / 0.8 / 18% / 2.0 |
| 12 | 50 / 14.7 / 16% / 1.4 | 100 / 5.6 / 22% / 1.3 | 100 / 0 / 23% / 1.4 |
First shot is now under 3 s on every night. Always-calling skilled bot (8 runs, nights 7-11, vs normal): finishes 20-40% sooner (e.g. 2.4 vs 4.0 min on night 9), ends with similar or somewhat more shells (+14 to +24% on nights 10-11), and loses 0 to 7 lives (0.3, 6.9, 0, 0.3, 0): the 3-8 target is hit on one night of five.

## Capstones, Flotsam and end-of-night flow (stacked on the core-fun PR)
Capstone pairs: every tower's level 3 is now a choice (Lance or Rapid Reel, Weighted or Barbed Net, Big Shell or Cluster, Thunder or Tolling Bell, Beacon or Searchlight, Gale Horn or Siren, Grand Mill or Sluice, Deep or Stinging Kelp, King Crab or Twin Pots), shown in a chooser with both costs equal. Tide Mill costs 60, pays 30/45/75, and only two can stand at once. All-A, all-B and mixed bot runs on nights 7-12 land within about 3 lives of each other.
Flotsam (spec 7): at each tide turn from Night 4 (and in the Daily) three cards wash up, keep one: Salvage, Driftwood, Whetstone, Lamp oil, Slack water, Tarred nets, Long fuses, Bright lamps, Bell metal, and three bargains (Thick fog, Swift fog, Wrecker's lantern; at most one per offer). No repeats in a night; offers are seeded by night and attempt (campaign) or date (Daily). Daily scores add 60 per bargain and 15 per early call. Bot pick rates over 366 offers: 22% to 50% per card (Bell metal 50%).
End of night (spec 10): results come first (with the star rules spelled out and a "Tomorrow night" line showing the next new enemy as a silhouette), then a first win shows the reveal card when you press Next night. A defeat names the fog that cost the most lives and shows its tip; Second Tide adds 50 shells. Night 12's normal waves now run a median of 16 s (p90 26-34 s); the Old Fog wave still runs about 85 s.
Newcomer wins at 16 runs: Night 6 88%, Night 8 75% (after lowering their fog HP to 0.85x). Not built: the 6-tower loadout (spec 8), Keeper tree and Village rework (spec 9), Storm per night, bargains in the Daily UI beyond scoring.

## Lasting progress, Endless, Weekly Tide

- Keeper's lens tree: 8 nodes, about 390 pearls in total (extra Flash charge 60, faster recharge 50, wider cone 40, hotter burn 50, lens 50, shorter Bell cooldown 60, longer stun 40, Clockwork Keeper at 60% 40). Respec refunds everything.
- Village buildings now carry an A/B perk each (chapel, netloft, lamp, seawall, shipwright). Swapping is free, so players can try both.
- Endless: all towers, Storm Bell available, waves generated from a cycle of three light and three heavy tides. Pearls = waves cleared / 4, at most 8 (was /2; the Village now costs 680 pearls).
- Weekly Tide: one seed per week with three rules, unlocked with Daily after Night 3. It does not touch the Daily streak.
- Endless bot probe (4 runs each, 70-wave cap): newcomer 11 to 31 waves, casual 29 to 49, skilled 34 to 49.
- Not measured: real-device feel, and how long the village tree takes to complete in real play.

## Six-tower loadout, Kelp Cove and Ice Pier (nights 13 to 28)

- Loadout: from Night 8 (when more than six towers are open), and for Storm and Daily, the player picks six towers before the night. The night's new tower is locked in. The last pick is remembered. Night 7 already has six towers so it skips the pick. Endless keeps every tower.
- Loadout probe, Night 11, skilled bot, 6 runs each: every pick won 6/6, and five picks kept 15 or more lives (control 17.8, no lamp post 19.2, crabby 17.5, no mortar 17.5, with foghorn 15.2). Worst pick was 12.0 lives, so no pick is a trap. The casual bot swung from 4.5 to 12.3 lives depending on the pick, so picking matters for newer players.
- Lab with the bot default pick (8 runs, nights 8 to 12): newcomer 88/75/50/63/88%, casual 100/100/100/75/100%, skilled 100% everywhere.
- Maps ported from the parked PR 5 and rebuilt for split lanes: both new coasts have two lanes that share no tile. The difficulty toggle was not brought over.
- Nights 13 to 28, 6 runs each, after tuning per-night fog health (13 x1.3, 20 x0.55, 21 x1.6, 26 x0.85, 28 x0.75): skilled wins every night except 28 (5/6) and 20 (6/6 with 8 lives left). Newcomer wins 33 to 100% on 13 to 27 and 4/6 on night 28. Casual wins 5/6 or better apart from night 28 (4/6).
- Not measured: real devices, whether the Ice Pier thaw reads clearly on a phone, a long human playthrough of 16 new nights.

## Storm on every night, Night 11 toy

- Every won night has a Storm variant (chip on the night card): 15 lives, fog that toughens over the last five waves, and one restriction picked by night (Lean Harvest, Swift Fog or Bountiful Sea). The Long Night keeps its own Storm with no extra restriction. Winning lights the medal.
- Bot check (6 runs, storm on): skilled wins Night 3 6/6, Night 6 4/6, Night 9 4/6, Night 11 3/6. Casual wins 6/6, 2/6, 3/6, 0/6. That is meant to be a real fight, but Storm Night 3 is gentle because it only has six waves.
- Night 11 now pays a free Keeper node (Bell recharges sooner) instead of pearls. Free nodes stay after a respec and are never refunded.
- Per-building icons were already drawn in the art pass.

## Second fun pass (ten ranked fixes)

Before and after, lab bots, 8 runs per cell unless noted. Anything under about 2 lives is noise.

1. Second Tide: fixed earlier (a comment swallowed the lives and wave reset). Smoke tests it.
2. Beam Flash is heavier and slower: 12 s per charge (was 7), 34 hp/s (was 20), Quick lamp now takes 3 s off. Casts per minute fell from 8.5 to 9 down to 5 to 5.6. Mindless caster (fires blind at the lead the moment a charge is ready, never steers) versus skilled, Nights 7 to 11: gap was 0.1 lives, now about 1.4 to 2.1. The spec asked for 4 or more. I also tried 16 s and 42 hp/s: the game got much harder for every bot and the gap shrank, so I kept 12 s. Ability share of damage stays 15 to 25% on Nights 7 to 9. Fog health on Nights 7 to 12 was lowered about 10 to 20% to pay for the weaker Flash.
3. Board taps: a tap that only closes the tower panel does not fire, a tap with no fog on the board does not fire, and a tap on a doused tower mid-wave flashes over it. Smoke tests cover all three.
4. Nights 2 and 3 now have stakes: fog health x2.05 and x1.9. Newcomer loses about 5 lives and wins 15 of 16; casual loses 0.3 to 0.8; skilled still loses none and ends under 150 shells. Casual three-star rate is 81 to 88%, not the under 60% asked for: tightening it further made the newcomer lose.
5. Night 4 teaches the tide and Haul only: no Snuffers on its last wave, the Storm Bell opens on Night 5 (reward of Night 4), Haul is hidden until the first tide turn, the first flood has a tip that points at Haul, Flotsam never offers a bargain before Night 6 or at 12 lives or fewer. Night 3's reward card now announces Daily and Weekly Tide.
6. Phone layout: tower panel buttons compacted and checked at 360 and 390 px wide, the night's new shop card scrolls into view, a soft fade shows more cards to the right. Smoke checks every panel button and the NEW card on Nights 5 to 10 at both widths. Toasts: preview chips step aside while a toast shows.
7. A build phase after a tide turn waits for the player (full early-call bonus). Other builds keep the 8 s countdown.
8. Three stars now mean flawless plus a side condition (no mortar, tower count, no Storm Bell and so on, from Night 4; Nights 1 to 3 and 10 stay flawless only). Storm chips appear on nights you have three-starred. Old Fog health 3000 to 3900. Skilled bot averaged 1.8 to 2.4 stars on Nights 5 to 11. Not met: Old Fog 70 s or more against the skilled bot (not measured), and Night 12 skilled stars were 2.0.
9. Flotsam: Salvage pays 90, Whetstone says it works on final forms, no early bargains (see 5). Held cards as chips on screen: not built.
10. Stale text: Weekly Tide toast, Fog Whale tip, README controls, Night 3 reward, Lance description. Not fixed: browser-play.mjs stall at the first tide turn, fun.mjs early-call column.

## Leftovers after the second fun pass

- Old Fog probe (`tools/playtest/oldfog.mjs`, 16 runs): at 3,900 health the skilled bot killed it in 58 s after it had reached 63% of the path. At 4,300 casual won 14 of 16 and skilled needed 59 s; at 4,800 casual dropped to 12 of 16 and skilled took 63 s. The 70 s target for the skilled bot cannot be reached without the casual bot losing the night more than one time in ten, so health is 4,100 and the target is not met. Skilled players beat it fastest because the Flash does most of the work; Flash balance is waiting on a design answer.
- Held Flotsam cards show as small chips at the top right while their effect lasts (Whetstone and Driftwood until used, Thick fog for its waves, the rest all night).
- Browser bot: it now answers a Flotsam offer or capstone chooser and the loadout screen. Night 8 played start to finish (victory, 8 lives left).
- `fun.mjs` early column now counts waves the bot called early. The bots' build time uses up the whole countdown, so they bank no early-call shells.

## Follow-up round: Lantern Burst and seven ranked items

Lab bots, 8 to 16 runs per cell. Anything under about 2 lives is noise.

1. **Lantern Burst replaces the Flash cone.** Tap a spot, 0.3 s later a circle of light 1.3 tiles wide lands there. Each fog inside takes 60 x min(2.5, 0.1 + 0.3 x fog caught); bosses take at least 60. Caught fog is lit and takes 30% more from towers for 4 s. It still clears fog banks and relights doused towers. Two charges, 12 s recharge. The Keeper tree texts were rewritten (Wide burst, Long glow, Lens). Skilled vs mindless (tap the lead fog) probe on Nights 7 to 11: gap 4.2 lives on average (spec 3.5 or more); skilled casts 3.8 to 4.5 a minute (spec 4.5 or fewer); abilities do 11 to 31% of damage (spec 15 to 30). Casual and newcomer bots now tap a spot with position error (0.5 and 0.9 tiles) instead of aiming a bearing.
2. **Night 3 reward card.** The big button is now Next night; Daily Tide is the second button. Smoke checks that the main button leads to the next night on Nights 1 to 12.
3. **Stakes.** Night 2 side goal: five towers or fewer. Night 3: no Nets. Night 4: no Mortars. The goal reads in full on the night card and under the wave counter during play. Fog health: Night 2 x1.75, Night 3 x1.38 (see bots section), Night 4 x1.15. Stakes probe (16 runs): Night 2 newcomer wins 16/16 losing 5.6, casual loses 0; Night 3 newcomer wins 16/16 losing 2.8, casual 0.2; Night 4 newcomer wins 16/16 losing 2.6, casual 1.8. The bots ignore side goals, so the three-star rate is not measurable with them (casual three-star rate is not verified).
4. **Loadout screen.** Start is pinned at the bottom; towers sit in a two-column grid that scrolls inside. The tide line is replaced by the night's fog chips (same icons as the wave preview, first-time fog highlighted) and Tide turns Nx. Towers that counter a fog first seen tonight say Good vs that fog. Smoke checks Start inside the viewport at 360x640 and 390x844, and a chip on every night 8 to 28.
5. **Shop.** Two rows of three compact cards, no scrolling, scroll-to-NEW and the fade removed. NEW clears once a night has been won. Smoke: all cards inside the viewport; no NEW on an already-won night.
6. **Kelp Cove look.** Four new tiles: tinted deep water, tinted shallows, kelp beds (on shallows no lane crosses), darker green shore. No rule changes.
7. **Storm and labels.** Fog toughening now starts six waves from the end (was four) at 0.17 per wave (was 0.24). Second Tide gives 100 shells in Storm. The Flotsam card waits for a tip bubble (the first flood tip) to be read. Per-night chips say Storm medal. Haul has its own blue button.

Retune for the Burst (fog health): Night 5 0.85, Night 8 0.62, Night 10 0.8, Night 11 0.5, Night 12 0.52, Night 19 0.82, Night 20 0.34, Night 26 0.68, Night 28 0.55. Final lab (12 runs, win rate / lives left): newcomer 92% on 3 (9.9), 83% on 5, 67% on 8, 92% on 10, 58% on 11, 42% on 12; casual 100% on everything except Night 9 (92%) and Night 12 (83%); skilled 100% on Nights 1 to 12. Nights 13 to 28 (8 runs): skilled 100% except Night 20 and 28 at 94%, Night 26 at 100% on 16 runs; casual 75% on Night 20, 56% on Night 26 (the hardest cove night), 94% on Night 28. Storm probe (8 runs): skilled wins Night 6 3/8, Night 9 5/8, Night 11 6/8, Night 12 8/8.
Not measured: touch feel of the Burst on a real phone, the three-star rate for casual humans on Nights 2 and 3.

## Bots honour side goals (three-star rate)

The runner now lets a bot honour the night's star side goal with a chance by skill (newcomer 30%, casual 60%, skilled 100%; `opts.goal` forces it). Those chances are my assumption, not measured from players. Probe (`stakes.mjs`, 32 to 48 runs): casual three-star rate 53% on Night 2, 50% on Night 3 and 44% on Night 4 (spec: under 60%); skilled 97%, 90% and 75%; newcomer 6%, 0% and 13%. To get Night 3 under 60% for casual, its fog health went from x1.3 to x1.42. The cost: newcomer loses 9.8 lives there (wins 48/48 but leans on Second Tide). The result is cliff-shaped: x1.38 gave casual 66% and newcomer 5.0 lives.

Decision (coordinator, easy to change): Night 3 fog health is x1.38, not x1.42. A first-time player losing nearly 10 lives and leaning on Second Tide on a free night is worse than casual three-starring about 66% of the time. Casual three-star rate on Night 3 is therefore above the 60% spec by a few points.

## Third round (six ranked items)

1. **Burst drawn at its true size.** The delay ring and the landing disc are drawn with arcs of exactly the burst radius (`G.fl.r`, so Wide burst is covered); the old sprite had transparent padding and read as half size. A finger held on the sea shows the circle under it and fires on release. Meter says Burst.
2. **First Burst is a hit.** Night 1 wave 1 opens with four Wisps 0.3 s apart (six at this night's count multiplier), then slower ones. The sturdy lead Wisp no longer speeds away from the group. The tutorial marker follows the lead clump and shows the true circle. Checked by hand: tapping the marker caught 6 ("x6").
3. **Boss nights.** Nights 20 and 28: fog health on waves 3 to the one before last is x1.2, the Whale x0.78. Probe (`tools/playtest/bossnights.mjs`, 12 runs): skilled lives lost fell from 9.3 to 5.4 on Night 20 and 5.0 to 4.5 on Night 28; last-wave share of lives lost fell from 49% to 23% and from 28% to 20% (spec: under half). Lives are lost on at least four different waves on both nights (summed over runs). Casual wins 10/12 and 12/12.
4. **Flotsam offers.** At most three a night on campaign nights, on the first, middle and last tide turns; a declined card is not offered again that night; cards for a tower or Bell that tonight's goal forbids are never offered. Smoke checks Nights 1 to 28.
5. **Second Tide** clears fog banks (the rewind already cleared them in one path; now it always does).
6. **Display.** Goal line hidden while a tip bubble is up and dimmed with a strike once a life is lost or the side condition is broken; held chips are icon-only in a small wrapping row; Lamp Post and Storm Bell tips show one after the other.

Lab after these changes (12 runs; newcomer / casual / skilled win rate): Night 4 92/100/100, Night 8 75/100/100, Night 12 25/83/100, Night 16 75/100/100, Night 19 42/83/92, Night 20 42/75/100, Night 26 50/50/100, Night 28 17/83/100. Stakes on Nights 1 to 3 are unchanged (casual three-star rate 100/50/63; Night 3 is over the 60% spec by the coordinator's call).

## Fourth round

- **Slack water** held the tide for the wrong waves: it replayed the two previous waves from the wave after the pick, which crossed the turn that had just happened. Now the shift starts at the last wave of the current tide run and cannot go below it, so the current tide is held two more waves and no turn is added. The card is also a no-op when no turn is left. Smoke picks it at every possible offer on Nights 4 to 28: never more turns, current tide kept.
- **Sound.** Lantern Burst has its own bright sound (throttled 80 ms) instead of the Mortar's; the haptic for a four-plus catch is the upgrade pulse, not the life-lost one; a Snuffer dousing a tower has its own low sound. Lamp oil and a few Keeper texts say Lantern Burst instead of Beam Flash.
- **Night 26.** Last wave fog health x0.6 and Night 26 fog health 0.68 to 0.5. Lab (32 runs): newcomer 72%, casual 84% (was 50%), skilled 100% with 15.8 lives left. Neighbours: Night 25 casual 100%, Night 27 casual 94%.

## The lost fleet (story text)

All story lines live in `src/story.js` (`LCStory`): one boat per night, brought home by the first win, so the tally comes from the save's won nights and the save format is unchanged. The UI only reads it. The Old Fog is listed in the Keeper's Log through `Camp.logFog()`, not `LC.ENEMY_ORDER`, which the sim and bots use.

## Full-bleed coast

The painted coast fills the whole screen; the 16x8 board keeps its tile size and place, and the controls float on the painting.

- **Canvases.** `#scene` (created by render.js, fixed behind everything) holds the picture. `#cv` keeps exactly the board's box and only takes the taps, so ui.js, the smoke test and the tools still measure tiles from it. The share card uses `LCR.boardImage()`.
- **Terrain.** `terrain.js` paints an extended map: margin cells repeat the edge cells, drifted a row or column further out so bays and headlands form, lanes run straight off, and pines, skerries and grass patches appear only outside the board. Hashes use board coordinates, so the board itself looks the same on every screen size.
- **Fog.** It fades in over its first tile from a haze at the lane's entrance and walks on past the screen edge when it leaks.
- **Docks.** A lone or pier-end dock is a small jetty on piles.
- **Light.** Ambient night went from 0.6 to 0.5. The vignette also darkens the left and right edges under the buttons. The glow is now added straight onto the picture instead of through a screen-wide layer, which keeps the frame cost about where it was.
- **CSS.** The overlay, pause, leak and dawn/dusk tints are fixed to the screen, not the board or `#app`.

## HUD clarity pass (star goal, build ring, rule card, plain words)

- **Third-star goal.** The full sentence shows only before wave 1, placed in the corner of the board that hides the least (lane first, then build spots). From wave 1 it is a round star beside the wave dots; tap it to read the goal. A lost goal is a dim outline star with a friendly line, never a strikethrough.
- **Build ring** only offers towers that can stand on the tapped tile (too dear ones stay, dimmed, price in red), so it has at most six buttons and every button carries the tower's name. Near an edge the ring becomes a block of rows beside the tile. The wave preview, star goal, rule card and tip bubble step aside while it is open.
- **Daily, Weekly and Storm rules** are a small card that closes on tap or at wave 1, replacing the long toast.
- **Endless results** show waves survived, best run and pearls only. Daily dates read as "December 22"; stored keys are unchanged.
- **Text.** Tower stats and upgrades are written out in words. A few `sim.js` strings changed (text only).

## Night select is a painted coast map

The list of night cards is gone (the owner dislikes stacked cards, and the genre's best use a world map). There are three coasts, one per screen, with a lantern on a winding road for every night.

- `LCTerrain.paint()` draws a still painting of any map grid with the battle board's own painter, so the maps and the battles look like one world. It never touches the board's cache. Ice Pier gets a snowy palette in the painting only.
- Each coast is a 22x10 grid in `src/screens.js`, stretched to fit the screen so the road stays clear of the title, buttons and card. The road may dip lower on the left than on the right, where the card stands.
- Tapping a lantern selects it and tapping it again, or Play, starts it. The next night is selected on opening, so playing is still one tap.
- One boat is moored for every night won, matching the story's boat count. Coasts you haven't reached are dark and foggy but can be looked at.
- Paintings are cached per screen size; the neighbouring coasts are painted a moment after opening.

## Progress on the night map

- **Fixed moorings, spread out.** `spots(coast, screen)` gives every night of a coast one mooring, worked out from the screen alone, so a boat never moves when another comes home. They are spread as far apart as the water allows, with clear water between hulls and sails, and the first nights take the places furthest from each other so later boats fill the gaps. Nan's Patience is drawn a little larger and placed first, in open water near the middle of Ice Pier. Boats are about 36px long on an 844x390 screen and 25px at the smallest (667x375 with notches). The strip behind the title and chips is used only when the water below can't take everyone. Harbor and Ice have more open water. `tools/map-check.mjs` checks all of this on six screen sizes, in parallel.
- **A village that grows.** Every coast has each of the five buildings once (plus a plain cottage or two). Not rebuilt, a building is dark, patched, boarded and leaning; rebuilt, it is whole, lit, with a flag or chimney smoke (`assets/map-*.svg`). Buildings look for free ground near their place, apart from each other where there's room, and the seawall only at the water's edge. A building and its villager are placed as one footprint, so on small screens a building may be drawn smaller to keep them together.
- **Villagers** stand outside their building on Harbor Village only. On all three coasts the same five people would read as copies. Nan waits by the Ice Pier lighthouse once the last night is won.
- **Teasers.** An unwon reward is its own art in deep navy with a brass rim, with a sentence for its kind that doesn't name it. The next lantern also wears a small one when a tower is waiting.
- **The Old Fog** is one `.ns-oldfog` element per coast: far, faint and small at the coast's first night, nearer and clearer with each win, looming by the boss lantern on his night, gone once beaten. The moorings leave him that water. After Night 28 he sits by Nan's lamp on a spur off the pier. Only CSS transforms move him.
- **For scenes.** `LCUI.mapKit` exposes the painting. A mooring's `size` is the boat's length in px (pass it straight to `boat`). `oldFogAt(coast, screen, next)` takes progress as a night number; after the last win pass `notYet` as a fourth argument to ask where he stood before it.

## The map scene after a first win

The unlock card's gold button says "Play Night N" after an ordinary night (see the hand-over below); before nights 13 and 21, or when a save has gaps, it says "On to Night N" and opens the map with its Play card. After Night 28 the results screen's gold button is "See the coast", with "Play again" second. A first campaign win waits in the save as `pendingScene` (optional, so old saves and codes are unaffected) until the map has shown it: other runs and a reload keep it, a newer first win replaces it, and the pause menu's map never plays it.

- **The map underneath is the finished one.** `src/mapscene.js` lays the old picture and its own canvases over it, holds lanterns, header and card back with classes and transforms, and undoes all of it, so a skipped or finished scene is the same page as a plain visit. One tap skips; the tap goes no further. A resize ends it.
- **Three versions.** An ordinary night (3.2 s): lantern, boat, road, Pip, next lantern, card. Nights 12 and 20 (7.45 s): the Old Fog leaves, the view moves east until the lighthouse stands at the left edge, its gold beam pushes across cloud banks over the new coast, they tumble apart and curl away for about 2 s, then a beat in full colour, the name, Pip and the card. Night 28 (6.45 s): Nan's boat, Nan hops ashore, lanterns, beam and fireworks over sea and sky only, then her lamp lights at the pier and the Old Fog drifts over to sit by it.
- **The cloud banks** are drawn once per screen size at device resolution (scalloped billows, navy outline, flat tones, moonlit rim, a warm edge sprite for the beam), in three depths laid out by hand, and only moved with CSS transforms.
- **Boats sail in bow first.** `layout` picks each mooring's facing from the easier way in off the screen (`approach`), going round land, lanterns, chips and the Old Fog. The painted fleet faces the same way.
- **The first frame needs one coast.** Painting starts at the moment of victory, as one queue of short jobs (`sceneQueue`): the coast as it stood, then the win, then (nights 12 and 20) the next coast, fog and beam. The scene finishes the queue between its own frames and holds the timeline (at 1.9 s on a crossing) only if it must. The terrain painting is cut into smaller stages, with the same pixels.
- **Taps** count from 0.7 s after the scene's first painted frame, so a double tap on the button that opened the map doesn't skip it.
- **Canvases are given back.** A finished scene frees its pictures and sprites; a battle starting frees every map canvas but the ground of the coast being played (`UI.dropMap`).
- **One time value.** `UI.mapScene.seek(ms)`, `play()` and `skip()` drive it for tests; `node tools/critic/tour.mjs --only scene` photographs it.
- **Reduced motion** gets a short fade into the finished map.
- **The hand-over: one tap from the unlock card to the next night.** "Play Night N" (`UI.sailTo`) plays the same scene with no Play card, map buttons or arrows. When Pip arrives the night's name shows where the card would be (the one spot each coast keeps clear of lanterns), then a navy veil closes and the battle opens under it, about 4 s in all. A tap goes straight to the night; a resize, reduced motion or stopped frames do too. The tower pick still opens before the nights that have one. The night toast is left out, since the name has just been shown.
- **A scene that was never shown is dropped** once a later night is started. A reload, a replay and the side modes keep it.
- The victory card's gold button reads "See what you won" when the unlock card follows, and "Next night" otherwise.

## The Village is a painted place

The two scrolling lists are gone. `src/village.js` draws a harbour at night (the night map's terrain painter and boats): the five buildings stand along a lane with the lighthouse at the end, villagers who are home stand by their building, Nan by the lighthouse after Night 28, and every boat that is home rides at anchor. Prices, perks and effects are unchanged.

- **One card.** Tapping a building shows it on the card: what it does and one Rebuild button, or how many pearls are still needed. Once rebuilt the card holds its two perks side by side. Tapping the lighthouse grows the card into a panel of the eight keeper upgrades. Nothing scrolls.
- **Opening** selects the first building you can afford, else the cheapest one left, else the lighthouse (as a small card with a button, so a finished village is seen before the panel covers it). "Changes start on your next night." shows only while a run is waiting.
- **The rebuild** takes 1.8 s on one time value (`UI.village.seek(ms)`, `skip()`), and a tap skips it. Pearls are paid and saved before it starts. The fifth building brings fireworks and a line from Pip. Reduced motion gets a short fade.
- **Painting** shows a flat sketch in the first frame and fades the full painting in over it. Its canvases are released when the screen is left, however it is left. Big windows scale the whole scene up.

## Keeper's Log as a logbook

The log is a book lying open on a dark desk, drawn with CSS and inline SVG only (`UI.showLog` in `src/screens.js`).

- All 17 entries are sketched straight onto the left page, so nothing scrolls. An undiscovered one is a pencil silhouette with a "?" and no name; the chosen one is circled.
- The right page has the drawing, name, description, Nan's note (fog only) and the tip as a pinned slip. Sketches, the page arrows and a sideways swipe all turn the page; reduced motion swaps it without the turn.
- On big screens the whole book is scaled up, not reflowed.
- Three tower tips now start as full sentences.
- While a battle banner shows, floating numbers are held below it and below any message under it, and in a giant's fight the banner sits lower, clear of the name.
- "See the coast" is offered after a win only.

## The coast you defend is your village

Each battle house is its building from the Village (`HOUSE_ART` in `src/render.js`): a ruin until it is rebuilt, then whole with lit windows. Positions, rules and rewards are unchanged.

- **Size.** The drawing is a little larger than its tile and stands on the tile's ground line, pulled in where the fog's road, a dock or a lamp post is next to it. It draws under towers and fog, with a slight tint so towers stay the brightest things.
- **Ruins** get a little moonlight at night so they read as houses.
- **Sea Wall.** Its map art is a bridge over water and no battle spot is by the sea, so inland it is a cottage behind that wall (`assets/house-seawall.svg`, `-old.svg`).
- Harbor Village has four house spots, so the Shipwright doesn't stand on that map.

## The opening, and moving between places (2026-12-25)

Owner: judge transitions as strictly as screens. The page opened white, then navy with loose HUD buttons and broken pictures, and most screen changes were hard cuts.

- **Opening.** Static SVG and a few lines of critical CSS at the top of `index.html`: no script, font or picture file is needed for the first paint (the title is drawn as Fredoka and Nunito outlines). The game's stylesheet now comes after it, so it doesn't delay that paint. It stays at least 900 ms from first paint (a tap skips that), then dissolves into the first real screen. After 10 s it offers "Try again", by CSS alone.
- **Veil.** `UI.go(event, change)` dims to soft navy, changes the screen underneath, waits for it to be drawn (the Village: up to 250 ms for its painting), and lifts. Used for every full change of place; cards over the battle keep their pop-in. Only a player's tap (a trusted event) gets it, so tests and tools stay synchronous. `UI.on` adds it for the pause menu's All nights, Village, Keeper's Log and second-tap Restart by their ids; if those ids change, update `PLACES` in `src/ui.js`.
- **Cost.** A change of place is first visible about 130 ms after the tap (before: about 20 ms) and takes taps at about 170 ms. The Village is about 300 ms, and arrives painted.
- **Filming.** `node tools/critic/flows.mjs URL OUTDIR` films the flows, the opening (`--open`, with slow 4G) and tests taps (`--taps`).

## Pause card and Settings (2026-12-25)

- The pause menu had grown to 13 look-alike buttons. It is now one card: a gold Resume, Restart (two taps, forgets after 3 s) and All nights, then three brass discs for Village, Keeper's Log and Settings. A tap outside resumes, except in the first 300 ms.
- Settings holds real switches (the whole row is the button) and "Back up your progress". Rows that don't apply (Auto-Burst before Night 5, the drawing rows without WebGL) are left out and the grid closes up.
- Pause, Settings and the save code swap without fading, so the board never shows between them. Saved values and defaults are unchanged.

## Review fixes: ways out, double taps and Settings (2026-12-25)

- Restart's "Tap again" ignores taps for 450 ms and turns warm red-orange, so a double tap can't end a run.
- The tower pick has a back arrow to where the player came from (`keepOverlay` sets that screen aside whole). `startRun` leaves the old run alone until the night starts. After the map's own scene, back is the map.
- Resume (and Settings on the map) fade out in 110 ms; the game and taps are back at once. `UI.closeOverlay` is still immediate.
- Settings is also a gear on the map, shown in a sheet over it. The save code screen is "Back up your progress" with the same arrow.
- Escape closes Settings or the save code, resumes from the pause card, and pauses a battle.
- The night's name plate fades with the veil when the tower pick follows.
- The opening line is "A cozy tower defense by lantern light." (outlines), the slow line comes at 14 s, and Night 1's story line lasts 2.4 s.

## Nights 1 to 4, the free part (2026-12-25)

A stranger decides on these four nights whether to pay, so each one now has something to remember.

- **Night 1** (tides LLLHH): three waves on dry sand, then the tide comes in for the first time. It leaves 60 shells, lights three good spots by the new route and gives one tip. The turn is not announced beforehand on this night. A small leak shows only the ring where it slipped by, not the red screen.
- **Night 2** (LLLHLL): high water for one light wave. The first flooded wave was killing the browser newcomer, so it is small and the final wave stays the big one. A netted Puff loses its fluff, so Harpoons hit it for full damage.
- **Night 3** (LLLHHH): Crawlers come in packs. A Mortar blast splits armor for good. The first Flotsam (three cards, keep one) comes at the tide turn, with easy gifts only.
- **Night 4** is now "High Water": towers and tide together, and Haul starts here (it is off on Nights 1 to 3). The Old Fog passes after the last fog is popped (see the review fixes below). It can't be hit.
- **The tide turn** is about 2.5 s: the waterline sweeps the sand with foam, towers bob and get wet, the new route lights up, and a swell plays. Ebb is quicker. Any tap hurries it. Reduced motion keeps the fade.
- **Flotsam cards** wait for the sweep and for a tip to be read, in the frame loop, so another panel only puts them off. Asking for the next wave shows them at once.
- **The dark board** came from the defeat tint staying on after Second Tide. It is removed on rewind, and the flooded lane has some moonlight.
- **Balance.** Night HP: N2 0.95, N3 0.98, N4 1.16. Harpoon-vs-netted-Puff and Mortar armor-splitting apply on every night, which made some later nights easier for newcomers, so HP on N5 0.72, N20 0.64, N22 1.23 and N28 0.765 takes that back (120-run lab, within about 5 points). Storm Tide on Nights 1 to 4 has the new tides too.
- **Tests.** The smoke check for Flotsam now waits for the sweep to finish. The browser player taps through the story beat. The lab bots are unchanged.
- **Not met.** Skilled players finish Nights 2 and 3 in under 4 minutes.

## Nights 1 to 4, after review (2026-12-26)

- **The Old Fog's pass** is between waves, not over the lane: there is one tile of sea above the top lane, too little for a creature that size. About 4 s after the last fog, tap to skip (the first 400 ms ignored). The HUD steps aside, the arrows fade, and your lighthouse's beam finds it. It is 40% smaller, hazed, fully in the picture, and drawn after the night shading so the stolen lamps stay warm. It has its own drawing (`enemy-oldfog-far.svg`, `fx-oldfog-lamps.svg`): soft raised brows, no fangs, no small gold eyes, looking at the light. The boss-night art is unchanged.
- **The ending card** (first win) is on the same sea: two lines and a question, while the Old Fog turns away and drifts off small. The Storm Bell is left to the reward card. The win is saved when the pass starts.
- **Night 5's opening line** follows on: the lamps are already known to be gone.
- **Flotsam cards** never interrupt: they wait while a tower is picked, moved or placed, the build ring is open, a finger is down or a tip is up (no time limit; the wave button still brings them), and ignore taps for 400 ms.
- **The first tide** clears other messages; "+60 shells washed up" rides the wet line.
- **Third-star goals:** Night 2 is 4 towers or fewer (was 5), Night 3 is 6 towers or fewer (was "no Net"). Fog is unchanged. In the lab a player who tries for it earns it (casual and skilled 94 to 100%) and one who doesn't never does.
- **Bots:** on Nights 1 to 4 they drop a tower cap once a life is lost (the star is gone, and the game says so), and a casual bot under a cap below 5 now upgrades. Neither touches Night 5 onward.

## Uncharted Coast, first playable (2026-12-25)

- A replay mode meant to replace Daily and Weekly Tide later; both stay for now. No server: a run is a seed, shared as a six-character code.
- The coast maker builds on a coarse lattice and rejects anything that fails `checkCoast`, so lanes never touch, always fork after a short shared start and have room to build.
- 40 finds in five families. Offers lean toward families you hold and always include one other. One free "Look again" a run.
- Lamp Post and Bell Buoy are lent in this mode so every family can be built. Village perks and Flotsam are off, so a shared code plays the same for both players. Pearls are a quarter of the waves survived, at most 8.
- Wave 1 is six Puffs: with ten, two Harpoons lost most of the lives before the player had done anything wrong.

## Uncharted replaces Daily and Weekly Tide (2026-12-26)

The owner does not want to keep putting out new things after release, so the two dated modes are gone and Uncharted Coast, which makes its own coasts, takes their place. Endless is unchanged. Old saves still load: pearls and records stay, the daily keys are simply no longer read.

- **Night 3** now brings the Village: the mail boat Late Again carries the villagers' savings, 30 pearls. The card's main button is still the next night.
- **Uncharted opens after Night 4**, with one glow on its map button and one line, never a card in the way of Night 5.
- **Tide reading.** Only the lane in use is drawn as a lane. The sea lane is a lit channel with buoys, and the other lane is a faint washed-out trace. From one wave before a turn the coming route shows as a dotted line, with a line saying whether the fog will swim or walk. This applies to the hand-made nights too.
- **Curve.** Pressure moved into waves 6-9 and 11-14 and the three cliffs came down. "Keep going" toughens fast, adds a named twist every three waves, and lets shells buy extra finds, so strong runs end around waves 20 to 30.
- **Coasts.** Both lanes end near the lighthouse, and the maker rejects coasts where the high-tide lane is too short to defend.
- **Finds.** Wide cast, Third shell and Harbor interest became Spear and net, Crossfire and Mixed crew, which change what you build. The Tide family is stronger, Chain reaction is weaker, texts say what each card really does, and "Goes with your" only names real combinations. Every card is checked to survive Second Tide.
- **Tests.** The smoke checks for Daily and Weekly now check that Uncharted stands in their place (Night 3 shows the Village, start, results, share, lock before Night 4, friend link, saved run). The rules-card check uses Storm Tide and the leave-run check uses Endless.
- **Not met.** A picker that chases combinations still takes Chain reaction in more than 60% of its winning runs when it is offered.

## Last fixes before shipping (2026-12-26)

- **Reduced motion** is read from the system. The tide is a fade, the first tide's banner, shells and tip take turns, and the Old Fog only fades. With motion on, the Old Fog turns by cross-fading, and the beam follows it.
- **Night lines.** The "Play Night N" name plate shows the night's opening line and stays long enough to read. A tap that skips it shows the line on the board instead.
- **Messages** fold the find chips and "Buy a find" away. The Snuffer warning is said once a night or run.
- **Warm lamps** and the Burst's light are no longer wiped by the lamps' own update (campaign win rates moved by at most a point). Primed fog popped by a blast goes off at full strength.
- **Coasts** never end beside the Burst or Start buttons, and a slow one is charted in slices behind the change of place.
- **Keep going:** past wave 15 no wave takes more than 6 lives, so a run fades over two or three waves.
- **Tests.** The map-scene smoke check now sets the Uncharted line as already seen, because that line now follows the scene on Night 4's map view; new checks cover the line itself and text reading "undefined".

## Computer-size windows, the rewind offer and the map buttons (2026-12-26)

- **One design, scaled up.** Cards are laid out once, on landscape phones, and every landscape window uses that two-column layout. On windows of at least 1000 x 600, `main.js` sets `--z` (up to 1.75) and cards, ring, tower panel, tips and banners are zoomed by it; rails and HUD buttons grow through `--k` (up to 1.6). Phones keep `--z` 1. Code that positions zoomed things from screen rectangles divides by `App.uiZ`.
- **Map** lanterns and controls are larger again from 1700 x 950.
- **Rewind offer:** Pip beside the words, a small Give up and a wide Rewind in one row. Both ignore taps for the first 450 ms, because the card can appear under a finger still tapping the board.
- **Map buttons:** a little padding around the labels and narrower minimum widths, so "Keeper's Log" and "Uncharted" stay apart without the card moving.
- **Not checked:** Safari and Firefox at computer sizes. CSS zoom measures differently in older Safari.
## Uncharted cards use the width (2026-12-26)

- **A sea chart** of the coast (sea, sand, grass, both lanes, the lighthouse where it stands) is drawn as inline SVG from the coast's own rows and way-points. A coast that isn't made yet fades in once it is, so no tap waits for it. A coast nobody has found is a fogged chart.
- **One shape for the cards:** chart on one side, words on the other, one row of buttons with the gold one last. Code entry swaps the words and the row in place, so nothing jumps and there is one gold button.
- **The 15-wave win** inks the chart in once and lights the lamp (about 1.5 s, buttons live at once, still with reduced motion). The end card that follows has its own heading.
- **Night 4's reveal** says that Uncharted Coast is now open on the map.


## Uncharted Coast cards: review fixes (2026-12-26)
- The finds card keeps its foot to one row: up to six held finds show as pictures, and with more you see the last five and a "+N" chip that opens the whole list and comes back to the same choice. A find being read floats over the foot of the choices, so it is never below the edge.
- With a run waiting, "Sail to a new coast" asks with a second tap (the Restart guard), and "Try CODE again" is left out when CODE is the waiting coast.
- After "Keep going" the finds come 2.5 s after the tap (or when the tide has finished turning), so the message is read first.
- A rewind clears what was still queued from the lost wave, says so first, and drops that line when the next wave starts.
- Board taps are ignored for 350 ms after "Back to your coast", "Back to the coast" or a find closes its card. The build ring closes when the window is resized.

## Uncharted: a waiting coast is never dropped by one tap, and small resizes are ignored
- While a run waits, New coast, Friend's coast, "Try CODE again" and "Sail there" each ask with a second tap. The waiting coast's own code, typed or from a friend, leads back to the run.
- A message said only once (`must`, now including the twist lines) that a card covers before it has been read is said again when the card closes.
- A height change under 8 px (same width) neither lays the board out again nor closes the build ring.
- Computer-size windows only: the Night 1 suggested pad's light sits under its arrow, and the marker's lines grow with the window.

## 2026-12-26 Village prices
Net Loft 60, Lamplighters 90, Sea Wall 130, Chapel 170, Shipwright 230 (680 in all). Winning free Nights 1-4 pays 74 pearls, so a player affords one building and saves toward the second. Replaying a won night or Storm Tide pays half the pearls. Typical first-win schedule: Nights 3, 10, 14, 18, 22 (later still if pearls also go to the Keeper tree).

## 2026-12-26 Board rules and words made true
Rules changed only where a promise was broken: Bell metal takes 15 s off the current bell recharge (floor 10 s); Slack water is offered only if the tide still turns afterwards (never in Endless); a moved Tide Mill doesn't count against its own cap (`LC.canMove`); the Old Fog's tide turn respects Move two towers; calling a wave early pays the Uncharted finds at once and offers the owed find at the next pause; Lit fuses covers the Burst's own pops; Good catch gives its full refund and counts the Twin beam; Uncharted cards that can do nothing aren't offered (the Old Fog's mid-fight turn is not counted as a turn left). Mixed crew + Bulk order is no longer called a pair. Screens should read `LC.burstRadius`, `LC.burstRecharge`, `LC.lampReach` and `LC.waveList` instead of copying rules.

## 2026-12-26 Build lights and reach circles
- Every buildable spot still has a light on its centre. How loud it is follows how much road a tower there would reach; size, warmth and twinkle differ per spot, so the even spacing does not read as a grid. Pools are irregular and soft, with no tile boxes or hard discs. Lights near the finger or pointer brighten.
- The hint lights (prep on Nights 1-4, and after a wrong tap) mark every spot where a tap opens the build ring, so water spots and Kelp's path spots are included, as quiet specks in their own colours.
- While placing or moving a tower, the same lights mark where that tower can go. For Kelp, the spots both tides' routes cross are the gold ones (this replaces the gold rings).
- Circles come from the rules: the tower's own level, capstone and ground; for a Lamp Post the speed-up reach, with its own light as a glow inside; the Mortar's blind spot in the middle; the Burst's real radius.

## 2026-12-26 Screens say what the game does (words and HUD)
- A tower panel always shows the tower's real description; "waterlogged" is added after it. Crab Pot damage is quoted as dealt to ordinary fog (held fog takes 25% more).
- A tip that asks for something no longer possible leaves. A tip waits (hidden) while the tower panel is open.
- A repeated reply ("Now tap the fog", "still recharging") is said twice a night, then the Burst button shakes.
- Auto-Burst and Move two towers count at once; a move already used stays used when the perk is switched.
- Waves without an end show a 12-dot window around the wave at hand.
- Storm Tide stars are explained by its own rule: winning, 15 lives or more, never rewound.

## Truth-check fixes and review tools (2026-12-27)
- After a wrong tap the build lights answer the tap: strong beside it, faint embers far off (every legal spot still has one), and water and road spots stay quiet unless a water tower or Kelp Snare can be paid for. Nights 1-4 prep lights are unchanged.
- Night balance is pinned by `tools/critic/balance-check.mjs` against `balance-baseline.json`. After an intended balance change, record it with `--update --reason "..."`.
- `gift-check.mjs` picks every washed-ashore card and measures what it gives, with each perk and lighthouse upgrade.

## Build lights have a floor (2026-12-27)
"There's two build spots here but one light." Every land spot drew a light, but the quietest ones could barely be seen, above all after a wrong tap, while the message said to tap a glowing light. Now a land light is never fainter than a small warm lantern, the lights near a wrong tap are as strong as the best ones by the road, and water and road specks stay quiet for players without a tower for them. Size, colour and twinkle still differ from spot to spot. `shown-check --only lights` measures every land light against the board without lights and fails under a minimum brightness difference.

## A night survives a reload (2026-12-27)
Story nights, Storm Tide and Endless are kept in their own optional key (`lantern-coast-night-v1`, `src/keep.js`); the save and save codes are unchanged, and loading a code drops the kept night. What is kept is the game as it last stood with the board clear: every change in a build phase, or the moment Start was tapped. A reload mid-wave goes back to that wave's start (after calling waves early, to the first of them), so lives lost and Bursts spent in the unfinished wave come back; that is the one thing a reload can undo. Waiting after a reload recharges Burst and the bell no longer than the countdown would have, and there is no countdown, so no early-call shells. A night that was lost with the rewind still on offer comes back on that card. Winning, giving up, restarting or starting another night clears it. Uncharted Coast keeps its own run as before.

## Role-review fixes: nights, cards and banners
- Night 11's free Light clapper, already bought: the pearls come back and the upgrade counts as a gift from then on (a reset doesn't refund it again).
- A rewind also takes back the lost attempt's leaks, so the defeat card counts one attempt.
- A tip and a message stack and never lie on each other; held cards hide while a message is up. layout-check has three banner screens.
- On a tide sweep the cobbled road on dry ground fades as one piece; only water and sand are cut at the waterline.
- PAUSED after a tab switch takes a tap anywhere on the board.
- The map after a first win can be skipped from 350 ms (the hand-over from the reward card keeps 700 ms).

## Small truth fixes (chips, Light clapper, Move tip)
- A wave preview shows one chip per kind of fog, with the total, in order of first appearance.
- Light clapper is worded as what it takes off (15 seconds), so it stays true with the Chapel perk.
- The Move tip goes once Move is tapped, and does not show with a move in hand or over a card.

## Lights only when they can help (2026-12-27)
The owner was not sure about the rows of lights ("is there a better visual way to handle this"), saw three ground looks, and chose: "Can we do A but have the old lights as what appears to helps?" (2026-12-27).
- At rest the board has no lights. The lights from the live game, one on every legal spot and looking as they did, fade in (0.2 s) and out (0.4 s). The ground-light drawing (`src/marks.js`) and its `window.__marks` switch are removed.
- When they come up:
  - after a tap that can't build, but only with shells for some tower (without them the message says what a tower costs, and no light offers a spot);
  - with the build ring (under it, with no dimming) and while a tower is moved;
  - while a message asks for a tower: "Build a tower first" after Start with no tower (every night and Uncharted), and one slow breath with "Build it/them, then tap Start";
  - after Night 1's first flood, with "build by the lights", for as long as that message is up and 3 seconds more, never under an open tower panel;
  - on Nights 1-3 not yet won: one breath of about 4 s as each prep starts, and once more in that prep, about 4 s, after 8 quiet seconds (changed 2026-12-30: staying lit read as a grid). The quiet counts from the last touch or from when the breath ended.
  - on Nights 1-4 not yet won, in any prep with no tower standing, after 4 quiet seconds, and they stay until something is touched or the wave starts.
- Until the first tower on Night 1 (every try until it is won) only the tip's one bright light shows: no breath, no idle return, no lights under the ring. A wrong tap and Start still light every spot, and Start no longer takes that tip, its light or its arrow away. That first night has no opening breath; "build one more" is its breath.
- Rows of lights are on screen only at those times, by the owner's choice. The quality bar against a tiled look still holds for the board at rest, and `tools/critic/pattern-check.mjs` judges that.
- The live game's separate pulsing rings on three spots after the flood are replaced by these lights.
- `shown-check --only lights` asserts every legal spot has a light and no other spot does whenever lights are up, and that there are none at rest; it also checks each occasion above, and on an untouched page reads the light level over time.
- The lights asked for by a message go out as soon as the wave starts, so none lie on the board while the fog comes in. Road lights far from a tap are a little brighter, because one could not be seen in an Uncharted coast.

## The hold: nothing runs behind "turn your phone" (2026-12-28)

- `src/hold.js` owns one answer (phone upright, or tab hidden) and one clock. The files that show things take `performance.now`, `setTimeout` and `clearTimeout` from it, so anything new in them waits by default. While held, the clock stands still, CSS animations pause, the main loop neither steps nor draws, and sound is off.
- On return, a message on screen gets its whole time again (timers made with a third argument, `true`), as do the night's name on the map and the build lights' breath.
- The opening waits and is then seen for its usual 0.9 s, followed by the first line in full.
- Analytics, painting budgets and coast generation stay on real time.
- So nothing can stick: the state is read again on resize, orientation change, visibility change, every tap and twice a second.

## Playing through to the end: runs that are waiting, records and late-game lines (2026-12-28)

From two reviewers' play. No balance or rule changes.

- **A waiting run is never ended by one tap or a double tap.** Every "tap again" goes through `UI.confirmTap`, which ignores a second tap within 450 ms. A run counts as waiting once it has a tower or a wave, so a night built but not started, or reloaded during wave 1, counts too. Every start that would end one asks, in words naming what is lost, and on the map the tapped button itself turns red and says "Tap again" until the line goes. A coast between waves is saved as it stands, so leaving it is not asked about; mid-wave it is. While an Endless run is waiting, the Endless button goes back into it, and the pause menu's Restart starts over. `state-check --only held` crosses every route with every kind of waiting run.
- **A finger down on the board is forgotten when the game is put away** (phone turned upright, tab hidden), so lifting it there spends nothing.
- **Records are kept as they are earned.** The Endless best is saved as each wave is cleared and shows on its map button. A coast held for 15 waves is paid (pearls and the run) when another is sailed.
- **Storm Tide is remembered night by night** (`stormWon`, and a new optional `stormBest`). Old saves: Storm wins with no per-night record were the Long Night's; a single best-stars figure is given to a night only when one night has been won, and is otherwise left unsaid.
- **Burst before a wave** does not arm and spends nothing. An armed Burst is put away when the fog is cleared.
- **Uncharted takes no village or lighthouse upgrades** (as decided for the first playable, so a shared code plays the same for both). The Uncharted card, the lighthouse panel and the Village during a coast now say so.
- **Settings in short, wide windows** is three columns, so rows stay 44 px without scrolling.

## The free edition's full-game card (2026-12-29)

The paid page is now a plain download, so buyers have no code. The price is unchanged.

- The card says what is sold: a download with all 28 nights that plays in a browser on a computer, offline, and that a save code carries progress into it.
- It offers something to do now: Uncharted Coast (before Night 4 is won, the free nights).
- Unlock codes still work, behind a small text link. One gold button at a time.
- Lines in the free edition that led to paid content now say so ("Full game" on the map card, "Back to the map" after Night 4, Settings, the results cards, locked nights, the Log, Storm Tide and Endless).
- The Storm medal button on the map and the Back arrow on the Uncharted card take a 40 px tap (both editions).

## Second pass for strangers (2026-12-29): fonts, mouse, keys and an honest Village

No balance, rule, reward or save-format changes.

- **The typefaces ship in the game** (assets/fonts, OFL; four star and circle marks come from a DejaVu subset). The build inlines them with their licences: about 119 KB more page, 79 KB more over the wire, opening time unchanged. No request goes to another company.
- **Mouse.** Hover states exist only under `(hover:hover) and (pointer:fine)` and use `filter` and `translate`, so nothing moves around them. Over the board the pointer says what a click would do.
- **Keys.** Esc presses the Back or Close on top, or closes what is open on the board, then pauses. Space and Enter start the wave or skip a scene when nothing has the focus. Buttons pressed with a pointer give the focus back.
- **The free edition says which upgrades do nothing yet** (`LC.perkHelps` reads the night and map tables), and picks a useful building first. Long glow is not marked: besides the longer reveal it keeps the Burst's extra damage on lit fog, which works on the free nights.
- **Night 1's first tip names the goal.** "Level-up" is "Upgrade", as on the button. Settings lists Sound, Music and Full screen first, and Vibration only where the device can buzz.
- **The map's night card** puts its title across its whole width at every size, so no lantern number or coast arrow is under it.
- **The free edition's Storm Bell reward** says it can be rung on Uncharted Coast (free, and the run has the bell) and reaches the story at Night 5 in the full game.

## Third pass for strangers (2026-12-29): things that look tappable, cut text and the second try

No price, wave, timing, reward or save-format changes.

- **A Village name plate or price tag selects its building**, with the same pointer and hover as the house. No building's tap area covers a neighbour's. The pips under a map lantern open its night too.
- **No shortened text.** The tower pick shows every description whole, and is tighter in short windows to make room.
- **Narrow phones with notches.** The map's bottom bar no longer reserves a sixth place when there is under 600 px of usable width, the held night's Resume keeps space round its word, the Keeper's Log labels are a little smaller when a page is under 266 px, and the tip stays clear of the fog chips.
- **The Village's note while a night is held** sits on its own line.
- **Night 1's tip and light stay until Night 1 is won**, so a lost, restarted or reloaded try still has them. These tries also open with the same sturdy first Wisp as the very first one.
- **A player who builds nothing on Nights 2-4 is shown where to** (see "Lights only when they can help"). The board still has no lights at rest.
- **2x speed still carries into the next night.** The player chose it, and the badge shows it.
- **Before shipping:** the lighthouse panel says "Changes start next night." while a night is held; the move hint says tapping the tower again leaves it; Lit fuses is reworded; "Tap to skip" has a dark pill; towers not chosen in the tower pick are at full strength and the chosen ones are gold-edged and ticked; the Keeper's Log uses smaller pictures on narrow pages so the longest entry ends above the page arrows.


## WebKit runs of the checks (2026-12-30)

The owner plays in Safari on an iPhone, and every check ran in Chromium only. `tools/critic/webkit.mjs` runs the existing
tools in WebKitGTK through WebDriver, standing in for the parts of Playwright they use, so a tool needs no change to run in
either engine. Init scripts and page errors go through a local proxy. `WEBKIT_DISABLE_DMABUF_RENDERER=1` is needed here:
without it the first picture took 14 s and frames took twice as long, which failed timed checks for no fault of the game's.

No fault in the game was found, so the game is unchanged. Layout, tour, first-time, smoke, entry, fonts, the state sections
and two Uncharted finds ran in WebKit; the differences seen were line wrapping, no Vibration switch (WebKit has no
`navigator.vibrate`, as on iPhone), and no backdrop blur in this build. One layout finding remains in WebKit at 1280x800
only: the Keeper's Log title and page count are reported as overlapping, because WebKit's text boxes are a little taller;
in the picture they do not touch. Seen to fail: a rule only WebKit applies (`@supports (hanging-punctuation: first)`)
pushing the stats off screen was caught in WebKit and passed in Chromium.

## Fourth pass for strangers (2026-12-30): old prices, cut tips and what a card leaves out

No balance, mechanics, reward, price or save-format changes.

- **The tower panel is rebuilt whenever any number on it changes.** A free upgrade reads "Free".
- **No tip is cut.** The bubble takes the widest clear space between the fog chips and the stats, and keeps off the fog's way in. Big words move off the chips.
- **A card says when taking it ends a star** that can still be won, and only then. Storm Tide's card names the night and the half pearls, and its rewind says it gives up the third star.
- **The final-upgrade choice gives both sides the same kinds of number.** Cards that had no amount now give one.
- **Village perks say that switching is free**, which is true at any time, a held night included.

## Clarity fixes, LC-cg0.2 (2026-12-30)
Presentation only, except the Old Fog's three seconds.
- A build light carries a ring and plus, so it does not read as scenery, sized and lit by how much road the spot reaches: full by the road, small and faint where a tower would do little, so the set does not read as a grid. Every legal spot still passes the brightness floor in `shown-check`. The board at rest still has none. Nights 1-4 in prep and Nights 1-3 during a wave light every legal spot whenever lights are up.
- The coming route is drawn in the prep before, and all through, the wave that ends with a tide change (a thin line on the road's own rounded path, moonlit blue for high, sand gold for low), and towers on the sand that the coming high tide will slow carry a water drop. Night 1's first flood stays a surprise. Nights 1-3 are never told of a free move, having none.
- The Old Fog at half health shows the route and a message, and turns the tide 3 game seconds later; not at all if it is gone by then. `balance-baseline.json` was updated for this (Night 12 and Coasts 3 and 4 moved; with a 0 s wait all 32 play as recorded).
- A fog never met is named, with what beats it, in the prep before its wave (at the call if the wave is started first). `seen['tip-<fog>']` is set once it has been on screen 1.5 s; the Keeper's Log still fills only on meeting it. Bosses announce themselves.
- The Storm Bell is explained before its first use and never after it; in Uncharted from the first prep.
- "Wave N cleared!" is a plaque below the board rather than words over it.
- Old saves that met a fog are not told about it.
- Checks: `tools/critic/clarity-check.mjs` (`--prove` breaks each thing in turn and expects a FAIL).
- Poki play log only: idle time (no touch for 30 s) is apart from active time, and the 60 s and 180 s marks are active time; tide turns, towers built and moved, and a 15 s checkpoint are logged.

## Phone speakers and long sessions (2026-12-31)

No balance, mechanics, reward, price or save-format changes; no new sound, and the music is as it was.

- **Heavy sounds carry a short, quiet upper layer.** A phone plays little below 450 Hz. The life-lost warning, the Old Fog, the boss, a tower going dark, the mortar and the burst keep their low body and add a soft voice or puff above it. The two quiet map sounds gained a soft whoosh, and are the only ones noticeably louder on full speakers.
- **The life-lost warning plays at most once in 450 ms.** The buzz still comes for each.
- **Three names in `audio.js` are played by nothing** (`flash`, `overheat`, `stormbell`). They are left in place and listed in `sound-check.mjs`.
- **The Keeper's Log has one resize listener for good, and a map that leaves the screen gives up its cached pictures.**

## The second tap (2026-12-31)

No balance, mechanics, reward, price or save-format changes.

- **A tap that closed, built or opened something is used up.** For 300 ms another tap within 16 px of it does nothing, on the board or on a button. A tap anywhere else works at once and ends the wait. It is timed by when the finger landed, because a phone busy painting the next screen delivers the tap late. (Tried at 40 px and 350 ms first: that swallowed the next build spot, which can be 26 px from the button just tapped.) It replaces the Uncharted cards' 350 ms of a wholly deaf board. The gear is left quick.
- **A tip or reply that counts shells follows the counter**, or goes when there is nothing true left to say.
- **All washed-ashore card texts end with a full stop.**
- **The Keeper's Log page number changes as the new page comes into view**, and the old leaf starts lifting at once.


## CrazyGames, LC-cg0.3 (2026-12-31)

No balance, mechanics, reward, price or save-format changes.

- **The CrazyGames file describes itself in the store text's own sentences** (description, og:, twitter: and claude:search), has no og:url and no share-picture tags, and never says "Free to start" or "no ads": `tools/cg-pack.mjs` refuses the file if it does. Other editions are unchanged.
- **That edition takes no `?gl=`, `?fx=` or `?coast=`.** `?fps=1` and the Settings switches stay.
- **Settings shows the build id**, small, in every edition, so a bug report can name its build.
- **Sound wakes from any state but running or closed**, as iOS says "interrupted" after a call or an alarm.
- **Night 2's "Your new Net" line is the Puffs tip.** It already names them and what helps, so "Puffs are coming" is not said after it. It counts as soon as it is up, also when Start is pressed at once. Where it was not said, the Puffs tip still comes. Only the Net line counts this way: the Lamp Post and Bell Buoy lines name Snuffers, and their tips are as before.
- **The coming tide's line, arrows and water drop are a clear blue** (`#55b4ff`), with a pale blue light running down the line. The old colour read as white, and the tip says "Blue arrows".
- **The reply to a tap that built nothing follows the shells**: once nothing can be paid for it gives the price, not the glowing lights.
- **The wet sand tip goes when the water does.** It could stay over dry sand and hold back the low tide line. Check: `clarity-check --only wet`.
- `free-play.mjs` now times taps by its own virtual clock; before, the double-tap guard could swallow its taps for good and it reported a dead Start button.

## CrazyGames, LC-cg0.4 (2026-12-31)

Presentation and input only. No balance, mechanics, price or save-format changes; `sim.js` is untouched.

- **An unarmed tap is a Burst only within a tile of living fog.** Within about 2.2 tiles it says "Tap right on the fog to fire your Burst." and spends nothing; farther off it is answered as a build tap that failed. The mouse pointer uses the same reach. An armed Burst still fires where tapped, and a doused tower still takes a tap.
- **At 2x the reach is 1.4 tiles**, and the near-miss band 0.4 wider with it, because the fog runs on between seeing and tapping. A tap more than a tile from the nearest fog is cast on that fog, so the charge isn't wasted. Real taps 200-300 ms behind the fog at 2x (844x390): 22 of 40 fired before, 38 of 40 now.
- **A 'hint' bubble outlasts a quick Start**: one read for less than 4 s stays until it has had 4 s in all. One still waiting its turn goes the same way.
- **A new tower's tip goes once that tower stands** (`G.towers`, not `LC.hasTower`, which only says it is unlocked). A waiting one is also dropped if the tower can't be paid for; it then tells nothing about Puffs.
- **The frame rate pill is hidden while it has no reading**, and while a full-screen menu keeps the board from being painted.
- **Night 5's move-back reminder.** The free move made at high water is noted in `G.floodMove` (kept over a reload; older kept nights load without it). When the water drops, if that tower still stands where it was put, a move is free, its old cell is legal and reaches more of the road, a tip and a ring point it out, once a tide turn (again after a reload or Second Tide). It waits for the washed-ashore cards and never holds back Start.
- **A Lamp Post or Tide Mill is never pointed out**: it doesn't hit the road, so how much road it reaches says nothing about where it helps.
- **A Move given up brings the reminder back** in the same prep, unless the player had tapped the reminder away. While the pointed-out tower is being moved, the cell it came from has the same gold ring, with a dark edge to keep it apart from the other lit spots, as long as the tower may go back there.
- **The chips of the cards kept tonight step aside under a tip**, as they do under a message: the reminder's bubble lay on them.
- Checks: `clarity-check --only burst,nethint,fps,moveback`.

## CrazyGames LC-cg0.5 and free itch LC-it0.3 (2027-01-01)

Text only. No art, layout, timing, balance or save-format changes; `sim.js` is untouched.

- **Night 1's tip says "Tap the ring under the arrow"**, not "the bright light": the lamp posts are the brightest lights on the board, and players tapped those.
- **While that tip is up, a tap on a lamp post says "That's a lamp post. Tap the ring under the arrow."** Once the tip is gone, the old reply about the glowing lights is back. Opening the build menu takes the message away, because the arrow goes too.
- The big words leave the page's text when they fade, so "Only one fog left!" is not found there in the next wave.
- LC-it0.3 is LC-it0.2's source (63820be) with these changes alone, on `claude/lc-it0.3`. It has none of the changes of LC-cg0.3 and LC-cg0.4.

## CrazyGames LC-cg0.6: burst, pops and tide for filming (2027-01-02)

Drawing only. `sim.js` is untouched, and a same-seed replay against LC-cg0.5 plays identically.

- **The Lantern Burst has layers**: a star flash, a ring that reaches the true radius, ember streaks, and a swirl drawn under the fog so fog that survives stays visible. 0.65 s.
- **Every fog type pops for 0.48 to 0.60 s.** The rules remove it at the same moment as before; only the picture stays.
- **The tide's sweep keeps its 2.4 s in play.** It had a one-frame jump at the start and the end, now eased away. A tap still hurries it to about 0.5 s, and the filming tool uses that tap.
- **Smooth drawing could freeze the game** before high tide with a tower on sand, because `gl.js` had no `bezierCurveTo`. Fixed here; LC-cg0.5 still has it.
- **Two board-size pictures stay in memory** for the sweep: freeing them caused a hitch.
- Filming camera: `tools/capture/README.md`.

## CrazyGames LC-cg0.7: the high-tide road at low tide (2027-01-02)

Text only. Grok asked for it. No art, layout, timing, balance or save-format changes; `sim.js` is untouched.

- **At low tide, a tap on a cell that is only on the high-tide road says "At high tide, the fog comes this way."**, not "That's the fog's high-tide road.": the player sees open sea there, and on Night 1 no tide has come yet. The other two replies keep their words.
