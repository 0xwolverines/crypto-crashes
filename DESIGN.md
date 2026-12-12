---
version: alpha
name: Telemetry Glass
description: Dark-first cockpit for a bilingual crash-history desk. Obsidian glass, cyan telemetry, and a light theme kept as a secondary mode.
colors:
  primary: "#7dd3fc"
  on-primary: "#041018"
  secondary: "#34d399"
  on-secondary: "#041018"
  tertiary: "#fb7185"
  on-tertiary: "#041018"
  neutral: "#a8b8d0"
  light:
    surface: "#e7eef6"
    on-surface: "#0b1220"
    on-surface-variant: "#3d4d63"
    surface-container: "#f4f7fb"
    outline: "#0369a1"
    glass: "rgba(244, 247, 251, 0.88)"
    glass-border: "rgba(3, 105, 161, 0.28)"
    up: "#047857"
    down: "#be123c"
    accent: "#0369a1"
    average: "#0f172a"
  dark:
    surface: "#050811"
    surface-deep: "#090f1f"
    on-surface: "#e8f1ff"
    on-surface-variant: "#a8b8d0"
    surface-container: "#0c1528"
    outline: "#7dd3fc"
    glass: "rgba(9, 15, 31, 0.78)"
    glass-border: "rgba(125, 211, 252, 0.38)"
    up: "#34d399"
    down: "#fb7185"
    accent: "#7dd3fc"
    accent-bright: "#38bdf8"
    accent-ice: "#22d3ee"
    average: "#e2e8f0"
typography:
  display:
    fontFamily: Space Grotesk
    fontSize: 56px
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: -0.035em
  headline:
    fontFamily: Space Grotesk
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.02em
  body:
    fontFamily: Space Grotesk
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  compact:
    fontFamily: Space Grotesk
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.4
  metric:
    fontFamily: JetBrains Mono
    fontSize: 44px
    fontWeight: 600
    lineHeight: 1
    letterSpacing: -0.03em
    fontFeature: "tnum"
  telemetry:
    fontFamily: JetBrains Mono
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: "tnum"
rounded:
  sm: 0.25rem
  md: 0.75rem
  lg: 1rem
  full: 9999px
spacing:
  unit: 8px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 48px
motion:
  control:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  pulse:
    duration: 2400ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
components:
  glass-panel:
    backgroundColor: "{colors.dark.glass}"
    textColor: "{colors.dark.on-surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  telemetry-metric:
    textColor: "{colors.dark.accent}"
    typography: "{typography.metric}"
  pill-selected:
    backgroundColor: "{colors.dark.accent}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: 48px
---

## Overview

Telemetry Glass is the visual system for 主流币崩盘史 / Crypto Crash History. The first screen is a dark instrument panel, not a paper brochure. First-time visitors land in the dark theme. Light mode stays available from the same control, as a cool slate cockpit rather than a separate brand.

The field is obsidian (`#050811`) with a deeper navy (`#090f1f`) in the glass. A faint precision grid and two cyan radial glows sit behind the type. They do not become a rainbow wash. Positive moves are emerald. Drawdowns, crashes, and recorded losses are crimson. Active states, the price curve, and the TVL curve are electric cyan.

Chinese and English share the layout. Space Grotesk is the interface face. JetBrains Mono carries prices, percentages, timestamps, and the telemetry readings. Noto Sans SC, then the system CJK fonts, carries Chinese glyphs in both stacks.

## Colors

Text on the dark panels clears WCAG AA 4.5:1. Cyan `#7dd3fc` and `#38bdf8`, emerald `#34d399`, and coral `#fb7185` are the only status hues. Series lines on the bear and halving charts stay inside that cyan, coral, emerald, and ice family.

Light mode, used only after an explicit choice, keeps the same roles with darker ink: cyan `#0369a1`, emerald `#047857`, crimson `#be123c`, on a cool slate field `#e7eef6`.

`color-scheme` defaults to dark. Choosing Light writes that choice and pins it. Forced colors fall back to system colors. The monthly grid and the incident amounts keep their digits, so color is never the only signal.

## Typography

- **Display, Space Grotesk 700.** The masthead.
- **Headline, 24px, weight 600.** Section titles.
- **Body, 16px.** Every paragraph, in both languages, near 65 characters.
- **Compact, 14px.** Labels and table headers. Nothing on the first screen is smaller.
- **Telemetry, JetBrains Mono, tabular figures.** Prices, percents, dates, fees, TVL, and the fear-and-greed reading.

## Layout

An 8px grid. The column is `min(72.5rem, 100% - 24px)`. The opening order is the masthead, the ten quote cells, the comparison table, the coin study, then the DeFiLlama dossier. Desktop keeps the title and the language and theme controls on one line.

## Elevation & Depth

1. **Field.** Obsidian, a 56px grid at very low cyan alpha, and two soft radial lights.
2. **Smoked glass.** Quote cells, the fear-and-greed card, charts, and tables use a near-opaque fill, `backdrop-filter: blur(20px)`, a 1px luminous hairline, and a top-edge highlight. Chart paper is solid `#0c1528` so canvas contrast is known.
3. **Stuck tabs.** The coin bar is opaque enough to cover type that scrolls under it.

Do not nest a bordered card inside another bordered card.

## Shapes

Panels use 16px. Language, theme, coin tabs, and sort controls are pills because they are controls. Status words stay typographic. The fear-and-greed dot and the selected coin's live dot are the only pulses.

## Motion

Controls change color, background, and border in 180ms with `cubic-bezier(0.22, 1, 0.36, 1)`. The telemetry dot pulses once every 2.4 seconds. `prefers-reduced-motion: reduce` drops the pulse and smooth scrolling. Color changes stay.

## Voice & Content Strategy

Keep the existing bilingual copy. The DeFiLlama section states the source, the snapshot time in UTC and Beijing time, and that chain totals are not additive. Missing feeds stay blank. No figure is invented to fill a gap.

## Components

### Masthead and quotes

One `h1`. A segmented language control and one theme button. Ten quote cells in one ruled glass grid. The selected coin carries a cyan underline and a live dot.

### Comparison table and coin study

The existing table, ladder, charts, and disclosures stay. Price curves are cyan with a gradient under the line. The 200-week average is ice. Drawdown bands and the underwater chart are crimson.

### DeFiLlama dossier

Three readings: current TVL, the daily peak, and the drawdown from that peak. A chain table for the coins this site already tracks. A log curve of weekly samples that still includes the peak day and the latest day. A fee and revenue table, top 12 by 30-day fees. A table of the 12 largest public incidents, with DeFiLlama named as the record.

## Do's and Don'ts

- Do open on the dark cockpit. Do keep one cyan, one emerald, and one crimson.
- Do set prices and timestamps in JetBrains Mono with tabular figures.
- Do attribute DeFiLlama and show the snapshot time.
- Do not use beige paper, purple glow, or a rainbow gradient.
- Do not invent a hack, a fee, or a TVL point when an endpoint fails.
- Do not change a historical close in `data/market.json` to fit this layer.
