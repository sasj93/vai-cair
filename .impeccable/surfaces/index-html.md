---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Surface: Vai Cair! (index.html, single-page app)

Mode: Operate. Fans check relegation odds before, during and after a round, mostly on phones.

Audience/job: see who will fall, how the latest goal moved it, and what their club needs. Actions: read the fight, follow live games, open a club's "o que precisa", play the simulator. Constraints: static HTML/CSS/JS, ESPN live data with embedded snapshot fallback, exact math labelled as exact, model odds labelled as estimates.

## Direction contract

THESIS: The site is the stadium scoreboard the stands read for the other games. Refuses the white-card sports-portal table with coloured pills and the neon-on-black betting dashboard.

OWN-WORLD: Matte painted scoreboard green ground (#0E3B2C) with a darker crown band; cream-white hung plates (#F4F4EE) carry rows and numerals in dark ink; incandescent amber (#FFB300) only for live and clock; brick red (#C8321E) only for the Z4. Condensed signage display numerals (Big Shoulders Display), Barlow/Barlow Condensed for UI. Hard rectangles, no rounded cards, no glow, no gradients.

STORY: Visitor sees who can still fall and each club's chance at poster size, sees the other games, taps a club and reads in plain Portuguese which results save it, then plays out scenarios in the simulator.

FIRST VIEWPORT: Crown band (logo, nav, round, AO VIVO lamp row). Left work area: "Quem vai cair?" headline, one-line state of the fight, threatened clubs as cream plates sorted by chance, poster-scale percentages, red painted Z4 rule. Right column: "Outros jogos" live scores as numeral plates. Full table starts below the fold. Signature move: when a goal changes the table, club plates re-hang (rows lift and drop into new slots, numerals swap plate by plate).

FORM: Grounded candidate 3 of 7 (placar de estádio). seed:99ab707d23b5aa61. Raises: poster-scale numerals (metro); rodada 37 | 38 as hard halves in the simulator (j-card); the Z4 line as the one recurring red geometry (zoo map); every result combination as a cell in a dense ternary grid with the likely scenario circled (doujin catalog); every odds visual on one fixed 0–100% scale (botanical folio).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- Club crests ship as local PNGs in img/escudos/ (origin embedded in each file and in img/escudos/FONTE.md); provider CDN, then an initials plate, are the fallbacks.
