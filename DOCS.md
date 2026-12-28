# Aether

Home Concierge – your home, managed. Your mind, free.

Aether tracks household chores by room, suggests what to do based on how long
you have, and keeps freshness scores so nothing gets forgotten.

## Setup

1. Install the add-on and start it.
2. Open the **Aether** sidebar panel that appears in Home Assistant.
3. Aether is accessible from anywhere you can reach Home Assistant, including
   via Nabu Casa remote access.

## Aether in Home Assistant dashboards and widgets

The add-on is the app. A separate integration brings its data into Home
Assistant, for dashboards, widgets and automations.

### Install the integration

With [HACS](https://hacs.xyz):

1. In HACS, open the menu (⋮), choose **Custom repositories**, and add
   `https://github.com/b0kk3n/aether` with type **Integration**.
2. Download **Aether** and restart Home Assistant.
3. Go to **Settings → Devices & services → Add integration** and pick
   **Aether**. The address is filled in for you.

Without HACS, copy the `custom_components/aether` folder from the repository to
`/config/custom_components/aether`, restart Home Assistant, and do step 3.

If the address isn't found, use the host name shown on the add-on's page, with
port 8099.

### What you get

Everything updates once a minute, and right after you tick a chore in Home
Assistant.

| Entity | What it shows |
|---|---|
| `sensor.aether_home_freshness` | Freshness of the whole home, in % |
| `sensor.aether_<room>_freshness` | Freshness of one room, with its overdue count as an attribute |
| `sensor.aether_overdue_chores` | Number of overdue chores |
| `sensor.aether_chores_due_today` | Chores due today that aren't overdue yet |
| `sensor.aether_chores_due_soon` | Chores due in the next 3 days, today included |
| `sensor.aether_time_needed_today` | Minutes for everything overdue or due today |
| `todo.aether_due_chores` | To-do list of everything overdue or due today |

Ticking a chore in the to-do list completes it in Aether. Paused rooms are left
out of the counts and the list.

**Actions**:
- `aether.complete_chore` — mark a chore complete by ID
- `aether.what_now` — get suggestions for available time (fires an `aether_what_now` event)

## Configuration

| Option | Default | Description |
|---|---|---|
| `log_level` | `info` | Logging verbosity: `debug`, `info`, `warning`, `error` |

## Data persistence

Aether stores its database at `/data/aether.db` inside the add-on container,
which is mapped to persistent storage by the HA supervisor. Your data survives
add-on restarts and updates.

## Notes

- Voice (Whisper) and Google Calendar integrations are not available in the
  add-on — they require optional dependencies that are not Pi-compatible.
- The PWA "Add to Home Screen" feature works but the saved shortcut may stop
  working after an add-on restart, because HA's ingress token changes. Use the
  HA sidebar panel as the primary access point instead.
