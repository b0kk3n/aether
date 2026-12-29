# Changelog

## 1.0.1

### The font loads in Home Assistant, and the API is closed to other websites

- Fixed: opened through Home Assistant, the app's own font and icon didn't load, so it showed in your device's font instead
- Websites you visit can no longer read or change Aether's data through your browser. Home Assistant and the app itself work as before

## 1.0.0

### The new look, everywhere

- Lists, Settings and all forms now have the same layout as Home and Rooms
- Lists show what to do now, what's coming up and what can wait. Ticking works as on Home, so you can undo and swipe there too
- Settings are easier to scan: chores are grouped by room, and tapping a chore or category opens it
- On a computer or tablet in landscape, the menu sits on the left and Home uses two columns. Forms open as a dialog, and Escape closes them
- Aether has an app icon, on your home screen and in the Home Assistant add-on store
- Rooms, categories and lists no longer have an icon to pick, since nothing shows them anymore
- Deleting a list asks in the app itself instead of through a browser message
- Removed code that was no longer used

## 0.9.0

### New look, and ticking off room by room

- Home and Rooms are redesigned: large light type and thin lines on warm neutrals, with a light and a dark version that follow your phone's setting. Lists, Settings and the forms take over the new colors and type. Their layout follows in 1.0
- New on Home: Room by room. Tap Vacuum, Tidy up or Mop, then tap each room you've done. Every tap is saved right away and nothing pops up in between. The mop list shows which rooms were vacuumed today
- Tap again to undo, on the same day. The due date and streak go back to what they were
- Edit a category in Settings to add it to Room by room, or to take it off
- Home suggests jobs that fit the time you have: tap the minutes to change it. Jobs over an hour get their own spot, for when you have an afternoon
- Suggestions now weigh how late a job is against how often it's done, and skip paused rooms and anything done today
- Every chore has a circle to tick, so it also works with a mouse. Swiping still works. Tap a chore's name to edit it
- Fixed: a tick that couldn't be saved looked saved. It now goes back and tells you. Other failed saves show a message too
- Fixed: refreshing the page always went back to Home. It now stays where you were

## 0.8.0

### Your data in Home Assistant

- The Home Assistant integration is rebuilt. You now get freshness for the whole home and for every room, overdue chores, chores due today, chores due soon, and the time needed today. Home Assistant keeps long-term statistics for all of them, so dashboards can show trends from now on
- New to-do list, `todo.aether_due_chores`, with everything overdue or due today. Ticking a chore there completes it in Aether. It works in the to-do card and in the to-do widgets of the iPhone and Android apps
- Setup happens in Home Assistant's own screens and finds the add-on by itself. An existing `aether:` block in `configuration.yaml` is taken over automatically
- The integration moved to `custom_components/` in the repository, so it can be installed and updated through HACS
- New read-only endpoint `GET /api/v1/snapshot` with rooms, scores and due chores in one response. Its format is stable
- Fixed: overdue counts ran 1 to 2 hours behind in the Netherlands, because they compared local time with UTC
- Fixed: sensors showed 0 when Aether couldn't be reached. They now show as unavailable
- Fixed: the setup guide gave a host name that doesn't exist, and left out a step, so the sensors never appeared
- Removed the unused Fly.io files

## 0.7.1

### Fix: due dates inflated after vacation/room pause

Completing a chore that had been through vacation mode or a room pause kept the paused days on every later cycle, so e.g. a 30-day chore could show "due in 35 days" right after completion. Completion now starts a clean cycle. If a vacation or room pause is still running when you complete a chore, only pause time after that completion counts. Chores already affected correct themselves on their next completion.

## 0.7.0

### Home & style refresh

- Home dashboard gets a focal point: an overall home-freshness ring up top, using data that was already computed but never surfaced
- "Suggested" is now your top 3 most urgent chores (not always capped at ~15 minutes) - a genuinely different feature from "I have...", not a near-duplicate of it
- "I have time" renamed to "I have..." to read more naturally with the 15/30/60-minute buttons beneath it
- The greeting is smaller and has some personality: it varies with how caught-up the home is (light/celebratory copy on quiet days, the plain time-of-day greeting on busy ones - never nagging), and you can optionally set your name in Settings (Personalize) to have it used directly ("Good evening, Judith.")
- Settings reordered: Personalize and Manage now come before Vacation mode
- Type system refined to three tiers: the display serif is now reserved for true page-level moments (greeting, view headers, modal titles); checklist card titles and room names get their own distinct card-title font instead of the serif; everything else stays on the plain body font
- Room name font fixed - was incorrectly using the serif display font, now uses the new card-title tier
- Freshness bars and status dots lost their glow effect in favor of flat fills, better matching the rest of the design

## 0.6.1

### Fix: startup crash on existing installations

0.6.0 crashed on boot for any existing (non-fresh) database with
`sqlite3.OperationalError: no such column: category_id`. An index on the
new `category_id` column was created too early (during `init_db()`,
before the migration that adds the column to existing databases), so
existing installs never got the chance to migrate - the app crash-looped
before reaching that code. Fixed by creating the index inside the
migration step instead, after the column is guaranteed to exist. No data
loss; existing rooms/chores/checklists are unaffected once updated.

## 0.6.0

### Settings tab, editable categories, room pause

- New **Settings** tab: vacation mode controls + history, category management, and a browsable list of all chores (including house-wide ones not yet due, previously only reachable by stumbling into them via a checklist)
- **Categories** are now user-editable instead of a fixed set: add, rename, delete, and reorder them, and set whether each one pauses by default during vacation mode (was previously hardcoded in code)
- **Room pause** — pause an individual room (e.g. while remodeling) to freeze all of its chores' countdowns regardless of category, independent of vacation mode; unpausing shifts due dates forward by the paused length
- Rooms can now be added, renamed, re-iconed, reordered, and deleted from the app — the API already supported this, but there was no UI for it
- Checklists: adding chores is now multi-select instead of one at a time
- Vacation mode moved off the Home dashboard: replaced by a small status chip, with the actual start/end controls and a new history view living in Settings
- Home dashboard decluttered: the "N things worth ~M minutes" line merged into the "Suggested" section header instead of duplicating it, and "Rooms needing attention" was removed (the Rooms tab's per-room freshness bar already covers this)
- Visual refresh: a display serif font for headings, room/category/checklist icons switched from emoji to a consistent line-icon set (existing emoji data still renders), and refined freshness bar/status-dot styling
- Fixed: seeded room-specific chores were being created as house-wide due to a bug in the seeder; `GET /chores` now returns room details even when a filter is applied
- Fixed: `aether --version` reported a stale `0.3.0` regardless of the actual package version

## 0.5.0

### Vacation mode

- Pause chore countdowns while you're away: occupancy-driven chores (vacuum, mop, dust, declutter, clean, wash, wipe) stop accruing overdue time by default; maintenance chores keep ticking since that decay happens regardless of occupancy
- Per-chore override to force-pause or force-exclude a chore regardless of its category default
- Manual start/end from a new Home view banner, or via `aether vacation start/end/status`
- Ending vacation shifts eligible chores' due dates forward by exactly the trip length, resuming the countdown where it left off

## 0.4.2

### Checklist time-to-complete and smarter check questions

- Checklist now shows time to complete (remaining chores only) instead of total time
- Duration check question asked every 3rd completion instead of every 2nd
- Interval check question only triggers when completion is 50%+ or 7+ days off schedule
- Fixed duplicate modal bug causing 'No' responses to not always save

## 0.4.1

- Fix checklist edit button (JSON in onclick attribute broke the HTML parser; now uses a module-level reference)
- Tune freshness decay threshold from 75% to 50% — rooms felt too positive; a task due tomorrow now correctly shows urgency while long-interval tasks with plenty of time remaining still read as 100%

## 0.4.0

### Checklist improvements
- Edit checklist name, description, and icon directly from the detail view
- Delete checklists with a single tap (with confirmation)
- Checklist items now sorted by due date ascending — most urgent tasks always appear first, regardless of completion status
- Checklist list cards now show overdue count and total estimated time at a glance

### Freshness scoring overhaul
- Freshness stays at 100% for the first 75% of an interval, then decays linearly to 0% over the final 25% — a task due in 84 days on a 90-day interval now correctly reads as fully fresh
- Removed the 50% artificial floor that was propping up scores for tasks due within 3 days, which masked urgency rather than showing it
- Newly added chores start at 100% fresh and decay from their creation date instead of being immediately overdue; all SQL queries updated consistently with `COALESCE(last_completed_at, created_at)`

## 0.3.1

- Fix `ModuleNotFoundError: No module named 'aether.core.engine'` crash on startup
- Remove stale `aether.web` module import from `app.py`; path resolution now uses env vars set in Dockerfile
- Restore missing custom component files (`__init__.py`, `sensor.py`, `manifest.json`)
- Simplify HA services to the two that have real API backing (`complete_chore`, `what_now`)
- Sensors now use `/api/dashboard` for overdue and chores-due-soon counts

## 0.3.0

- Initial Home Assistant add-on release
- Ingress support for access via Nabu Casa remote
- Persistent SQLite storage at `/data/aether.db`
- ARM-compatible build (aarch64 + armv7) for Raspberry Pi
