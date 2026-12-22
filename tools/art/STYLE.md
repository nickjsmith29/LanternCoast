# Lantern Coast v2 art style (for new SVG assets)

Reference generators: tools/art/gen_campaign.py (copies helpers from the v2 generator: svg(), lg(), rg(), BLUR, shadow(), ln(), L, STONE, WOOD, BRASS, STEEL, LAMP, lantern(), eyes(), IRON).
Reference finished assets: assets/tower-*.svg, assets/enemy-*.svg (except enemy-oldfog), assets/decor-house.svg.
Contact sheet tool: node tools/art/sheet-any.mjs <out.png> <heightPx> <svg files...>  (draws each on a dark navy tile).

The look: cozy storybook harbor at dusk. Every shape has
- a gradient fill (light top-left to dark bottom-right), never a flat fill on big shapes
- a tinted dark outline (dark version of the fill hue, e.g. #5B3A14 on brass, #2A3150 on stone, #6E2416 on coral), 2-3 px at 2x, round joins
- a soft specular highlight stroke or blob (white or pale tint, opacity .5-.8) on the upper-left
- a soft blurred contact shadow (#0B1530) under objects that sit on something
- warm lantern glow (#FFD98A/#FFB547 halos) is the signature accent; cool sea teal/blue (#5FD6C2, #8fdcff, #BDEBFF) for water and fog
Palette: navy #0A1226/#16224A (backgrounds, never as large fills inside icons), brass #FFE7A3->#F2B648->#A8691E, coral #FFB199->#FF7A59->#C2452F,
wood #D79B62->#B57843->#7E4D2A, stone #C6CCE2->#9AA2C2->#5A6284, sea #BDEBFF->#5FB8E8->#2A6FB0, teal #9FF0DF->#5FD6C2->#2A8F86,
pearl #FFFFFF->#BFE2FF->#6FA8D8, fog lilac #E6DDFF->#B9A6FF->#6E5BC7, red heart #FF9C80->#E8553A->#9E2E1C.
Icons must read at their game size on a dark navy UI: bold silhouette, chunky, one clear idea per icon, no thin detail that vanishes when small, no text.
Author at 2x the game size (e.g. a 32 px icon is a 64x64 viewBox) and set width/height = viewBox size.
Keep gradient/filter ids unique per file is not required (each file is separate), but keep each file self-contained (no external refs, no fonts, no <image>).
Keep each file small (aim < 8 KB).

Villager portraits (who-*.webp) are painted, not icon-style: tools/art/paint_portraits.py makes layered SVGs and tools/art/bake_portraits.mjs bakes them to assets/who-*.webp at 320 px. They are shown at 48 to 84 px, so check them at 48 px before using. Faces are storybook, not realistic: soft irises with no spokes, smiling lower lids, a tiny nose, hair in a few big locks, and the head tipped a few degrees. Realistic eyes, wrinkles or single hairs on these proportions look eerie.
