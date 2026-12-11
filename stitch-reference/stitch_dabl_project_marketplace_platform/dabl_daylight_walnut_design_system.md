---
name: "DBL — Daylight Walnut"
description: "Architectural editorial design system combining warm ivory plaster, natural linen, soft charcoal, and rich walnut wood accents."
---

## Overview

DBL is a free project marketplace connecting emerging talent with businesses that need digital projects completed. Its visual identity—**Daylight Walnut**—blends the calm precision of a contemporary architectural design studio with the clarity of a modern technology platform. The experience is predominantly light, spacious, and editorial, using generous whitespace, confident typography, and authentic walnut wood textures as deliberate architectural features rather than heavy decoration.

## Colors

The palette is anchored in sunlit architectural materials: **Warm Ivory** (`#F5F2EC`) and **Natural Linen** (`#EBE5DA`) form the light, breathable canvas, while **Soft Charcoal** (`#25221E`) provides crisp editorial contrast. **Walnut Accent** (`#765239`) serves as the primary interactive color, complemented by **Natural Walnut** (`#A47750`), **Champagne** (`#C6A77F`), and **Muted Sage** (`#89917C`) for restrained status and category accents. **Borders** (`#DED7CC`) define clean geometric structure without visual weight.

```yaml
colors:
  warm-ivory: "#F5F2EC"
  natural-linen: "#EBE5DA"
  soft-charcoal: "#25221E"
  walnut-accent: "#765239"
  natural-walnut: "#A47750"
  champagne: "#C6A77F"
  muted-sage: "#89917C"
  secondary-text: "#777168"
  border-sand: "#DED7CC"
  sage-tint: "#ECF4DB"
  sage-deep: "#424938"
  walnut-tint: "#FFEDE4"
  walnut-deep: "#472914"
  light:
    primary: "#765239"
    on-primary: "#FFFFFF"
    primary-container: "#FFEDE4"
    on-primary-container: "#2E1503"
    secondary: "#59614E"
    on-secondary: "#FFFFFF"
    secondary-container: "#ECF4DB"
    on-secondary-container: "#171E0F"
    surface: "#F5F2EC"
    surface-container-low: "#FAF8F4"
    surface-container: "#EBE5DA"
    surface-container-high: "#E4DDD0"
    on-surface: "#25221E"
    on-surface-variant: "#635E55"
    outline: "#DED7CC"
    outline-variant: "#CDC5BB"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
  dark:
    primary: "#C2CEDB"
    on-primary: "#12161C"
    primary-container: "#262D38"
    on-primary-container: "#E3EAF2"
    secondary: "#9FB3AC"
    on-secondary: "#121A17"
    secondary-container: "#222E2A"
    on-secondary-container: "#D6E5DF"
    surface: "#111317"
    surface-container-low: "#181B20"
    surface-container: "#21252C"
    surface-container-high: "#2A3038"
    on-surface: "#ECEFF4"
    on-surface-variant: "#9BA5B4"
    outline: "#2E343E"
    outline-variant: "#3E4654"
    error: "#FFB4AB"
    on-error: "#690005"
```

## Typography

DBL pairs **Manrope** for geometric, architectural headlines and display statements with **Instrument Sans** for clean, legible body copy and interface controls. **Spline Sans Mono** is reserved for tabular metrics, hours, and structured metadata. Every display and headline level above `32px` includes a `-mobile` counterpart.

```yaml
typography:
  display-lg:
    fontFamily: "Manrope"
    fontSize: 64px
    fontWeight: 700
    lineHeight: 70px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Manrope"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.35px
  display-md:
    fontFamily: "Manrope"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 54px
    letterSpacing: -0.5px
  display-md-mobile:
    fontFamily: "Manrope"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Manrope"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.35px
  headline-lg-mobile:
    fontFamily: "Manrope"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.15px
  headline-md:
    fontFamily: "Manrope"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Manrope"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0.05px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0.15px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0.15px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0.2px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0.2px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.3px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.85px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.75px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.4px
```

## Layout & Spacing

The desktop layout uses a **12-column Fixed-Max-Width Grid** (`max-w-[1280px]`) with generous horizontal page margins and open vertical rhythm. Sections alternate between Warm Ivory (`#F5F2EC`) and Natural Linen (`#EBE5DA`) separated by subtle organic SVG wave transitions or crisp `1px` architectural hairlines (`#DED7CC`). All spacing steps follow an `8px` base unit.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section-sm: 64px
  section-lg: 96px
  page-margin: 48px
```

## Elevation & Depth

Hierarchy relies on **tonal surface shifts** and **low-contrast hairline borders** (`1px solid #DED7CC`) rather than heavy drop shadows. Interactive surfaces step subtly from Warm Ivory (`surface`) to `surface-container-low` (`#FAF8F4`) or Natural Linen (`surface-container`), keeping the interface flat, architectural, and free of generic SaaS card shadows.

## Shapes

Shapes are crisp and architectural. Buttons, inputs, and project rows use understated corners (`4px` to `8px`), avoiding excessive pill or over-rounded card treatments. Photographic frames use clean `8px` or `12px` radii.

```yaml
rounded:
  none: 0px
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 12px
  full: 9999px
```

## Motion & Micro-interaction

Motion is calm, tactile, and restrained. Hover transitions on buttons, links, and project rows shift background tone or border contrast smoothly within `180ms`, without bouncy springs, floating elements, or layout-shifting animations.

```yaml
motion:
  state-change:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

DBL speaks with the clarity of a design studio: direct, grounded, and free of buzzwords. Headlines use sentence case with crisp punctuation (e.g., "Real projects. Real experience."). Action buttons use specific verb phrases ("Explore Projects", "Post a Project", "Join as Talent"). Project listings present real, scannable facts—deliverables, hours, difficulty, and status—without marketing filler.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
