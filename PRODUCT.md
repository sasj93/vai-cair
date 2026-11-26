# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/JS, no build step (user's choice). Heavy math runs in a Web Worker. Must work when opened from any static host (Hostinger, GitHub Pages, Netlify) and degrade to an embedded data snapshot when the live API is unreachable.

## Users

Brazilian football fans following the end of the Campeonato Brasileiro Série A, especially supporters of clubs fighting relegation and rivals who want to watch them fall. They check the site before, during and right after each round, often on a phone, often while a match is on. (Audience inferred from the brief: a public fan site, not a private tool.)

## Product Purpose

"Vai Cair!" answers one question with rigorous math: which clubs will be relegated from the Série A, and what each club needs to escape. It shows the live table, relegation probabilities recalculated in real time as scores change, a simulator to pick results for the remaining matches, and, per club, "O que o [Time] precisa para não cair?" with every combination of results that keeps the club up.

Success: a fan opens the site mid-round, sees within seconds how the latest goal moved each club's odds, and can tap their club to understand exactly which results they need.

## Positioning

Exact scenario math, not only a percentage. Besides a Monte Carlo probability model, the site enumerates every relevant combination of remaining results, tells apart "salvo matematicamente", "rebaixado matematicamente" and "depende do saldo", and turns that into plain-language conditions per club. Probabilities update live with in-progress scores.

## Operating Context

- Season in hand: Brasileirão Série A 2026, 20 clubs, 38 rounds, 4 relegated (positions 17–20). As of 2026-11-26, 19 matches remain (rounds 37 and 38).
- Tiebreakers (REC 2026, art. 15): points, wins, goal difference, goals scored, head-to-head (only when exactly two clubs are tied), then cards and draw (not modeled; treated as undecided).
- Live data: ESPN public site API (`site.api.espn.com`, CORS open, no key): standings, scoreboard per date, team schedules.
- Usage peaks during match windows (Wed/Thu nights, Sat/Sun afternoons, BRT).

## Capabilities and Constraints

- Live table, live scores with minute, polling during match windows.
- Relegation probability per club (Monte Carlo on a Poisson/Dixon–Coles model fitted to the season's 361+ results), with conditioning on in-progress scores.
- Exact enumeration of remaining W/D/L outcomes for the clubs whose fate is open.
- Simulator: user picks outcomes or scores for remaining matches; table and probabilities recompute.
- Per-club "o que precisa" page with grouped, minimized conditions.
- Card-based tiebreakers cannot be computed from available data; the site must say so rather than guess.

## Brand Commitments

- Name: **Vai Cair!**
- Voice: provocative headline, rigorous body. Stadium humor in titles and microcopy ("Vai cair?"), but numbers, explanations and methodology are serious and impartial; the site never roots for a club.
- Language: Brazilian Portuguese.

## Evidence on Hand

- Real 2026 data fetched from ESPN on 2026-11-26: full standings, all 361 completed matches, 19 remaining fixtures with dates and venues, team colors.
- External published odds for cross-checking (UFMG, ValorFinal, Playstoccer), referenced by link only.
- No testimonials, partners, or press; none may be invented. Club crests come from the data provider's logo URLs at runtime, never redrawn.

## Product Principles

1. The fight against relegation leads; everything else supports it.
2. Every number is explainable: show how it was computed and what it assumes.
3. Exact math where possible, probability where necessary, and always say which one a number is.
4. Live first: the page must feel alive during a match and stay correct when the API is late or down.
5. Impartial: the humor targets the situation, never a club or its fans.

## Accessibility & Inclusion

Phone-first legibility during matches; status never conveyed by color alone (labels and icons accompany red/green); respects reduced-motion.
