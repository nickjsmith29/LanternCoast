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

## Round 3 wording: "The fog swims" (Nick, 2026-12-26)
The new tide tips and Uncharted card used "swim"/"walk" for how fog moves. The first-nights rework and today's tips shipped without the read-aloud pass that the 2026-12-22 wording rule requires. Fix: every line added in a change is listed (`git diff BASE HEAD -- src | grep '^+'`) and read aloud against game-wording.md before review; `tools/critic/text-check.mjs` stays as the mechanical backstop. Reworded: tide banners, the first-flood tip, the Deep water card, the Rare find note.

## Round 3: "I built 3 towers in round 1, then didn't have enough to upgrade when prompted" (Nick, 2026-12-26)

| What happened | Why our reviews missed it | What changes now |
|---|---|---|
| After wave 1 on Night 1 the tip said "Tap your tower to upgrade it" although Nick had spent his shells on three towers and could not afford the 60-shell upgrade. | The tutorial was only ever played on the path the tips assume: one tower, then upgrade. The first-time pass and the reviewers followed the tip, and bots never read tips. Raising the starting shells to 150 (this morning's easing) made three towers possible, and nobody replayed the tip chain after changing the economy. | The tip now checks the cost: if the player can't pay yet it says what a level-up costs and switches to the real tip once they can (`checkUpgradeTip`). `tools/critic/first-time.mjs` now plays off-script builds (0, 1 and 3 towers before wave 1) and fails if a tip asks for something the player can't afford. Rule: any change to shells, costs or wave sizes means replaying every tutorial tip with the player doing something different from what the tip suggests. |
