# Launching on itch.io: what is built and what you do

## Built
- A free build (`LC_EDITION=demo`): Nights 1 to 4 and Uncharted Coast are open; Night 5 onward shows "Full game" and a card with a buy button, a button for Uncharted Coast and a small link for people with a code. Settings has a "Get the full game" button too.
- Unlock codes (`LANT-XXXX-XXXX-XXXX`), checked on the device with no server. This stops casual sharing only; the whole game is inside the page, so someone determined can get around it.
- `node tools/itch-pack.mjs` makes `dist-itch/`: the free page's zip, the paid page's zip (the full game, open from the start, plus a short README; no code) and `codes.txt` (codes for the free page's unlock box, for friends).
- A play counter: `tools/collector/worker.js` (Cloudflare Worker, free plan) plus `GET /report?key=...` for the funnel: players, started Night 1, won Nights 1 to 4, saw the unlock card, tapped Buy, entered a code, tried Uncharted, came back another day.
- Page text and pictures: `docs/itch-page.md`, `lantern-coast/itch/`.
- The live GitHub Pages game is unchanged: still all 28 nights. Decide whether to cut it down to the free version (build it with `LC_EDITION=demo`).

## Your steps (accounts and money are yours)
1. itch.io account, payout and tax details.
2. Choose a private word for `LC_CODE_SALT` and keep it; every build and every code uses it.
3. Create the two pages (see `docs/itch-page.md`). Note the paid page's address.
4. Cloudflare: free account, create a Worker with `tools/collector/worker.js`, bind a KV namespace named `PLAYS`, add secret `REPORT_KEY`. Its address plus `/collect` is `LC_ANALYTICS_URL`.
5. Run: `LC_CODE_SALT=... LC_BUY_URL=<paid page> LC_PAGE_URL=<free page> LC_ANALYTICS_URL=<worker>/collect node tools/itch-pack.mjs`, upload the two zips.
6. Check on a phone: Night 1, Night 4, the full-game card, Uncharted, sound. On a computer: open the downloaded file and restore a save code from the free page in it.

Before uploading a new build: `node tools/critic/review.mjs --preship <base>` (it runs `demo-check.mjs` on the free and paid builds) and `LC_CODE_SALT=test-salt node tools/itch-check.mjs <demo dir>`.
7. Before publishing, test-buy your own page once to make sure the download works (itch lets you do this with a 100% sale or a free key).

I could not test itch's own dashboard (no account), so check its settings against its HTML5 and paid-project docs when you set up.
