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

## Standing review steps (all reviews, including the daily critic)
1. Play as a first-time player on a clean save, with real taps, at 640x360 first, then 960x540 and 852x393 (`node tools/critic/first-time.mjs URL OUT`).
2. Sit idle at least 12 s at every prep screen. Nothing may happen that the player was not shown.
3. Tap wrong things on every screen that has taps.
4. Read every line the player sees before each wave of a new night, and ask what they know when they lose.
5. Run `node tools/critic/text-check.mjs`.
6. Judge visual changes on Nights 1-4, not only Night 1.
7. Perf checks with a 6x CPU throttle as well as full speed.
