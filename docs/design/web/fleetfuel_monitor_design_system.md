---
name: "FleetFuel Monitor"
description: "Enterprise fleet fuel consumption monitoring design system built on a dark navy navigation rail, light slate operational workspace, and crisp Source Sans 3 typography."
---

## Overview

FleetFuel Monitor is an enterprise operational dashboard for multi-driver commercial fleet fuel monitoring ("Monitoring Konsumsi BBM Armada"). The interface is Corporate / Modern: calm, high-legibility, and precision-oriented so fleet managers can audit fuel receipts, odometer deltas, and efficiency anomalies at a glance without visual fatigue.

## Colors

A disciplined neutral foundation pairs a deep navy navigation sidebar (`#0F172A`) with a light slate operational workspace (`#F8FAFC`) and crisp white data cards (`#FFFFFF`). Semantic hues are reserved strictly for operational states: emerald for fuel efficiency targets, amber for anomalies requiring verification ("Perlu Cek"), and sky blue for interactive controls and active states.

```yaml
colors:
  sidebar-navy: "#0F172A"
  on-sidebar-navy: "#F8FAFC"
  sidebar-active: "#1E293B"
  sidebar-muted: "#94A3B8"
  workspace-slate: "#F8FAFC"
  emerald: "#059669"
  on-emerald: "#1C1C1C"
  emerald-container: "#D1FAE5"
  on-emerald-container: "#065F46"
  amber: "#B45309"
  on-amber: "#FFFFFF"
  amber-container: "#FEF3C7"
  on-amber-container: "#92400E"
  light:
    primary: "#0F172A"
    on-primary: "#FFFFFF"
    primary-container: "#1E293B"
    on-primary-container: "#F8FAFC"
    secondary: "#0284C7"
    on-secondary: "#131313"
    secondary-container: "#E0F2FE"
    on-secondary-container: "#0369A1"
    tertiary: "#059669"
    on-tertiary: "#1C1C1C"
    tertiary-container: "#D1FAE5"
    on-tertiary-container: "#065F46"
    error: "#DC2626"
    on-error: "#FFFFFF"
    error-container: "#FEE2E2"
    on-error-container: "#991B1B"
    surface: "#F8FAFC"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F1F5F9"
    surface-container: "#E2E8F0"
    surface-container-high: "#CBD5E1"
    on-surface: "#0F172A"
    on-surface-variant: "#475569"
    outline: "#64748B"
    outline-variant: "#E2E8F0"
```

## Typography

**Source Sans 3** is used across all headings, KPI figures, table cells, and controls for clean Indonesian and English legibility, high tabular-numeral clarity, and compact horizontal density. **Source Code Pro** is paired for vehicle license plates and odometer codes where fixed-width character alignment improves scannability.

```yaml
typography:
  headline-lg:
    fontFamily: "Source Sans 3"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Source Sans 3"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.2px
  headline-sm:
    fontFamily: "Source Sans 3"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Source Sans 3"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Source Sans 3"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Source Sans 3"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Source Sans 3"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Source Sans 3"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Source Sans 3"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

The application uses a persistent collapsible left navigation sidebar (`256px` expanded, `72px` collapsed on desktop; slide-over drawer on mobile) paired with a fluid main workspace (`#F8FAFC`) padded at `24px` (`32px` on wide viewports). Cards and tables sit on a strict `4px`/`8px` spacing grid with `16px`–`24px` internal padding and `16px` grid gutters.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is established primarily through **tonal surface contrast** and **low-contrast 1px outlines** (`#E2E8F0`) rather than heavy drop shadows. White cards (`#FFFFFF`) lift cleanly off the `#F8FAFC` slate workspace with subtle `1px` borders and minimal ambient shadow, while modal lightboxes use a crisp `#0F172A/60` scrim and elevated surface.

## Shapes

Interfaces use a disciplined, restrained corner radius scale suitable for enterprise data tools: `4px` for compact license-plate badges and table thumbnails, `8px` for buttons, inputs, and dropdowns, and `12px` for KPI cards, filter bars, and data table containers.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and functional. Sidebar collapse, hover states, and modal overlays animate `transform`, `opacity`, and `color` smoothly without layout thrashing.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Interface copy is written in clear, formal Indonesian operational terminology ("Monitoring Konsumsi BBM Armada", "Total Pengeluaran BBM", "Perlu Cek") with standard Indonesian numeric formatting: dot thousands separators and comma decimals (`Rp 18.450.000`, `1.845,0 Liter`, `11,8 km/L`), and 24-hour timestamps (`07 Des 2026, 08:42`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
