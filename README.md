# Aether

> **Home Concierge** — Your home, managed. Your mind, free.

Aether lifts the mental burden of remembering what needs to be done around your home, when, and how urgently. It's not a personal assistant or task manager — it's a knowledgeable concierge who knows the state of your home and advises when asked.

## Philosophy

- **Offload, don't add** — Reduces mental load, never creates more
- **Flexible, not strict** — Life happens. Soft deadlines, no nagging
- **Adaptive** — Learns your patterns, asks before adjusting intervals
- **Room-first thinking** — Matches how you experience your home
- **Classy gamification** — Satisfying completions, not cartoon rewards

## Features

### Core

- **80 chores** organized by room with smart intervals
- **Freshness scores** — Room health at a glance; stays green while you have plenty of time, decays only in the final stretch before a task is due
- **"I have X minutes"** — Get prioritized tasks that fit your time
- **Morning briefing** — ~15 min of high-impact suggestions
- **Checklists** — Scenarios like "Parents visiting" or "Sleepover"; create, edit, and delete them; add multiple chores at once; items sorted by due date so the most urgent always floats to the top; at-a-glance overdue count and estimated time on the list view
- **Rooms** — Add, rename, reorder, or pause a room (e.g. while remodeling) to freeze all of its chores until you unpause it
- **Categories** — Fully editable: add, rename, delete, reorder, and set whether each one pauses by default during vacation mode
- **Vacation mode** — Pause occupancy-driven chores while you're away, with a history of past trips; managed from Settings

### Smart

- **Priority auto-calculation** — Based on interval frequency
- **Streak tracking** — Gamified consistency
- **Duration estimation** — Learns accurate times from your feedback
- **Overdue tracking** — Nothing nags, but you can see what needs attention
- **Graceful new-chore handling** — Freshly added tasks start at 100% fresh and decay from their creation date, not from zero

## Home Assistant Add-on

The recommended way to run Aether is as a Home Assistant add-on — it runs on
your Pi alongside HA and is accessible anywhere via Nabu Casa.

1. In HA go to **Settings → Add-ons → Add-on Store → ⋮ → Repositories**
2. Add `https://github.com/b0kk3n/aether`
3. Install **Aether** and click **Start**
4. The **Aether** panel appears in the HA sidebar

Optionally install the Aether integration, for freshness sensors and a to-do list
of due chores in your dashboards and widgets. See [DOCS.md](DOCS.md).

## Local / Development Quick Start

```bash
# Install
pip install -e .

# Seed with initial data
aether seed

# Start the server
aether serve

# Open http://localhost:8080 on your phone
```

## CLI Commands

```bash
aether dashboard    # Home overview
aether briefing     # Morning briefing
aether quick 30     # "I have 30 minutes"
aether rooms        # List all rooms
aether overdue      # List overdue chores
aether done <id>    # Mark chore complete
aether checklists   # List checklists
aether checklist <id>  # View checklist
```

## API

All endpoints available at `/api`:

- `GET /api/v1/snapshot` — Rooms, freshness scores and due chores in one stable, read-only response
- `GET /api/dashboard` — Home overview
- `GET /api/dashboard/home?minutes=20` — Everything the Home screen shows
- `GET /api/dashboard/briefing` — Morning briefing
- `GET /api/dashboard/quick-clean?minutes=30` — Prioritized list
- `GET /api/rooms` — List rooms with freshness
- `GET /api/rooms/{id}/chores` — Chores for a room
- `POST /api/rooms` / `PUT /api/rooms/{id}` / `DELETE /api/rooms/{id}` — Create, update, or delete a room
- `POST /api/rooms/reorder` — Reorder rooms
- `POST /api/rooms/{id}/pause` / `POST /api/rooms/{id}/unpause` — Freeze or resume a room's chores
- `GET /api/chores` — List chores (optional `room_id` / `category_id` filters), including room details
- `POST /api/chores/{id}/complete` — Mark complete
- `POST /api/chores/{id}/undo` — Take back a completion from today
- `GET /api/categories` — List categories
- `POST /api/categories` / `PUT /api/categories/{id}` / `DELETE /api/categories/{id}` — Create, update, or delete a category (delete is blocked while any chore uses it)
- `POST /api/categories/reorder` — Reorder categories
- `GET /api/checklists` — List checklists with overdue count and estimated time
- `GET /api/checklists/{id}` — Checklist with live chore status, sorted by due date
- `POST /api/checklists` — Create checklist
- `PUT /api/checklists/{id}` — Update checklist name, description, or icon
- `POST /api/checklists/{id}/chores/bulk` — Add multiple chores to a checklist at once
- `DELETE /api/checklists/{id}` — Delete checklist
- `GET /api/vacation` — Current vacation status
- `POST /api/vacation/start` / `POST /api/vacation/end` — Start or end vacation mode
- `GET /api/vacation/history` — Past vacations
- `GET /api/settings` / `PUT /api/settings` — App-wide settings (currently: optional household name, used in the Home greeting)

## Tech Stack

- **Backend**: Python 3.11+ / FastAPI
- **Database**: SQLite
- **Frontend**: PWA (Progressive Web App)
- **CLI**: Click + Rich

## Project Structure

```text
aether/
├── api/           # FastAPI routes
├── core/
│   ├── models.py    # Data models
│   ├── database.py  # SQLite setup
│   └── services/    # Business logic
├── seed/          # Initial data
├── web/           # PWA frontend
└── cli.py         # Command-line interface
```

## License

MIT
