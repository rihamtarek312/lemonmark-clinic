# Design system

The aim is calm, clinical and trustworthy. Surfaces are flat with hairline borders: no gradients, no decorative illustrations, no oversized rounded cards.

## Tokens
Defined in `apps/web/src/app/globals.css` (`@theme`) and `apps/mobile/src/theme.ts`.

| Token | Value | Use |
|---|---|---|
| primary | #183E38 (tenant-overridable `--brand-primary`) | Primary actions, active nav, ticket numbers |
| secondary | #789B8C (`--brand-secondary`) | Focus ring, hover borders |
| soft | #E6EEE9 | Selected states, positive badges |
| canvas | #F8F7F4 | App background |
| surface | #FFFFFF | Panels, inputs |
| ink | #202B29 | Body text |
| muted / subtle | #5F6B68 / #8A9592 | Secondary text / placeholders |
| line / line-strong | #E4E2DC / #D3D0C8 | Dividers / input borders |
| danger, warning | #A8402F, #8A5A12 (+ soft backgrounds) | Cancel, no-show, paused, delay |

Radius: 4 / 6 / 8 px. Spacing uses the 4 px grid.

## Type
- Arabic: IBM Plex Sans Arabic. English: Inter. Both are self-hosted (`@fontsource`, `@expo-google-fonts`), so there are no third-party font requests.
- Weights 400, 500 and 600. Body text is 14–15 px; page titles are 18–22 px.
- `tabular-nums` is used for times, tickets and counts.

## Direction and numerals
- `<html dir>` is set from the locale segment. The layout uses logical properties (`ms-`, `ps-`, `start-`, `border-e`). Directional icons are mirrored (`rtl:rotate-180`).
- Mixed-script content (names, phones, references) uses `dir="auto"` or `dir="ltr"`.
- Numbers, dates and currency go through `Intl` (`ar-EG` / `en-GB`), timezone Africa/Cairo.
- Mobile: `I18nManager.forceRTL`, with a reload when the language changes.

## Components (`apps/web/src/components/ui`)
Button (primary/secondary/ghost/soft/danger/link · sm/md/lg/icon · loading), Input, Select, Field (label + hint + error with `role=alert`), Badge (tones), Panel/PanelHeader, Table/Th/Td, Stat, EmptyState, Skeleton, ErrorNote (with retry), Dialog (Radix; centred or side sheet).

These follow shadcn/ui conventions (cva variants, `cn()` merging) and are written in the repo, so they carry no visual defaults from a template.

## States
Every data view has a loading skeleton, an empty state, an error state with retry, and a busy state on actions. Destructive actions confirm in a dialog.

## Accessibility
- Visible focus ring, labelled inputs, `aria-current` on nav, `role=radiogroup` on slot and date pickers.
- `aria-live` on the now-serving number.
- Reduced-motion respected.
- Touch targets ≥ 44 px on mobile.
