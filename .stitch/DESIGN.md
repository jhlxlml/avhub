---
name: AVHub Cinema OS
colors:
  surface: '#1a2023'
  surface-dim: '#111517'
  surface-bright: '#242b2f'
  surface-container-lowest: '#111517'
  surface-container-low: '#151a1d'
  surface-container: '#1a2023'
  surface-container-high: '#20272b'
  surface-container-highest: '#242b2f'
  on-surface: '#edf1ee'
  on-surface-variant: '#a7b1ad'
  inverse-surface: '#f5f7f4'
  inverse-on-surface: '#24312b'
  outline: '#7e8b85'
  outline-variant: '#2d373c'
  surface-tint: '#bfd3b7'
  primary: '#bfd3b7'
  on-primary: '#203026'
  primary-container: '#26342b'
  on-primary-container: '#bfd3b7'
  inverse-primary: '#567650'
  secondary: '#a4c6b6'
  on-secondary: '#172620'
  secondary-container: '#22302a'
  on-secondary-container: '#a4c6b6'
  error: '#e8aaa4'
  on-error: '#2c1412'
  error-container: '#3b1f1d'
  on-error-container: '#e8aaa4'
  background: '#111517'
  on-background: '#edf1ee'
  surface-variant: '#242b2f'
typography:
  display-lg:
    fontFamily: Segoe UI Variable
    fontSize: 34px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.025em
  headline-md:
    fontFamily: Segoe UI Variable
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.015em
  body-base:
    fontFamily: Segoe UI Variable
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
    letterSpacing: '0'
  body-bold:
    fontFamily: Segoe UI Variable
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 22px
    letterSpacing: '0'
  label-caps:
    fontFamily: Segoe UI Variable
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.04em
  mono-meta:
    fontFamily: Cascadia Mono
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 18px
    letterSpacing: '0'
rounded:
  sm: 9px
  DEFAULT: 12px
  md: 12px
  lg: 20px
  full: 9999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  gutter: 16px
  margin-mobile: 18px
  margin-desktop: 42px
---

# Design System: AVHub Cinema OS

## 1. Visual Theme & Atmosphere
A quiet, film-led desktop cinema interface calibrated for daily local media curation and lossless playback. Built around a restrained "Daily App Balanced" density (5/10), asymmetric artwork-first hero compositions, and crisp spring-physics micro-interactions.

Both themes avoid sterile pure black and harsh oversaturated neons. Dark mode ("Graphite Night") uses deep slate-charcoal neutrals so cinema posters and stills carry the color; light mode ("Warm Paper") pairs an alabaster canvas with pure elevated white cards and muted botanical sage accents.

## 2. Color Palette & Roles
### Primary Foundation
- **Graphite Obsidian** (`#111517`) — Dark mode primary canvas (never `#000000`)
- **Deep Slate Rail** (`#151a1d`) — Dark mode navigation sidebar
- **Charcoal Surface** (`#1a2023`) — Dark mode cards and panels
- **Elevated Slate** (`#242b2f`) — Dark mode popovers, modals, floating docks
- **Alabaster Canvas** (`#f5f7f4`) — Light mode primary canvas
- **Mist Sage Rail** (`#eef1ec`) — Light mode navigation sidebar
- **Pure Paper Card** (`#ffffff`) — Light mode elevated cards and panels

### Accent & Interactive
- **Soft Sage** (`#bfd3b7` dark / `#567650` light) — Single calibrated accent (saturation < 35%) for primary CTAs, active navigation indicators, toggles, and focus rings
- **Deep Forest Ink** (`#203026` dark / `#ffffff` light) — High-contrast text on primary accent fills

### Typography & Text Hierarchy
- **Mist Chalk** (`#edf1ee` dark / `#24312b` light) — Primary display and body ink
- **Slate Moss** (`#a7b1ad` dark / `#59695f` light) — Secondary descriptions and labels
- **Quiet Stone** (`#7e8b85` dark / `#6f7e75` light) — Tertiary metadata and timestamps

### Functional States
- **Muted Seafoam** (`#a4c6b6` dark / `#47725e` light) — Online, matched, exact-hit, and success states
- **Warm Terracotta** (`#e8aaa4` dark / `#a4534d` light) — Destructive actions, errors, permanent delete warnings
- **Warm Amber** (`#d9caa7` dark / `#826c43` light) — Ratings, pending review, and missing file states

## 3. Typography Rules
- **Display & Headings:** `Segoe UI Variable` / `Microsoft YaHei UI` — Tight tracking (`-0.025em` on H1, `-0.015em` on H2), hierarchy driven by weight and ink contrast rather than oversized type.
- **Body:** `14px / 1.6` relaxed leading, `65ch` maximum measure on overviews and descriptions.
- **Technical & High-Density Numerals:** `Cascadia Mono` / `ui-monospace` with `font-variant-numeric: tabular-nums` on durations, resolutions, file sizes, pagination counters, and catalog codes.
- **Banned:** Generic serif fonts in UI chrome, oversaturated gradient headlines.

## 4. Component Stylings
- **Buttons:** Flat hairline-bordered controls (`9px` radius), tactile `scale(0.975)` active press feedback, zero neon outer glows.
- **Cards:** Clean media-first posters (`12px` radius) with subtle tinted hover elevation, horizontal bottom-left quick actions, and crisp metadata pills. High-density tables and lists use hairline dividers rather than nested cards.
- **Floating Docks:** Frosted glass capsules (`backdrop-filter: blur(18px) saturate(150%)`) with subtle accent-tinted hairline borders and background-tinted shadows for bulk selection, playback status, and hover-reveal pagination.
- **Inputs & Toggles:** Labels above inputs, native checkboxes upgraded to smooth sliding toggle switches in settings and directory permissions, accent focus rings.
- **Loaders:** Layout-matched skeleton shimmer grids rather than generic spinners.

## 5. Layout Principles
- **Shell:** Collapsible left navigation rail (`228px` expanded / `74px` collapsed, viewport-adaptive vertical rhythm) + fluid workspace with contextual single search bar.
- **Responsive Collapse:** Sidebar auto-collapses with centered `20px` group dividers below `1050px`; resolution bar switches from expanded pills to compact select below `1180px`; multi-column forms and grids collapse cleanly to single column on narrow viewports with zero horizontal overflow.
- **Bottom-Anchored Pagination:** Pages with pagination anchor to the viewport bottom and float cleanly on bottom-edge hover (`88px` hot-zone) when browsing mid-page.

## 6. Motion & Interaction
- **Spring Curve:** `cubic-bezier(0.22, 1, 0.36, 1)` across `150ms` (fast), `230ms` (normal), and `380ms` (slow) transitions.
- **GPU-Only Transforms:** Animate strictly via `transform` and `opacity`; respect `prefers-reduced-motion` and `[data-reduced="true"]`.
- **Staggered Entrance:** First-fold poster cards cascade smoothly with subtle `18ms` step delays.

## 7. Anti-Patterns (Banned)
- No pure `#000000` backgrounds
- No purple/blue AI neon glows or oversaturated accents
- No redundant disclaimer banners or filler UI text
- No overlapping elements or uncalibrated light-mode muddy cards
- No emojis in UI chrome
