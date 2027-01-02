# Review playbook

Read this with docs/review-lessons.md. The tools compare what the game says with what it does; people judge the rest.

## Commands

| When | Command | Time |
|---|---|---|
| Before shipping a change | `node tools/critic/review.mjs --preship <base branch>` | depends on the diff |
| Daily | `node tools/critic/review.mjs --daily` | about 30 min |
| After a sound changes, or anything a screen makes and keeps | `node tools/critic/sound-check.mjs` (no build needed); `node tools/critic/soak-check.mjs URL` | 15 s; 2 min |
| Any check in WebKit, the engine Safari is built on | `node tools/critic/webkit.mjs tools/critic/layout-check.mjs URL` (any tool in place of layout-check) | 2 to 6 times the Chromium run |
| After changing the review itself, or weekly | `node tools/critic/fault-drill.mjs` | about 11 min |

## Free play's seed

`free-play` is a random player, and one seed meets one set of paths. `--daily` takes a new seed from the date (the same all day,
printed at the top of the log) and also plays a few players with the page translated (`free-play-translated`). `--preship` keeps
seed 1, so that a run on the change and a run on BASE compare. To play a day again: `--seed N`. A finding on a new seed is
usually an old fault, not today's: fix it like any other. After a change to messages, tips or prices, run a few seeds
(`for s in 1 2 3 4 5 6 7 8`, about 2.5 minutes each).

## WebKit

The owner plays on an iPhone, so the daily run repeats a part of the checks in WebKit (`webkit-layout` at 640x360 and 852x393
with the notch, `webkit-entry`, `webkit-state`: pause and keyboard; about 4 minutes). Install it once:
`apt-get install webkit2gtk-driver xvfb`. Without it these three report DID NOT RUN (exit 2), never a pass.

**The honest limit: this is WebKitGTK on Linux with a mouse, not an iPhone.** A pass does not cover touch, `pointer: coarse`
styles, real safe areas, Safari's toolbar, iOS audio and home-screen rules, frame rate on a phone, or `backdrop-filter`
(this build accepts it and draws no blur). Those still need the phone. `deviceScaleFactor` is whole numbers only.

## Pre-ship checklist, for every new or changed feature

1. **What does it say?** Read every new line aloud (the preship run prints them). Quote numbers from the game, not from memory.
2. **What does it do?** Do it in the game and watch the number change. A line you did not see come true is not checked.
3. **Who can't use it?** 640x360, the notch, muted, reduced motion, keyboard only, someone who skipped the tip.
4. **What if** it is done twice, late, never, or in the other order? After a reload? Tab away and back? Phone turned upright?
   Start upright too, as most phone visitors do, and turn after ten seconds: `node tools/critic/entry-check.mjs URL OUT` (in the daily run). Anything new that
   shows or times out takes its time from `src/hold.js`.
5. **At the smallest size**, with the longest name and the biggest number.
6. **On the last night**, and on Night 1.
7. **With every perk**, and with none.
8. **Next to what it competes with:** is one choice plainly worth less?

## Pictures, judged cold

For any change to what is drawn on the board:

1. **The bar, not the last version.** Show the new picture to someone who has not seen the old one and is not told what it improves on. Ask: what would you change before this could sit beside Kingdom Rush? "Better than before" is not an answer.
2. **Marks on the board.** Run `node tools/critic/pattern-check.mjs URL OUT`: rows or columns of repeated marks on the tile pitch fail on the board at rest, whatever each mark looks like. Marks that appear briefly because the player asked for help are not judged (the owner's choice, 2026-12-27). Run it on the build before the change too.
3. **No known violation ships.** If the notes would say "rows still faintly show", or anything else the quality bar forbids, the change is not finished: fix it or try a different design.
4. **More than one idea.** When the owner dislikes how something looks, make at least two different designs, not one idea tuned further, and take in the whole complaint: how it looks as well as whether it is accurate.

## The free edition

The free itch.io build is what strangers play, so it is reviewed like the game itself. `review.mjs` builds it and the paid download and runs
`demo-check.mjs` on them (daily, and before shipping any change to the screens, the edition, the style or the packing). Look at its
pictures, and ask of every line about what comes next: is it true for someone who has not paid?

## Six reviewers

Each gets one prompt. All of them look at pictures and play **before reading any code**. Give each a build URL and the tour
pictures (`node tools/critic/tour.mjs --w 640 --h 360 --out DIR`).

**First-timer**
> You have never seen this game. Do not open any source file. Play from a clean save at 640x360 with real clicks. At every
> screen, before tapping, write what you think it wants you to do. Report every place you guessed wrong, waited, or did not
> know what had just happened, with a screenshot. Then read the code only to confirm.

**Impatient tapper**
> You tap before things finish and never read. Do not open any source file first. Double tap every button, tap during every
> animation, tap the road, water and scenery, pause mid-wave, switch tabs, turn the phone, hit Back twice. Report anything
> bought or started twice, skipped by accident, stuck, silent, or running while you could not see it. Press every button each
> panel and card has, its close button included, and write what happened after each. Switch Music and Sound off and check with
> the page's audio state (`LCA.musicState()`, `LCA.muted`, a count of sources started) that they stopped.

**Bargain hunter**
> You compare what everything is worth. Play, and write down every offer (cards, gifts, perks, upgrades, rewards, prices) as
> shown on screen. Then use each one and measure what you got. Report any offer that gives less than it says, and any choice
> where one side is never worth picking. Only then read the code.

**Completionist**
> You want every star, page and building. Play late saves with everything unlocked: last night, every mode, every page of the
> log, the village finished, the Uncharted Coast. Report dead ends, counts that don't add up, progress that did not stick, and
> anything that stops making sense once you own everything. Look and play before reading code. Press every button each panel
> and card has, its close button included, and write what happened after each. Switch Music and Sound off and check with the
> page's audio state (`LCA.musicState()`, `LCA.muted`, a count of sources started) that they stopped.

**Proofreader**
> Do not open the code yet. Collect every sentence the game shows, with a screenshot of the moment it shows. For each one ask:
> is it true right now, on this night, with this player's towers, shells, tide and perks? Would a child take it to mean
> something else? Report each false or misleading sentence with what really happens, measured by playing.

**At a computer**
> You have a mouse and a keyboard and no touch screen. Do not open any source file first. Play in a window at 1280x800. Hover
> everything, click everything that looks like a button, including labels and tags, and try Esc, Space, Enter and Tab on every
> screen. Report anything that looks clickable and is not, and anything that only a finger could do.

## The question before every daily run

> What could be wrong that no check here would see?

Write at least three answers. Each day, turn one of them into **one new check** (state-check, layout-check or another tool) or
**one new planted fault** in fault-drill.mjs. An answer that becomes neither is carried to the next day.

## The drill rule

A missed fault means the review is broken: **fix the review before anything else**, then run the drill again. A fault that
cannot be caught yet carries a written `gap` reason in fault-drill.mjs and is printed every run. A check counts only after it
has been seen to fail.

## What no tool here sees

Whether it looks good or feels fun; anything painted on the canvas except the build light, rows of marks at rest and range circles; how pleasant a
sound is (`sound-check.mjs` measures how loud, through a stand-in for a phone's speaker); real phones (frame rate, iOS Safari beyond what WebKit above shares with it, touch feel); how hard a night feels; itch.io's own pages, checkout and frame, and how a downloaded file
opens on a real computer in Safari, Edge or Firefox.
