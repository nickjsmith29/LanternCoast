# Review lessons: why our own reviews missed what playtesters found

Nick's rule (2026-12-26): each time we iterate on feedback we judge valid, write down why our reviews missed it and fix that going forward. The daily critic reads this file before every run. Add a section for every new round of feedback.

## Round 1 and 2: the itch.io playtester reports (2026-12-26)

| What the tester found | Why our reviews missed it | What changes now |
|---|---|---|
| Build spots almost invisible at the 640x360 embed | Every pass judged at iPhone landscape (852x393, 750x342) or full screen. The itch embed sizes (640x360, 960x540) were never opened. The hint dots were 1-2 px, which still "looks fine" when you know where to look. | `tools/critic/first-time.mjs` runs at 640x360, 960x540 and 852x393. The tour is run at all three sizes. Judge "can a stranger find the spots in 3 seconds" on the smallest size first. |
| Waves started on their own with no visible countdown (Night 2 lost unattended) | The countdown text on the wave button was hidden by CSS (`small{display:none}`) and nobody noticed, because bots and the critic tap Start at once and never sit idle. | The first-time pass waits 12 s idle on Nights 1-3 and fails if a wave starts. It also fails on Night 4+ if the wave button has no running ring. Rule: every timer that can hurt the player must be visible. |
| Tapping places that can't be built did nothing | Every functional test taps valid places. Nobody taps the road, the water or a lamp post, which is the first thing a new player does. | The first-time pass taps road, water and lamp post on Night 1 and fails if no pill and no red ring appear. Reviews must include "tap wrong things" on each interactive screen. |
| Counters (Puffs resist Harpoons) taught only by the defeat card | Bots never lose on Nights 1-3, so the defeat card was the only place the counter was seen. Text was reviewed screen by screen, never as "what does the player know before this wave". | Each new-enemy night needs a counter line before the night (done for Nights 2-4, `counter` in sim.js). The first-time pass records every line the player sees before wave 1 of Nights 2-4 and fails if none names the counter. |
| Tide slowdown was silent (towers waterlogged) | Text was written per feature ("the tide comes in") and never checked for "what changes for things the player already owns". | Review question added: for every state change, does the player see what it did to their existing stuff? The tide banner now counts waterlogged towers. |
| Lights fainter on Nights 2-3 than Night 1 | Night 1 has a tutorial arrow and bubble that make it look brighter, and reviews of visual changes covered Night 1 only. | Visual changes are screenshotted on Nights 1, 2, 3 and 4 at all three sizes (the first-time pass does this). Lights were also brightened. |
| "Wispscost" typo on the defeat card | Could not reproduce: the card renders "Wisps cost you the most, 2 lives." The tester's text is most likely a screenshot or copy artifact. Still, nothing checked spacing in generated text. | `tools/critic/text-check.mjs` lints source strings for glued words, double spaces and repeated words. Run it before every ship. |
| Frame rate about 30 in waves | Our perf checks run on fast machines at 1x. Measured with a 6x CPU slowdown, before and after this round's changes the numbers are the same (22-27 fps), so this round did not cause it. | `tools/perf` runs should always include a 6x CPU throttle. Not fixed this round. |
| Portrait overlay blocks everything | By design (the board is landscape only). | Left as is. |

## Misses in our own work this round (caught by the separate reviewer, fixed before shipping)
- I first lit every build spot, and it looked like a dot grid, the exact look Nick dislikes. Lesson: before sending a visual change to review, check it against each item of the quality bar myself, "no grid" first.
- The can't-build message was queued behind the tutorial tip and never showed on Nights 1-3, where new players are. Lesson: test every new message on the nights where tips are up, not only on a bare night.
- Tips went stale after the second build ("enough for 2 more" at 0 shells). Lesson: any text that quotes a number must be rechecked after the state changes.
- Lights landed on boulders and planks. Lesson: look at every lit spot in the screenshot, not just the overall impression.

## Round 3 wording: "The fog swims" (Nick, 2026-12-26)
The new tide tips and Uncharted card used "swim"/"walk" for how fog moves. The first-nights rework and today's tips shipped without the read-aloud pass that the 2026-12-22 wording rule requires. Fix: every line added in a change is listed (`git diff BASE HEAD -- src | grep '^+'`) and read aloud against game-wording.md before review; `tools/critic/text-check.mjs` stays as the mechanical backstop. Reworded: tide banners, the first-flood tip, the Deep water card, the Rare find note.

## Round 3: the daily critic's own misses (2026-12-26)

The daily run looked at the live game on December 22-25 and passed over most of what the itch.io tester reported. Why, and what the run does differently:

| What was missed | Why the daily run missed it | What changes now |
|---|---|---|
| Faint build lights, no first-tower guidance | I drove the game with scripts that know the build spots, and judged pictures already knowing the board. | The run starts with `first-time.mjs`, and the reviewer is told to find the first build spot from the picture alone before reading any code. |
| Waves that start by themselves, dead taps | The filmed flows only follow the happy path at full speed. | Every flow gets an idle pass and a wrong-tap pass, as in the standing steps. |
| Cards that were tall and narrow in computer windows | 1280x800 and 1920x1080 were opened to check that nothing broke, not judged for looks. | Every size that is opened is judged for looks. The set is 640x360, 667x375, 852x393 with the notch, 960x540, 1280x800 and 1920x1080. |
| New screens from other threads (Uncharted Coast shipped with stacked cards, which Nick had already said he dislikes) | A thread's own reviewer checked its rules and text, but not each screen against Nick's earlier words. | The daily run reviews everything merged since its last run first, and holds it against the list of Nick's dislikes in the project instructions. |
| A finds card cut off with six or more finds | The builder photographed it with few finds. | A card that holds a list is photographed empty, typical and full, with the longest text. |

- "Tap bunched-up fog" stayed on Night 1 after the first wave was thinned out, so no fog was bunched up. Lesson: when a wave changes, reread every tip shown during it.

## Round 4: the end-of-night stutter that every review passed (2026-12-26)

Nick, from his iPhone: the game "still lags at the end when there's 1 sprite left with that animation", even in Classic drawing.

| What was missed | Why our reviews missed it | What changes now |
|---|---|---|
| The slow-motion beat on the last fog of the final wave moved the fog only every third frame (65 of 91 frames showed no movement at all), so it looked like a stutter on any phone, even at a perfect 60 fps. The beat also started and ended with a hard jump from full speed to 30%. | Reviews judged still screenshots and short clips at normal speed. Frame rate was only ever measured as an average. Nobody looked at how far a sprite moves on each single frame, and the beat was read as "deliberate slow motion" on paper. Headless Chromium also cannot show phone-style lag (its software compositing is slow in different places), so "I could not reproduce it" was taken as "it is fine". | `tools/perf/slowmo-trace.mjs` prints the step a sprite moves on every frame of the slow beat on a fake 60 fps clock. Smooth motion is an even step, a stutter is a repeating 0 0 d. Any effect that changes game speed or time must pass it (no frame without movement, no jump larger than a third of the step). `tools/perf/last-enemy.mjs` records frame times through the end of a wave with a CPU slowdown. The review question added: for every effect that changes timing, look at per-frame motion, not at pictures. |
| A one-time 0.4 s stall about 3 s into a night (the high-tide terrain is painted on demand when the browser is busy). | Frame-time checks averaged over long runs, so a single long frame vanished. | Perf checks report the worst frame and the longest frames with their cause, not just the median. Fixed 2026-12-26: the high-tide terrain is now painted one stage per frame early in the night (worst frame about 105 ms, was 415 ms); tool: tools/perf/night-start.mjs. |

## Standing review steps (all reviews, including the daily critic)
1. Play as a first-time player on a clean save, with real taps, at 640x360 first, then 960x540 and 852x393 (`node tools/critic/first-time.mjs URL OUT`).
2. Sit idle at least 12 s at every prep screen. Nothing may happen that the player was not shown.
3. Tap wrong things on every screen that has taps.
4. Read every line the player sees before each wave of a new night, and ask what they know when they lose.
5. Run `node tools/critic/text-check.mjs`.
6. Judge visual changes on Nights 1-4, not only Night 1.
7. Perf checks with a 6x CPU throttle as well as full speed.
8. Judge looks at every size: 640x360, 667x375, 852x393 with `--notch 59`, 960x540, 1280x800, 1920x1080.
9. Start with whatever merged since the last run (`git log`), including other threads' work.
10. Any button that drops a run or a save asks twice, whichever screen it is on.
11. Before a change ships: `node tools/critic/review.mjs --preship <base>` and `docs/review-playbook.md`. Every day: `--daily`.
12. Before each run, answer "what could be wrong that no check here would see?" and turn one answer into a new check or a new planted fault.

## Round 3 wording: "The fog swims" (Nick, 2026-12-26)
The new tide tips and Uncharted card used "swim"/"walk" for how fog moves. The first-nights rework and today's tips shipped without the read-aloud pass that the 2026-12-22 wording rule requires. Fix: every line added in a change is listed (`git diff BASE HEAD -- src | grep '^+'`) and read aloud against game-wording.md before review; `tools/critic/text-check.mjs` stays as the mechanical backstop. Reworded: tide banners, the first-flood tip, the Deep water card, the Rare find note.

## Round 3: "I built 3 towers in round 1, then didn't have enough to upgrade when prompted" (Nick, 2026-12-26)

| What happened | Why our reviews missed it | What changes now |
|---|---|---|
| After wave 1 on Night 1 the tip said "Tap your tower to upgrade it" although Nick had spent his shells on three towers and could not afford the 60-shell upgrade. | The tutorial was only ever played on the path the tips assume: one tower, then upgrade. The first-time pass and the reviewers followed the tip, and bots never read tips. Raising the starting shells to 150 (this morning's easing) made three towers possible, and nobody replayed the tip chain after changing the economy. | The tip now checks the cost: if the player can't pay yet it says what a level-up costs and switches to the real tip once they can (`checkUpgradeTip`). `tools/critic/first-time.mjs` now plays off-script builds (0, 1 and 3 towers before wave 1) and fails if a tip asks for something the player can't afford. Rule: any change to shells, costs or wave sizes means replaying every tutorial tip with the player doing something different from what the tip suggests. |

## Round 3 (continued): more of Nick's own play, 2026-12-26

| What Nick found | Why our reviews missed it | What changes now |
|---|---|---|
| "Free Harpoon or 90 shells" is not a choice: a Harpoon costs 50. | When Driftwood was changed to name one tower, only the card's wording was checked. Nobody compared the two offers' value in shells. Salvage's 90 and the tower costs were never put side by side. | Driftwood is now "a free tower, whichever one you build" and is only offered when the dearest tower (or, for the free upgrade, the dearest upgrade) is worth at least Salvage's 90 shells. `node tools/critic/gift-check.mjs` compares every shell-valued offer on every night from 3 to 28 and fails if one side is plainly worth less. Run it whenever costs, gifts or towers change. |
| The gift line said the tide "left something on the sand" while the tide was coming in. | Wording was checked for tone, never against what the water is doing at that moment. | Rule for tide lines: rising tide = "carried in" / "washed in"; going tide = "left on the sand". The Flotsam card, the first-flood tip and the tide banners were rewritten to match, and the banners now say "after the next wave" (the turn comes after the next wave, not this one). |
| Bought "move two towers", but could move only one. | The perk was never verified in battle after buying. Root cause: it was bought from the pause menu in the middle of a night, and a night reads the village perks only when it starts (the village says so, but players don't read that). The tip also hard-coded "one tower". | Buying or switching Move two towers now counts at once. The Move button shows how many moves are left ("Move (2)") and the first-time tip says how many you have. `node tools/critic/perk-check.mjs URL` buys every perk and every Keeper node and checks the effect in a new game, plus the mid-night case. |
| No one taught moving a tower. | The Move button was added with the tide system and never got a first-time tip beyond one line on Night 4's first high tide, shown only on a rising tide. | The tip now shows once, on the first tide turn in either direction: "Tap a tower, then Move, to shift it for free. You get 2 moves each time the tide turns." |
| The incoming-fog chips and star dots sat lower than the pause button. | Layout reviews looked at each element for overlap, not at the top bar as one row of aligned things. | Review rule: judge the top bar and the bottom bar as one set. The chips now line up with the pause button (`alignPv`). |
| Long tips cut off at 640 wide (reviewer): "...so build by the little" | Tip text length was checked at 852 only. | `first-time.mjs` runs at 640x360 first. Rule: a tip must fit two lines at 640 wide (about 85 characters). |

## Round 5 (2026-12-26): lights did not match the build spots
| Nick's point | Why our reviews missed it | Change made |
|---|---|---|
| "Two build spots here but one light." | To get rid of the dot-grid look we thinned the lights and nudged them off-centre, so some buildable spots had none and lights drifted away from their spot. Reviews judged "does it look like a grid" and never "does every buildable spot have a light, in place". | Every buildable spot now gets its own centred light (nearer the road brighter, farther softer). Review step: compare the lights with `LC.cellAllows` on every night and map, at 640x360 and 852x393, and check each light sits on its spot centre. A look-only fix must never remove information the player needs. |

## Round 6 (2026-12-26): "Why is our reviewer missing simple things like this?"
Nick: "I don't want to rely on myself to catch these" and "Figure out ways to be more proactive with the review too - rather than only reacting to misses".

**The cause behind most of today's misses.** Build lights against build spots, the upgrade tip against the shells in hand, "move two towers" that moved one, a free Harpoon against 90 shells, tide words against the water: each time the screen said one thing and the rules did another. The review judged how screens look and followed the path the tips assume. Nothing compared what is shown with what is true.

| Cause | What changed |
|---|---|
| Nothing compared words with rules. | `claims-check.mjs` and `claims-uncharted.mjs`: every player-facing line is registered with a test that measures it in the sim. A new or reworded line fails until it has one. |
| Nothing compared drawings with rules. | `shown-check.mjs`: lights, prices, circles, panel numbers, forecasts and night cards against what a real tap does, on every night. |
| We only played the way the tips assume. | `free-play.mjs`: six temperaments who ignore the tips, with a watcher that checks every line at the moment it shows. |
| Saves, reloads, tab switches, tap sizes and overlaps were looked at by hand or not at all. | `state-check.mjs`, `layout-check.mjs`, `balance-check.mjs`. |
| We never tested the review itself. | `fault-drill.mjs` plants known faults and reports which ones slip through. A missed fault means fixing the review first. |
| One reviewer, one way of looking. | Five roles in `docs/review-playbook.md`. Each daily run and each large change uses at least two that the last one didn't. |

**What it found that earlier reviews passed**, for example: the last wave's forecast left out half as many fog again; Bell metal could make the Storm Bell slower; Storm Tide explained its stars by the wrong rule; Uncharted lost a find when a wave was called early; water towers showed no legal spots when moved; a Night 11 reward gave nothing to someone who had bought it; a reload lost a whole night.

**Rules from it**
- Drawings and texts read the same function the rules use (`LC.burstRadius`, `LC.lampReach`, `LC.waveList`, `LC.rewindShells`, `LC.canMove`), never a copy of the number.
- Generalise each miss before fixing it: one wrong light means checking everything that is drawn.
- Reviewers get a build with a few faults hidden in it now and then. If they miss one, change their brief.
- When a check fails, look at its screenshot before believing it or dismissing it: 60 "covered button" findings were the opening scene still on screen.

## Round 7 (2026-12-27): "I'm not sure I'm a fan of the lights now"
The owner asked whether there was a better visual way to show where you can build. A light on every buildable spot made rows of dots over the whole board.

| What was missed | Why our reviews missed it | What changes now |
|---|---|---|
| Rows of dots on the tile grid, which the quality bar ("no tiled look, no clutter") already forbids. | Our own before and after pictures showed them, and our notes even listed "rows still faintly show" as an open item. We compared with the previous version instead of with the bar. We treated the complaint about accuracy ("two spots, one light") as the whole brief. We refined one idea instead of trying others. Then we shipped with a known bar violation written down as open. | A known violation of the quality bar blocks shipping, or gets a different design. The reviewer judges the picture cold, without being told what it improved on. `tools/critic/pattern-check.mjs` fails on rows and columns of marks on the board at rest (bee3852: 26 marks in line on Nights 1-4; now none). Playbook: "Pictures, judged cold". |

Outcome: of the new looks he picked the clean board, with the old lights appearing to help ("Can we do A but have the old lights as what appears to helps?", 2026-12-27). What he disliked was having the lights there all the time, more than the lights themselves. Ask what exactly is disliked (the look, or when it shows) before drawing replacements, and offer "show it only when it helps" as one of the designs.

Also learned: a check that compares "with the marks" against "without them" must force the "without" picture. `shown-check` built it from the game's own triggers, so lights stuck on at rest cancelled out and passed. Its sabotage run found that.

## Looking ahead (2026-12-28): the visitor who starts upright

| What was missed | Why our reviews missed it | What changes now |
|---|---|---|
| A phone visitor opens the game upright, reads "The fog will wait while you turn", and turns after a few seconds. The fog had waited, but the opening scene and "The fleet is lost in the fog. Keep the light on." had already played behind that screen. Messages, the build lights' breath and the map scene after a win ran out unseen the same way, and messages also did in a hidden tab. | Every review began with the phone already sideways. `state-check` turned the phone mid-wave and asked only whether the battle stood still. | One hold for everything that shows (`src/hold.js`). `tools/critic/entry-check.mjs` starts upright, turns after 10 s, and also turns mid-wave, mid-message, during the map scene and at a win, and hides the tab. It fails on the build before (afd4f1c). |

## Round 8 (2026-12-28): a run lost by accident

| What was missed | Why our tools missed it | What changes now |
|---|---|---|
| A double tap on another night's Play confirmed "Tap again to leave tonight's run". Uncharted, its codes and "Back to your coast" ended a story night with no question at all. | Nothing crossed the ways of starting a run with the kinds of run that could be waiting; each confirm was tested from one place. Double taps were tried only on buttons that buy, and on Restart, which had its own guard that the other confirms did not share. | `state-check --only held` tries every start route against every waiting run with one tap, double taps at 80, 150 and 250 ms, and a calm second tap. One confirm (`UI.confirmTap`) for the whole game. A new way to start a run is added to that list. |
| Endless bests, a held coast's pearls and Storm medals were wrong after leaving or winning elsewhere. | Records were only read after the run that sets them ended the expected way. | `state-check --only records`. |
| A finger held on the fog while the phone turned upright spent a Burst unseen, and a night with towers but no wave was dropped without a question. | The turning checks never had a finger down, and every waiting run we made was at wave 3. | `entry-check` holds a touch across a turn; `state-check --only held` includes a night only built and one reloaded during wave 1. |

## Looking ahead (2026-12-29): the edition strangers play was never reviewed

The free itch.io build went public. Every daily tool builds the full edition, so the screens only the free one has were seen by one script at three sizes.

| What was missed | Why our reviews missed it | What changes now |
|---|---|---|
| "Unlock" ran over both edges of its gold button at 640x360 and 667x375. | `itch-check` photographed it and measured nothing. `layout-check` never ran on the free build, and it also let a label run 3 px past its button. | `layout-check` and `demo-check` share `measure.mjs`, which fails on a label that is not inside its button (seen to fail on the build before, daafba2). |
| The full-game card still asked buyers for a code after the paid download stopped having one. | The change was made in the packing tool; nothing tied the card's words to what is sold. | The card's lines are in the claims register, and `demo-check` opens the paid build, restores a free save into it and starts all 28 nights. |
| "On to Night 5", "Next night", "Win Night 4 to unlock Night 5" and "Tap Unlock" on cards with no such button. | Text was checked against the full game's rules only. | For each line about what comes next, ask what a player of the free edition gets when they do it. |
| The fault drill had five snippets that no longer fitted the source. | It runs daily and weekly, not before a ship, and a moved snippet stops the whole drill. | `review.mjs` checks every snippet fits, on every run. |
| A tab switched back that carried on playing would have passed. | `state-check` asked only that nothing runs while the tab is hidden. | It also asks that the game waits, paused, on return. |
| The download fetched its typefaces from Google, so offline it showed stand-ins. | "Works offline" was checked as "a night starts", never as "looks the same". | `fonts.mjs` (run by `demo-check`) blocks every outside request and checks the drawn font; `text-check` fails on a character neither font has. |
| The map card covered lanterns and the coast arrow on a small phone. | The layout check's save had every night won, which gives the shortest cards. | `layout-check` walks the cards of a part-way campaign along all three coasts. |
| The free edition sold upgrades that could do nothing in it. | Claims checked what each upgrade does, not whether the player can ever use it. | The `freeIdle` claim asks the sim for every upgrade; `demo-check` reads the notes in the Village. |

## A fresh reviewer (2026-12-29): the class behind each finding

| What was found | Why our reviews missed it | The check that now catches the whole class | Seen to fail on |
|---|---|---|---|
| The free edition was never reviewed after its rules changed. | Every daily tool built the full edition. A rule change was tested where it was made, not on the screens that describe it. | `review.mjs` builds the free edition and the paid download and runs `demo-check.mjs` whenever the sim, the screens, the style, the edition or the packing change. | daafba2 |
| No mouse or keyboard play. | Every reviewer role held a phone. Nobody was asked to use a computer, which is where itch.io players are. | `state-check --only keyboard` presses Esc, Space, Enter and Tab on the board and on every screen with a Back button. The playbook has an "At a computer" role. | 1c03500 (9 failures) |
| Fonts came from the network. | "Works offline" was checked as "a night starts", never as "looks the same". | `fonts.mjs` (run by `demo-check`) blocks every outside request and checks the drawn font. | 1c03500 |
| Village name plates and price tags looked like buttons and ignored taps. | Tap checks started from the buttons in the code, so something that only looks like one was never tapped. | `measure.mjs` ("dead button") takes everything drawn like a button (bordered, rounded, filled), taps the middle of what is seen and fails if nothing answers. Read-outs are listed by name in that file, so a new one is a decision. | 0c6978e (Village tags, map pips) |
| Descriptions ended in "..." on the tower pick. | A line clamp hides overflow by design, so the overlap and overflow checks saw nothing wrong. | `measure.mjs` fails on any clamped or shortened text on any screen, and `layout-check` opens the tower pick at the narrow and notched sizes. | 0c6978e |
| Losing or restarting Night 1 took away the tip and the light. | `first-time.mjs` played each first night once, and only forward. | The retry is a first-time flow: restart, loss then Try again, loss then reload. `first-time.mjs` also sits idle on Nights 2-4 with nothing built. | 0c6978e |

The new notched sizes also showed two older overlaps (Keeper's Log labels, the tip on the fog chips). `layout-check` now runs 640x360 and 667x375 with insets by default: a phone's usable width is what a layout gets.

## Pre-ship run (2026-12-29)

| What was found | Why our reviews missed it | The check that now catches the whole class | Seen to fail on |
|---|---|---|---|
| Buying in the lighthouse panel mid-night, the line saying when it counts was under the panel. | The line was checked for its truth and for overlaps with the panel closed. Nothing asked whether it could still be read where the player was acting. | `free-play.mjs` buys in the panel while a night is held and fails if the panel itself does not say when the change counts. A line that governs a purchase is shown where the purchase is made. | c2dd1de |
| The move hint never said how to stop. | Every test moved the tower. A mode was checked for how to finish it, not how to leave it. | `shown-check --only lights` leaves a move by tapping the tower again; the hint's promise is in the claims register. Ask of every mode: does the screen say how to get out? | c2dd1de (the words; the tap already worked) |
| The free edition's Storm Bell lines name the Uncharted Coast and only one claims tool knew them. | The two registers scan different files by different rules, and only `claims-check` was run after the words changed. | Both claims tools run after any player-facing line changes; `claims-uncharted` now measures the bell lines (`--break bell` fails it). | c2dd1de |


## Fourth pass: two fresh reviewers (2026-12-30)

| What was found | Why our reviews missed it | The check that now catches the whole class | Seen to fail on |
|---|---|---|---|
| The tower panel kept an old upgrade and sell price after Whetstone or Fair dealing. | Prices were checked on a panel opened after the offer. Nothing looked, took the offer and looked again. | `price-check.mjs`: every card and find, six towers at two levels, look, take, look, then press and compare with what is paid. | the build of 51f8f92 (42 wrong numbers); fault `price-stale` |
| A tip was cut off with "..." at 640x360. | Layout checks judged whatever tip happened to be up. A line clamp hides text without any overlap or spill. | `tip-check.mjs`: every line for the bubble, toast, big words and star button, in seven sizes on four coasts; a new message in the source that is not listed fails. | the build of 51f8f92; fault `tip-cut` |
| Wrecker's lantern did not say that it ends the third star. | Cards were checked for what they say, not for what they leave out against the night's goals. | Claims test `starCost`: the warning shows exactly when taking the offer ends a star still to be won. | new test; not run on the old code |
| "That's the fog's road." at high tide on the dry road. | The claims test knew the line only in the state it was written for. | Claims test `roads`: tap both roads at both tides. | new test; not run on the old code |
| The final upgrade's two choices could not be compared; four cards gave no amount; a free upgrade did not say "Free". | Text was checked for truth, never for whether a player could choose with it. | Claims tests `choice` and the four card tests measure the stated numbers in the sim. | new tests; not run on the old code |
| "Rebuild it and pick one" read as permanent; "Only one left!" named nothing and stayed up after the wave; Storm Tide's card did not name the night or the half pay. | Each line was true, so it passed. Nobody read it as a player who does not know the rule. | Claims tests `perkSwap`, `stormHalf` and `stormRewind`; `free-play.mjs` for the last-fog words. No check can judge whether a true line is clear, so fresh players stay part of the review. | not run on the old code |
| Lone last words on result and rule cards. | No check looks at line breaks. | None. It is one CSS rule (`text-wrap`), judged by eye. | no check |
| `state-check`'s tower pick compared nothing with nothing, its Village pearl check found no number, and `free-play` looked for renamed words. | A check that finds nothing to look at passed, or failed for another reason. | The tower pick and the Village check now fail when they find nothing. Plant a fault to prove any new check. | the old selectors matched nothing |
| Fault `tip-wrong-moment` was no longer caught. | The game had learnt to take the wrong tip down, so the check saw nothing wrong, though the player then never got the tip. | `first-time.mjs` requires the upgrade tip once an upgrade can be paid. | fault `tip-wrong-moment` |
| 58 "could not check" findings on a busy machine. | Page loads had a 5 second limit and no second try. | `layout-check` and `demo-check` give a load 30 seconds and one retry on a fresh page; twice failed is still a finding. | not reproduced |
| `tour.mjs` photographed the Village unpainted. | It waited a fixed time. | It waits for `.vg[data-painted]`. | by the reviewers' pictures |
| A tip under the wave title snapped 23 px (46 px on a small phone) upward when the title left. It was in the live game for days. | Tips are photographed once they are at rest. Nobody filmed one while something above it came or went. | Reviewers film a tip as it opens, changes and closes, and `tops`/`#bubble` move with a short slide. When something shares a row with something temporary, film the moment the temporary one leaves. | live eb3b354c17 |

## Two things nobody had measured (2026-12-31): the phone's speaker and a long session

| What was found | Why our reviews missed it | The check that now catches the whole class | Seen to fail on |
|---|---|---|---|
| On a phone's speaker the warning for a life lost fell from the loudest sound to almost nothing (-47 dB, under the calm music), and so did the mortar; the Old Fog's arrival, a tower going dark and two map sounds were lost under the music. | Sound checks asked only whether a sound started. Nobody measured how loud it was, or through what. Everything heavy was built below 450 Hz. | `sound-check.mjs` renders every sound, as it is and through a phone-speaker filter: silent, clipping alone or mixed, lost on a phone, warnings below shots, and names that the game and `audio.js` do not share. | 35b17ad (10 failures); fault `sound-quiet-phone` |
| Five lives lost in one moment stacked the warning to a peak of 0.97. | Each sound was only ever heard one at a time. | `sound-check.mjs` plays five at once. | 35b17ad |
| Every opening of the Keeper's Log left a window listener that held the whole log: 157 nodes and 25 listeners each time. The map was held by its own cached picture after it had left the screen. | Every tool loads a fresh page, does one thing and closes it. Nothing stayed in one page long enough to pile up. | `soak-check.mjs`: rounds of nights on three coasts, the Log, Settings, the Village and an Uncharted start in one page; nodes, listeners, canvases, memory and the cost of a fixed battle frame must not grow. | fault `memory-kept` |
| Ringing the Storm Bell played the fog's growl, while the bell sound written for it was never played. | The sound check asked whether an action makes a sound, not whether it is the right one. | `sound-check` lists sounds nothing plays: each one is a question (forgotten wiring?) before it goes on the list. | live 95d1a9aae9 |

## An impatient tapper (2026-12-31)

| What was found | Why our reviews missed it | The check that now catches the whole class | Seen to fail on |
|---|---|---|---|
| The second tap of a double tap fell through a card, panel or ring that had just closed: the board answered "Towers can't stand there" with a red cross over the message about what was just won, a card opened under the finger took it ("Back up your progress" from the pause menu), and a double tap on Upgrade opened the final choice. | Double taps were tried only on buttons that spend, with a mouse, and only the money was compared. | `state-check --only double` taps every button that closes, builds or opens once, then twice with a finger (90 and 200 ms), and compares the screen, the money and the messages; and builds twice in a row on two spots. | 0051875 (24 failures); fault `double-through` |
| "Your 50 shells left" stayed up after a sale, and "You need 55 more shells" stayed while shells came in. | Each tip was checked at the moment it was raised. | `state-check --only tips` reads every tip and reply that counts shells after a build, a sale, an upgrade, a move and a wave's income, against the counter. | 0051875 (9 failures); fault `tip-numbers-stale` |
| Two washed-ashore cards had no full stop (ten, on reading the set). | Claims checks what a line says, not how it ends. | None. All twelve end with one now. | no check |
| The Keeper's Log changed "Page N of 17" before the page turned. | Stills are taken at rest. | None. Film it. | by the reviewer's film |
| A dead close button on the tower panel and Music that never turned off went unnoticed by two reviewers. | Neither role said to press every button or to ask the page whether sound had stopped. `state-check` does catch both. | The playbook's Impatient tapper and Completionist roles now say so. | the roles themselves are not a check |
| The first double-tap guard (40 px, 350 ms) swallowed a quick tap on the next build spot. Stopped before it shipped. | The new test for fast play built on spots four tiles apart; `shown-check` and a fresh reviewer caught it. | `state-check --only double` taps the free spot nearest the button at 120, 200 and 300 ms. A guard that ignores taps is tested on the closest thing a player could mean. | the 5d721bd build |
| The corrected guard still let a double tap through when the next screen took long to open. Stopped before it shipped. | The check took its own late taps for a fault of the game or for noise; the game timed a tap by when it was handled, not when the finger landed. | `state-check --only double` reads the real time between its two taps and repeats a try that came too late; `fault-drill` no longer counts a page that never opened as a pass. | - |

## Two tabs and no saving (2027-01-01)

| What was found | Why our reviews missed it | The check that now catches the whole class | Seen to fail on |
|---|---|---|---|
| A second or restored tab's next save wiped out nights, pearls, buildings and log pages won in the first. | Every tool used one page per save. | `state-check --only saves`: two pages on one save, and writes behind the game's back. | 93694bb (16 failures); fault `tab-overwrites` |
| With the browser's saving blocked or full the game said nothing, and restoring a backup code reloaded the page and lost it. | Saving was only tried where it works. | The same section runs both faults, checks the note fits its card, and restores a code on a later visit. | 93694bb (8 failures); fault `no-save-silent` |
| "Your new Net is ready to build" came up after the Net had been built, in front of a player who built quickly. | The tips check raises each tip at once; this one was waiting behind the story line. | `free-play` (its impatient player) already flags it, once its taps and its clock agreed again. | 93694bb |
| Yesterday's change to how a tap is timed made `free-play` report a dead Start button. The game was fine: the tool runs on its own clock, taps did not. | `free-play` was run before the last edit to the tap guard and not after it. | The tool puts taps on its clock. After the last edit to how taps work, run every tool that taps: `state`, `shown`, `free-play`, `first-time`. | 93694bb |

## The keyboard behind a card (2027-01-01)

| What was found | Why our reviews missed it | The check that now catches the whole class | Seen to fail on |
|---|---|---|---|
| Tab reached buttons hidden behind cards, the map and sheets. Pause, then Resume, over a loss or victory card left a night stuck with no way on. | The keyboard check only asked whether Tab reached the card, never what else it reached. | `state-check --only keyboard` presses Tab round every layer and fails on any stop that is covered, then checks the board is live again. | 27a7723 (23 failures); fault `focus-behind` |
| Settings left open showed Sound and Music as they were before another tab changed them, so the first press seemed dead. | The two-tab checks opened Settings after the change. | `state-check --only saves` leaves both sheets open. | 27a7723 (2 failures) |
| The daily `state` and `webkit-state` checks had stopped finishing (too slow for their limit; a browser setting WebKit does not have), and `claims-uncharted` broke on a new call in the game. | A tool was changed without running it in every place that uses it. | `state` has 40 minutes; the stand-ins know the new calls. "DID NOT RUN" is treated as a failure of the review, never as a pass. | 93694bb |

## Other seeds (2027-01-02)

| What was found | Why our reviews missed it | The check that now catches the whole class | Seen to fail on |
|---|---|---|---|
| "Tap one of the glowing lights" stayed up after the last shells were spent. | The daily free play always used seed 1, which never spends right after that tap. | A new seed each day; `state-check --only tips` taps the road, spends the shells and reads the line again; fault `ask-outlives`. | 7b7deb6 (seeds 2 and 5) |
| A Snuffer warning asked for a bell that was recharging, and a boss's fog bank asked for a Burst with none left. | A toast was worded when its event happened, not when it was read. | The same section rings the bell while the warning shows and while it waits; fault `ask-in-queue`. A toast that asks for something is given a `live` function. | 7b7deb6 (seed 3; the bank by reading) |
| The tide tip from a lost wave was still up after rewinding to low tide. | A rewind cleared the messages but not the tip, and seed 1 never rewinds while that tip is up. | The same section rewinds with a tip up; fault `tip-outlives-rewind`. | 7b7deb6 (seeds 4 and 5) |
| "Ready? Tap Start" came up with shells for another Harpoon, then again later. | Only when a tower is built while the opening story line is up. | `free-play` (same tip shown again). | 7b7deb6 (seed 20820) |
| `free-play` said "Upgrade Free" charged the wrong price. | The tool read "Free" as a number. Seed 1 never upgrades for free. | The tool reads it as 0. | the tool |
| The Snuffer warning turned into "It's lit again now." after 0.9 s at double speed, and after a late bell those words were up for 0.2 s. Made by this day's own fix, found by both fresh reviewers. | The new checks asked whether each message was true, never whether there was time to read it. | The same section times both wordings; fault `words-flash`. New words get at least 1.6 s. | 65f390f |
| Holding that first wording for 1.8 s kept "Use a Burst" up after a Burst had relit the tower, and "ring the bell" after the tower was sold. Found by a third reviewer. | The timing check relit the tower itself, not with the player's own actions. | The same section uses a real Burst and a sale; fault `burst-unnoticed`. | 0f9ed39 |
