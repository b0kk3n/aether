# Aether Design System

Shared visual and interaction conventions for the Aether umbrella — currently
the chore manager (`aether/`) and Aether Pantry (`aether_pantry/`). Both are
separate add-ons with separate codebases, separate data, and no runtime
coupling. This document is the only thing that ties them together: each
app's CSS/JS is hand-authored to follow it independently. There is no shared
package, no `@import`, no build-time dependency between the two — if this
doc changes, each app's stylesheet is updated by hand to match.

## The look

Used by Aether since 0.9.0 and by Aether Pantry since 0.3.0.

European and quiet: large light type and thin lines on warm neutrals.

**Colors.** Dark follows the phone's own setting (`prefers-color-scheme`).

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#E9E3DB` | `#1E1713` | Background |
| `--tile` | `#F3EEE7` | `#2B211B` | Room tiles, form fields |
| `--ink` | `#2A201A` | `#EFE7DC` | Text, lines around controls, selected state |
| `--on-ink` | `#F3EEE7` | `#1E1713` | Text on an ink background |
| `--muted` | `#6B5C50` | `#B3A294` | Secondary text |
| `--line` | `#CBBFB2` | `#44362D` | Hairlines |
| `--late` | `#97391F` | `#E79A78` | Late chores, products that are out, and destructive buttons |

- Rust (`--late`) is the only accent. No green for "good": good is quiet.
- No swatches or color fills as decoration, no cards, no shadows, square corners.

**Type.** Jost, bundled as `static/fonts/jost.woff2` (SIL Open Font License), so
nothing is fetched from the internet. `h1` 38px and `h2` 22px, both weight 300.
Body 18px, secondary 15px. Weight 500 only for the active tab in the bottom bar.

**Pieces.**

- **Row**: a chore between two hairlines. The circle ticks it off, the text opens
  the editor, a swipe to the right also ticks. A done row stays where it is and
  reads "Done, tap to undo".
- **Status strip** (Pantry): In, Low and Out in one bordered strip. In stock gets a
  light fill, low is filled with ink and out with rust, so a long list shows at a
  glance what needs attention.
- **Tile** (Aether): a room, when ticking off room by room. Done means an ink outline and a
  check, never a fill.
- **Gauge** (Aether): name, percentage and a thin line for freshness.
- **Tabs** (Aether): one bordered strip, the open one filled with ink.
- **Text button**: an underlined word, for actions that belong to the page.
- **Notice**: a message at the bottom when something couldn't be saved.

- **Link row**: a row that opens a screen or a form, with a small chevron.
- **Sheet**: forms and questions slide up from the bottom. From 900px wide they
  are a dialog in the middle.

**Wide screens.** From 900px the menu moves to the left and the first screen gets two
columns.

**App icon.** An A (Aether) or a P (Pantry) above a freshness line, on ink. Files in
`static/icons/`, and `icon.png` next to each `config.yaml` for the Home Assistant
add-on store.

**Behavior.**

- Icons only where a word doesn't fit. The menu is text. Rooms, categories and
  lists no longer show an icon. Their stored `icon` value is kept but unused.
- Ticking and undoing are optimistic: the change shows at once, is saved in the
  background, and goes back with a notice if saving fails. Lists keep their order
  until the screen is opened again. All other writes reload the screen. In Pantry this
  also goes for the status strip, and adding to the grocery list puts the new line at
  the end without a reload.
- The open screen is in the URL and, for ten minutes, in `sessionStorage`, because
  Home Assistant drops the URL's `#` part on refresh.
- Dates count calendar days: "2 days late", "Due today", "Tomorrow", "In 3 days".

## Purpose & Scope

Keep the two apps feeling like one family without solving the same design
decision twice, while keeping them fully independent to build, deploy, and
evolve separately.

## Spacing Scale

`--space-xs: 4px`, `--space-sm: 8px`, `--space-md: 16px`, `--space-lg: 24px`,
`--space-xl: 32px`, `--space-2xl: 48px`.

## Interaction Conventions

- Hash-based view routing (`#view` or `#view/id`) with manual
  `history.pushState`/`popstate` — no router library, no build step.
- Tap targets sized for mobile, around 44px.

## Ingress & API Conventions

- Each app is a separate HA add-on; each injects its own
  `window.AETHER_*_BASE` server-side in `serve_root()` (chores:
  `AETHER_BASE`; pantry: `AETHER_PANTRY_BASE`), read by the frontend to
  build `API_BASE`, with a `location.pathname`-derived fallback for when
  `X-Ingress-Path` isn't forwarded.
- `IngressMiddleware` (Starlette `BaseHTTPMiddleware`) propagates
  `X-Ingress-Path` into ASGI `root_path` — copied verbatim between apps,
  since getting this wrong breaks the add-on specifically when accessed
  through HA (not when curled directly), which makes it easy to miss.
- `api()` fetch wrapper contract: JSON in/out, throws on non-2xx using the
  response body's `detail` field when present, returns `null` for 204.

## PWA / Manifest Conventions

Each app serves its own `static/manifest.json`, dynamically patched at
request time so `start_url`/icon paths respect the current ingress prefix
(the manifest route is registered before the static file mount so it wins).
Standalone display, portrait-primary, `background_color`/`theme_color` matching
the light `--bg`.
