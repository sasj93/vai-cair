---
name: Vai Cair!
description: Relegation odds for the Brasileirão Série A, read like the stadium scoreboard that shows the other games.
colors:
  board: "#0E3B2C"
  board-deep: "#0B3125"
  board-raised: "#124636"
  crown: "#0A1F17"
  plate: "#F4F4EE"
  plate-shade: "#E7E7DD"
  plate-recess: "#D6D8CC"
  ink: "#0A1F17"
  ink-2: "#3B4A43"
  ink-3: "#5E6B64"
  on-board: "#F4F4EE"
  on-board-2: "#BCD9C6"
  on-board-3: "#93B9A2"
  lamp: "#FFB300"
  lamp-off: "#2E3A26"
  z4: "#C8321E"
  z4-on-board: "#FF8A73"
  z4-tint: "#F7E3DD"
  rule: "rgba(244, 244, 238, 0.16)"
  rule-strong: "rgba(244, 244, 238, 0.34)"
  plate-rule: "rgba(10, 31, 23, 0.14)"
typography:
  display:
    fontFamily: "Big Shoulders Display, Barlow Condensed, sans-serif"
    fontSize: "clamp(44px, 6vw, 76px)"
    fontWeight: 900
    lineHeight: 0.92
    letterSpacing: "0.005em"
  headline:
    fontFamily: "Big Shoulders Display, Barlow Condensed, sans-serif"
    fontSize: "clamp(30px, 3.4vw, 42px)"
    fontWeight: 900
    lineHeight: 1
  numeral-poster:
    fontFamily: "Big Shoulders Display, Barlow Condensed, sans-serif"
    fontSize: "clamp(48px, 5vw, 66px)"
    fontWeight: 900
    lineHeight: 1
    fontFeature: "lnum, pnum"
  numeral:
    fontFamily: "Big Shoulders Display, Barlow Condensed, sans-serif"
    fontSize: "26px"
    fontWeight: 900
    lineHeight: 1
    fontFeature: "tnum, lnum"
  title:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "21px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "0.06em"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.5
    fontFeature: "tnum"
  lede:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.45
  label:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "13px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.1em"
rounded:
  none: "0px"
  lamp: "50%"
spacing:
  hairline: "2px"
  gap: "8px"
  pad: "clamp(16px, 3.2vw, 40px)"
  section: "72px"
components:
  button-primary:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "11px 16px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.on-board}"
    rounded: "{rounded.none}"
    padding: "11px 16px"
  button-ghost-hover:
    backgroundColor: "{colors.board-deep}"
  nav-link:
    backgroundColor: "transparent"
    textColor: "{colors.on-board-2}"
    padding: "11px 13px"
  nav-link-active:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
  segment-active:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
  hung-plate:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "20px 22px"
  score-plate:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    typography: "{typography.numeral}"
    size: "42px"
  score-plate-live:
    backgroundColor: "{colors.lamp}"
    textColor: "{colors.ink}"
  live-chip:
    backgroundColor: "{colors.lamp}"
    textColor: "{colors.ink}"
    padding: "2px 6px"
  status-tag-relegated:
    backgroundColor: "{colors.z4}"
    textColor: "#FFFFFF"
    padding: "4px 7px"
  status-tag-safe:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.plate}"
    padding: "4px 7px"
  meter:
    backgroundColor: "{colors.plate-recess}"
    height: "14px"
---

# Design System: Vai Cair!

## Overview

**Creative North Star: "Placar do Estádio"**

The site is the stadium scoreboard the stands read for the other games. A matte, painted green board carries cream plates hung in rows; every club, score and percentage is a plate with dark ink numerals on it. A darker crown band runs across the top like the scoreboard's header, a cream rule painted under it. Nothing glows, nothing is glossy, nothing is rounded: the board is paint, the plates are enamelled sheet, and the only light in the system is a row of amber lamps that comes on when a game is live.

Density is high and legible at once. Numerals are the heroes: poster-scale percentages on the threatened clubs, tabular numerals in every table, scores sitting on their own square plates. Labels are condensed uppercase signage. Body copy is plain Barlow, serious and impartial, so the provocation stays in the headlines and the rigour stays in the text.

The system refuses the white-card sports-portal table with coloured pills and the neon-on-black betting dashboard. Motion belongs to the board itself: when a goal reorders the table, plates re-hang (they lift, overshoot slightly and drop into their new slot) and numerals swap plate by plate.

**Key Characteristics:**
- Matte green ground, cream hung plates, dark ink numerals.
- Hard rectangles everywhere; the only circles are the lamps.
- Amber means live. Red means Z4. Neither is ever decoration.
- One fixed 0–100% scale for every odds visual.
- Plates re-hang on reorder; numerals drop into place.

## Colors

A two-material palette (painted board, enamelled plate) with two signal colours that each own exactly one meaning.

### Primary
- **Scoreboard Green** (board): the page ground. Everything sits on it; nothing else may be this colour except the board's own tonal steps (board-deep for hover wells and inset strips, board-raised for scrollbar thumbs and the darkest heat step).
- **Crown Black-Green** (crown): the sticky header band, the side "Outros jogos" column, the footer, simulator half titles, segmented-control trays and tooltips. Always meets the board with a 4px plate rule.

### Secondary
- **Hung-Plate Cream** (plate): every content container, score plate, table row and active nav/segment. Its shades: plate-shade for the "best result" cell and hatch ground, plate-recess for meter tracks, empty scores, draw/away segments and unselected pick buttons.
- **Scoreboard Ink** (ink, ink-2, ink-3): text on plates, filled meter bars, safe status tags, win markers. ink-2 for secondary plate text, ink-3 for axis labels and captions.

### Tertiary
- **Incandescent Amber** (lamp): live state only. Lit lamps, live score plates, live chips, the live opponent marker, the 4px top band on a live pick and on the goal alert, chart goal marks. Also the global focus ring and text selection. lamp-off is the unlit lamp.
- **Brick Red** (z4): the Z4 only. The painted Z4 line, the Z4 position cell, relegated status tags and fallen-club plates, the meter fill and percentage of a club inside the Z4, red chart lines for clubs in the Z4. z4-tint is the wash on Z4 table rows and the Z4 band in position charts. z4-on-board is the lighter red used for red text sitting directly on the green board (the Z4 line label, relegated-club facts), where full brick red would not read.

### Neutral
- **Board Rules** (rule, rule-strong): hairlines between rows on the board; rule-strong is the 2px inset outline of ghost buttons.
- **Plate Rule** (plate-rule): hairlines between rows inside a plate.
- **On-Board Text** (on-board, on-board-2, on-board-3): primary, secondary and tertiary text on green.

### Named Rules
**The One Meaning Rule.** Amber is live, red is Z4 and relegated status. A colour that carries a state is never used for emphasis, branding or direction. If an element is not live or not in the Z4, it is cream, ink or green.

**The Ink Delta Rule.** Changes in chance are printed in ink, never red or green: up is an ink chip, down is a recessed plate chip, and the arrow carries the direction.

**The Not-By-Colour Rule.** Status always has a label or icon beside the colour. Where a third state has no colour of its own ("depende", "decide no saldo"), it is a diagonal ink hatch on plate-shade, a texture rather than a hue.

## Typography

**Display Font:** Big Shoulders Display (with Barlow Condensed)
**Body Font:** Barlow (with system-ui)
**Label/Mono Font:** Barlow Condensed (with Barlow)

**Character:** Big Shoulders is the painted scoreboard numeral and headline: tall, condensed, 900 weight, uppercase. Barlow Condensed is the signage on the plates; Barlow is the plain, readable voice for explanations. All three are self-hosted.

### Hierarchy
- **Display** (900, clamp(44px, 6vw, 76px), 0.92, uppercase): one page headline per view ("Quem vai cair?"). Club pages scale it to clamp(36px, 5vw, 64px).
- **Headline** (900, clamp(30px, 3.4vw, 42px), 1, uppercase): section titles.
- **Numeral, poster** (900, clamp(48px, 5vw, 66px)): the chance on a threatened-club plate; club hero goes to clamp(64px, 8vw, 108px). Proportional lining figures, with a half-size % sign.
- **Numeral** (900, 20–34px, tabular lining): positions, points, scores, table percentages.
- **Title** (Barlow Condensed 700, 17–21px, 0.02–0.06em, uppercase): club names, panel titles, plate headers.
- **Body** (Barlow 500, 16px, 1.5, tabular figures): explanations; prose at 17px/1.6, max 72ch; lede 18px/1.45, max 66ch.
- **Label** (Barlow Condensed 700, 11–15px, 0.07–0.14em, uppercase): nav, buttons, column heads, stat captions, day separators.

### Named Rules
**The Numeral Is The Hero Rule.** The number a fan came for is set in Big Shoulders at the largest size its plate allows; the words around it are condensed labels.

**The Tabular Board Rule.** Every number that sits in a column uses tabular figures so the board never jitters when a value changes.

## Layout

A centred board, max 1440px, with fluid side padding (spacing.pad). Plates stack with an 8px gap (spacing.gap), the same gap a scoreboard leaves between hung plates; sections are separated by 72px. Desktop pairs a fluid work column with a fixed side column (400–420px) for the other games or the simulator projection; at 1180px it collapses to one column, and at 860px the crown wraps, nav scrolls horizontally on its own row, the threatened-club plate restacks into pos / crest / name / chance over a stats row, and the simulator's round halves become tabs.

Threatened-club plates are fixed-column grids, like a scoreboard: position cell, crest, name with verdict, stats, next games, chance, and an 8px meter strip running along the bottom. Tables use 4px row spacing so each row reads as its own plate. The crown is sticky; goal alerts live in flow inside it and push the page down instead of covering it.

## Elevation & Depth

Flat. Depth is material, not light: a cream plate on green, a crown band darker than the board, a 4px cream rule where crown meets board, a 2px board-coloured seam between a plate's position cell and its body. Selection and emphasis are inset rings (2px or 4px ink, inset), never raised shadows. Interactive grid cells lift 2px on hover via transform, not shadow.

### Named Rules
**The Painted, Not Lit Rule.** No glow, no gloss, no blur, no soft gradient. Lamps are flat discs that blink by stepping between two fills. The only patterned fill is the hard-stop diagonal hatch, which encodes a status.

## Shapes

Hard rectangles throughout, 0 radius on every plate, button, chip, input, meter and cell. The single exception is the lamp: 6px (row) or 8px (inline) circles. Recurring geometry: the 4px painted Z4 line (a short lead stroke, a condensed red label, then the stroke runs to the edge), repeated identically in the table, position charts, heat map and simulator projection. Score plates are square-ish blocks (40–42px wide, 42–44px tall) with the numeral centred.

## Components

### Buttons
Enamelled plates you press.
- **Shape:** square (0).
- **Primary:** cream plate, ink condensed uppercase label (15px, 0.07em), 11px 16px; hover goes to pure white; active nudges down 1px.
- **Ghost:** transparent on the board with a 2px inset rule-strong outline; hover fills board-deep.
- **Disabled:** 45% opacity.
- **Focus:** global 3px amber outline, 2px offset; inside plates the ring turns ink.

### Chips
- **Live chip:** amber block, ink condensed 12px label, beside a live club or opponent.
- **Status tag:** ink-on-cream inverse for "salvo", brick red with white for "rebaixado", each with a 12px stroked icon.
- **Delta:** ink chip for up, recessed plate chip for down, with an arrow.
- **Form (V/E/D):** 20px squares: ink for win, recessed plate for draw, cream with 2px ink inset ring for loss.

### Cards / Containers (Hung Plates)
- **Corner Style:** square (0).
- **Background:** plate; Z4 rows take z4-tint with a red position cell.
- **Shadow Strategy:** none; see Elevation.
- **Border:** none; inner rows separated by 1px plate-rule.
- **Internal Padding:** 14–22px (panels 20px 22px).

### Inputs / Fields
- **Pick buttons:** 46×40px recessed plates with Big Shoulders numerals; hover adds a 2px ink inset ring; pressed inverts to ink with cream numeral.
- **Score input:** 44×34px white field with a 2px ink border and a Big Shoulders numeral.
- **Segmented control:** crown tray with 3px padding; options are condensed labels, the active one is a cream plate.

### Navigation
Condensed uppercase links (16px, 0.07em) in the crown, on-board-2 at rest, board-deep well on hover, and the current page hung as a cream plate with ink text. On phones the nav takes its own scrolling row under the logo and board status. Board status at the right shows the round and clock; when live, the lamp row lights and the clock turns amber.

### Threatened-Club Plate (signature)
A fixed-column scoreboard row: position numeral in its own cell, crest, club name and one-line verdict with an icon, PTS/V/SG stats, next opponents, and the poster-scale chance, with an 8px 0–100 meter strip along the bottom (ink fill, red fill when the club is in the Z4). Plates carry a FLIP key: when the order changes they re-hang, lifting from their old slot, overshooting 6px and settling over 720ms.

### Score Plate and Lamp Row
Scores sit on square cream plates in the "Outros jogos" column and match list; a live game's plates turn amber and a blinking lamp marks the minute. On dark grounds (the crown-green games column, red relegated chips) crests sit directly on the surface at 26px in their dark-ground variant (img/escudos/escuro/: a light outline around the silhouette, so black-and-white crests stay legible); never on a white or cream backing chip. Below 860px the club name gives way to its abbreviation beside the crest, and names never break mid-word or ellipsize. The lamp row is a 4×N grid of 6px discs, unlit (lamp-off) at rest and stepping on and off when live.

### Meter
A 14px recessed track with an ink fill on a fixed 0–100 scale, used for every chance bar; red fill only for Z4. A 2px ink-3 tick can mark a reference value.

### Goal Alert
A cream plate band inside the sticky crown with a 4px amber top band, a Big Shoulders headline and the table moves it caused. It hangs in (drops 16px with the drop easing) and unhangs on exit. Only one shows on phones.

### Scenario Grid
Dense cells for every result combination: recessed plate for safe, red for relegated, diagonal ink hatch for "decide no saldo", with the likely scenario circled in a 2.5px ink ring.

## Do's and Don'ts

### Do:
- **Do** hang every unit of content as a square cream plate on the green board, separated by the 8px gap.
- **Do** keep amber (#FFB300) for live state, the focus ring and selection, and nothing else.
- **Do** keep brick red (#C8321E) for the Z4 position, the Z4 line and relegated status; use the lighter z4-on-board only for red text directly on green.
- **Do** draw the Z4 as the same 4px red rule wherever a table or chart crosses it.
- **Do** put every odds visual on the same fixed 0–100% scale.
- **Do** print deltas in ink with an arrow for direction.
- **Do** pair every status colour with a label or icon, and use the diagonal hatch for "depende / decide no saldo".
- **Do** set numerals in Big Shoulders 900 with tabular figures in columns.
- **Do** re-hang plates with the FLIP drop and swap numerals when a value changes, and collapse all motion under prefers-reduced-motion.

### Don't:
- **Don't** round corners on plates, buttons, chips or inputs; only lamps are round.
- **Don't** add glow, gloss, blur or smooth gradients; the hard-stop status hatch is the only patterned fill.
- **Don't** use red for negative deltas, warnings or branding emphasis, or amber for highlights that are not live.
- **Don't** build white cards with coloured pills or a neon-on-black dashboard.
- **Don't** float goal alerts over content; they live in flow inside the crown.
- **Don't** raise plates with drop shadows; selection is an inset ink ring.
