---
name: "Catat BBM Fleet Log"
description: "High-contrast, field-ready Android mobile design system for fleet driver fuel consumption logging."
---

## Overview

Catat BBM is a utility-first Android mobile application built for commercial fleet drivers logging fuel refills in bright outdoor or cab-lit conditions. The visual direction pairs a crisp off-white canvas with deep navy headers and high-contrast emerald actions so every field, calculation, and photo upload state scans in a single glance.

## Colors

The palette anchors on a crisp off-white canvas (`#F8FAFC`), deep navy structural headers (`#0F172A`), and emerald green primary actions (`#059669` brand accent, `#047857` accessible button fill for crisp white text contrast). Read-only auto-filled fields use a cool slate-gray fill (`#E2E8F0`) to clearly distinguish locked system data from active driver inputs.

```yaml
colors:
  emerald-brand: "#059669"
  navy-header: "#0F172A"
  on-navy-header: "#F8FAFC"
  navy-badge: "#1E293B"
  on-navy-badge: "#E2E8F0"
  locked-surface: "#E2E8F0"
  on-locked-surface: "#334155"
  emerald-tint: "#ECFDF5"
  on-emerald-tint: "#065F46"
  emerald-border: "#A7F3D0"
  amber-tint: "#FEF3C7"
  on-amber-tint: "#92400E"
  amber-border: "#FCD34D"
  light:
    primary: "#047857"
    on-primary: "#FFFFFF"
    primary-container: "#ECFDF5"
    on-primary-container: "#065F46"
    secondary: "#0F172A"
    on-secondary: "#FFFFFF"
    secondary-container: "#E2E8F0"
    on-secondary-container: "#1E293B"
    error: "#DC2626"
    on-error: "#FFFFFF"
    background: "#F8FAFC"
    on-background: "#0F172A"
    surface: "#F8FAFC"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F1F5F9"
    surface-container: "#E2E8F0"
    on-surface: "#0F172A"
    on-surface-variant: "#475569"
    outline: "#64748B"
    outline-variant: "#CBD5E1"
  dark:
    primary: "#34D399"
    on-primary: "#022C22"
    primary-container: "#064E3B"
    on-primary-container: "#A7F3D0"
    secondary: "#94A3B8"
    on-secondary: "#0F172A"
    secondary-container: "#1E293B"
    on-secondary-container: "#E2E8F0"
    error: "#F87171"
    on-error: "#450A0A"
    background: "#0F172A"
    on-background: "#F8FAFC"
    surface: "#0F172A"
    surface-container-lowest: "#1E293B"
    surface-container-low: "#1E293B"
    surface-container: "#334155"
    on-surface: "#F8FAFC"
    on-surface-variant: "#CBD5E1"
    outline: "#94A3B8"
    outline-variant: "#334155"
```

## Typography

**Source Sans 3** handles all display, heading, label, and body copy for clean legibility at arm's length inside a vehicle cab, paired with **Source Code Pro** for license plates, odometer readings, and currency figures where tabular alignment matters.

```yaml
typography:
  headline-lg:
    fontFamily: "Source Sans 3"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Source Sans 3"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Source Sans 3"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-md:
    fontFamily: "Source Sans 3"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Source Sans 3"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Source Sans 3"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Source Sans 3"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Source Sans 3"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
```

## Layout & Spacing

A single-column 390px mobile-first layout with 16px horizontal page gutters and 16px vertical spacing between form sections. Two-column grids (`grid-cols-2`, 12px gap) pair related numeric fields such as Odometer Start/End and Liters/Total Cost.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  page-margin: 16px
```

## Elevation & Depth

Cards sit on `#FFFFFF` (`surface-container-lowest`) over the `#F8FAFC` canvas, separated by crisp `1px` `outline-variant` borders and minimal ambient shadow (`0 1px 2px rgba(15, 23, 42, 0.05)`) rather than heavy drop shadows. Sticky bottom actions and navigation use a subtle top border and clean solid background.

## Shapes

Practical, sturdy Android rounding: `12px` (`md`) for form cards and photo upload cards, `8px` (`DEFAULT`) for input fields and action buttons, and `9999px` (`full`) for vehicle pills, status badges, and live calculation banners.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Fast, deterministic state feedback with zero decorative animation. Button presses and tab switches respond in 100ms using `ease-out`, and focus rings appear immediately for confident touch and keyboard navigation.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

Direct, operational Indonesian suited for fleet drivers. Labels are concise noun phrases ("KM Awal (Otomatis)", "Jumlah Liter"), action buttons start with clear verbs ("Simpan Data Pengisian", "Kamera", "Pilih File"), and numbers follow Indonesian locale formatting (`45.210 km`, `32,15`, `Rp 321.500`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
