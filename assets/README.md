# Lantern Coast art (v2, polished pass)

All files are SVG. Draw each once to a texture at load, then render at the "game size".
Files are authored at 2x the game size so they stay sharp on phones.

| Prefix | File size (viewBox) | Game size |
| --- | --- | --- |
| tower-* (harpoon, mortar, bell, net) | 128x128 | 64x64 (one tile) |
| tower-lighthouse | 256x256 | 128x128 (2x2 tiles) |
| enemy-* (wisp, puff, snuffer, crawler) | 96x96 | 48x48 |
| enemy-fogwhale | 192x144 | 128x96 |
| decor-house | 128x128 | 64x64 |
| tile-* | 64x64 | 64x64 |
| decor-lamp, fx-*, ui-* | unchanged from v1, 1x | same as file |

Bell Buoy is drawn on water and must only be placed on water tiles.
tile-sand / tile-sand-flooded are the low/high tide pair.
v1 originals are kept in ../art-v1/. Generators: ../tools/gen_art.py (v1, fx and ui), ../tools/gen_v2.py (v2).
Note: files on this mount gain ~7 KB of provenance metadata each; the drawings themselves are small.
