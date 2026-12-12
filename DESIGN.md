---
version: alpha
name: Ledger Glass
description: Editorial design system for a bilingual, ten-coin crash-history dashboard. Cool marine stone and restrained glass, built for reading drawdowns rather than for marketing.
colors:
  primary: "#102033"
  on-primary: "#f7fafc"
  secondary: "#1a4f86"
  on-secondary: "#f7fafc"
  tertiary: "#8e1e24"
  on-tertiary: "#f7fafc"
  neutral: "#3d5168"
  light:
    surface: "#e4ebf1"
    on-surface: "#102033"
    on-surface-variant: "#3d5168"
    surface-container: "#f7fafc"
    outline: "#5d7388"
    outline-variant: "#c5d0db"
    wash-a: "#d4e2ee"
    wash-b: "#e7eef5"
    glass: "rgba(247, 250, 252, 0.9)"
    glass-border: "rgba(16, 32, 51, 0.14)"
    sticky: "rgba(244, 248, 251, 0.94)"
    select: "rgba(26, 79, 134, 0.1)"
    shade: "rgba(142, 30, 36, 0.14)"
    up: "#0d6a45"
    down: "#8e1e24"
    average: "#1a4f86"
    shadow: "rgba(8, 16, 32, 0.08)"
    series-1: "#0f5f78"
    series-2: "#8d3a22"
    series-3: "#1d6b43"
    series-4: "#5a3d7a"
    series-5: "#8a4b12"
    series-6: "#1a4e8a"
    series-7: "#8a3050"
    series-8: "#3e5c28"
  dark:
    surface: "#0b1326"
    on-surface: "#f3f6fb"
    on-surface-variant: "#c9d3e0"
    surface-container: "#121a2e"
    outline: "#8ea0b8"
    outline-variant: "#3c4a60"
    wash-a: "#162844"
    wash-b: "#101c33"
    glass: "rgba(18, 26, 46, 0.86)"
    glass-border: "rgba(255, 255, 255, 0.2)"
    sticky: "rgba(14, 22, 40, 0.94)"
    select: "rgba(183, 212, 245, 0.14)"
    shade: "rgba(255, 180, 171, 0.16)"
    up: "#9ee0bc"
    down: "#ffb4ab"
    average: "#b7d4f5"
    shadow: "rgba(0, 0, 0, 0.28)"
    series-1: "#8fd0e0"
    series-2: "#f3b5a4"
    series-3: "#9ed8b8"
    series-4: "#d7b6ec"
    series-5: "#f0d09a"
    series-6: "#b7d0f5"
    series-7: "#f5b3c4"
    series-8: "#c9dba8"
typography:
  display:
    fontFamily: Source Sans 3
    fontSize: 56px
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: -0.035em
    fontFeature: "tnum"
  headline:
    fontFamily: Source Sans 3
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.02em
  metric:
    fontFamily: Source Sans 3
    fontSize: 44px
    fontWeight: 600
    lineHeight: 1
    letterSpacing: -0.03em
    fontFeature: "tnum"
  body:
    fontFamily: Source Sans 3
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
    fontFeature: "tnum"
  compact:
    fontFamily: Source Sans 3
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
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 48px
  page: 24px
  section: 48px
motion:
  control:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
components:
  masthead:
    typography: "{typography.display}"
    textColor: "{colors.primary}"
  quote-cell:
    backgroundColor: "{colors.light.surface-container}"
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.sm}"
    padding: "{spacing.md}"
  tab-selected:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: 48px
  chart-panel:
    backgroundColor: "{colors.light.surface-container}"
    rounded: "{rounded.lg}"
    padding: "{spacing.md}"
  stamp:
    backgroundColor: "{colors.light.glass}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.metric}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  fact-metric:
    textColor: "{colors.tertiary}"
    typography: "{typography.metric}"
  data-table:
    textColor: "{colors.light.on-surface}"
    typography: "{typography.compact}"
  button-segment:
    height: 48px
    rounded: "{rounded.full}"
    typography: "{typography.compact}"
---

## Overview

Ledger Glass is the visual system for 主流币崩盘史 / Crypto Crash History, a static record of close-to-close drawdowns for BTC, ETH, BNB, XRP, SOL, TRX, ZEC, DOGE, LINK, and ADA.

The page is a data journal, so it opens on the masthead, the live quote strip, and the comparison table. It does not open on a marketing banner. The personality is calm, precise, and slightly architectural: cool stone in the light theme, deep marine ink in the dark theme, and glass only where a surface actually floats over the page.

The direction adapts `gemini-frontend-design` (one point of view, strict type sizes, no decorative chrome) and a restrained reading of Atmospheric Glass (blur, a 1px refraction edge, soft shadow). It does not import that example's pink and purple weather gradient. Drawdowns stay one crimson. Recoveries stay one green. Everything else is ink, stone, and marine blue.

Chinese and English share the same layout. Source Sans 3 carries Latin and figures. Noto Sans SC, then the system CJK fonts, carry Chinese. Numbers use tabular figures on that sans. There is no third monospace face and no serif display.

## Colors

Light mode is a gallery stone (`#e4ebf1`) with a faint marine wash. Dark mode is Atmospheric Glass ink (`#0b1326`) with a quieter blue wash, not a candy gradient. Text on both themes clears WCAG AA 4.5:1. UI boundaries that mark a control clear 3:1.

- **Ink (`#102033` / `#f3f6fb`):** Headlines, body, and the price series.
- **Slate (`#3d5168` / `#c9d3e0`):** Notes, axis labels, and secondary figures. Still AA on the page and on chart paper.
- **Marine (`#1a4f86` / `#b7d4f5`):** The 200-week average, focus, and the selected-row mark.
- **Crimson (`#8e1e24` / `#ffb4ab`):** Negative closes and the open cycle. Paired with a minus sign, never color alone.
- **Green (`#0d6a45` / `#9ee0bc`):** Positive 24-hour changes and finished recoveries. Paired with a plus sign.

Series lines on the bear and halving charts use eight fixed hues, darker on light paper and lighter on dark paper, so each line stays readable. The monthly grid mixes those same up and down colors into the paper at a capped strength so the printed percent stays in ink.

`color-scheme` follows the system until a reader pins light or dark. Tokens use `light-dark()`, and forced colors fall back to system colors. The heat cells keep their digits, so the palette can be replaced without losing the value.

## Typography

Two families only. Source Sans 3 is the Latin and numeric voice. Noto Sans SC is the Chinese voice. Weights, not extra sizes, separate a label from a sentence.

Body sizes below the masthead stay on three steps, plus the compact step a dense table needs:

- **Display, 56px, weight 700, tracking -0.035em.** The masthead only.
- **Metric, 44px, weight 600.** The fear-and-greed index and the three close figures. These are readings, not paragraphs.
- **Headline, 24px, weight 600.** Section titles.
- **Body, 16px, weight 400, line-height 1.6.** Every paragraph and list, in both languages, capped near 65 characters.
- **Compact, 14px, weight 500.** Table cells, tabs, axes, and the fear-and-greed caption. Nothing on the first screen is smaller than this. The month grid may sit at 13px because the cells are below the fold and the digits have to fit.

Labels and table headers are sentence case. Chinese body copy uses a slightly looser line-height (1.7).

## Layout

An 8px grid. The column is `min(72.5rem, 100% - 24px)`, with 48px between sections and 16px inside a panel. Desktop keeps the masthead title and the language and theme controls on one line. The title is larger and heavier than those controls.

The opening order is fixed: title, what the page measures, the file's as-of line, the fear-and-greed reading, the ten quote cells, then the comparison table. The coin tabs stick while a reader moves through one coin. They do not cover focused controls (`scroll-padding-top`).

Wide screens show five quote columns, three fact columns, and the month grid beside the worst days. Narrow screens (under 720px) stack those regions. The comparison table switches, via a container query, from a sideways-scrolling grid with sticky headers to stacked rows whose cells repeat their column name.

## Elevation & Depth

Depth is shallow on purpose.

1. **Field.** The stone or marine wash, with two soft radial lights. No grain over the type.
2. **Paper.** Tables, charts, and quote cells are solid `surface-container` so digits sit on a known color.
3. **Glass.** The fear-and-greed stamp and the sticky coin tabs use a near-opaque fill (`0.9` light, `0.86` dark), `backdrop-filter: blur(20px)`, a 1px edge, a faint top-left shine, and a shadow `0 8px 32px`. If the blur is unavailable, the fill becomes solid paper.

Do not stack a bordered card inside another bordered card. Sections separate with space and a hairline. The stuck tab bar may deepen its shadow. It does not change height.

## Shapes

Corners are quiet. Panels use 16px. The language control, theme control, and coin tabs use a full pill because they are controls, not labels. Table selection, quote selection, and cycle status do not wear extra badges. A status is weight and color on the word itself ("已收复", "尚未收复"). The month cells stay at 4px so the grid reads as a ledger, not a set of chips.

## Motion

Controls move color, background, and border in 180ms with `cubic-bezier(0.22, 1, 0.36, 1)`. Transitions name those properties only. Nothing loops, and nothing starts at `opacity: 0`.

`prefers-reduced-motion: reduce` turns off smooth scrolling only. Color transitions stay, because they are not spatial motion. Chart redraws are instant either way.

## Voice & Content Strategy

The voice is already written in `site/js/i18n.js`. Keep it: short, specific, and unwilling to give advice. Headings name the measurement ("Three facts from the closes"), not a mood. Do not add slogans, eyebrows, numbered section prefixes, or a second call to action. New interface strings, when one is required for a name or a label, stay in sentence case in both languages and do not use an em dash.

The ten coins, the methodology, and `data/market.json` are the content. Visual work does not round, invent, or omit a figure.

## Components

### Masthead

One `h1`. The language pair is a segmented control. The theme control is a single button that pins the opposite of the scheme on screen, and returns to the system scheme when the choice matches it. Both targets are at least 48px.

### Quote strip

Ten buttons in one ruled grid, not ten floating cards. Each shows the symbol, the localized name, the last trade, the 24-hour change, and the close drawdown already stored for that coin. The selected coin is a wash plus `aria-current`, not a second border box.

### Comparison table

A real table with a caption, sticky column headers, and a sticky coin column. Under 42rem of container width the header row is hidden and each cell prints its column label. The region is keyboard-scrollable.

### Coin tabs

One sticky tab row, `aria-current` on the active coin. The bar is opaque enough to cover text that scrolls under it.

### Facts, ladder, and cycles

Three readings in columns divided by a hairline, each opened by an `h3`. The ladder is a list. Cycles of at least 30% are disclosures sorted by a segmented control (depth or date). Recovery is a word, not a pill.

### Charts

Canvas charts sit on solid chart paper. Axes use the compact type size and the slate color. The price line is ink. The average is marine. Drawdown fills use the crimson shade. Bear and halving series use the eight series hues. Hover tips invert ink and paper at 14px. Every chart has an accessible name.

### Month grid

Digits carry the return. Color supports them. Alpha stays low enough that ink text still clears AA. A partial month keeps a dashed outline.

## Do's and Don'ts

- Do open on the data. Do keep one accent pair (crimson, green) and one marine link color.
- Do keep body copy on one size. Do use tabular figures for every price, percent, and count.
- Do give controls a 48px target, a visible focus ring, and a name that does not depend on color.
- Do respect `color-scheme`, forced colors, and reduced motion.
- Do not use a beige paper, a serif masthead, or a purple glow. Those read as a template, not as this record.
- Do not put kickers, numbered prefixes (`01`), or decorative chips above headings.
- Do not nest cards, add a second button beside a primary action, or invent a live indicator.
- Do not set type below 13px on the first screen, and do not add a monospace font for prices.
- Do not change a historical number to fit a layout.
