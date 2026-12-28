/**
 * Aether - Home Concierge
 * Main application JavaScript
 */

// When served via HA ingress, window.AETHER_BASE is injected server-side.
// Fallback: derive the base from the current page URL (works when
// X-Ingress-Path is not forwarded — the browser URL already contains the
// ingress prefix, e.g. /api/hassio_ingress/TOKEN/).
const API_BASE = (window.AETHER_BASE != null && window.AETHER_BASE !== '')
    ? window.AETHER_BASE + '/api'
    : window.location.pathname.replace(/\/+$/, '') + '/api';

const ICON_SVGS = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"></path></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"></polyline></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>',
  chevronRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>',
};

// State
let currentView = 'home';
let currentId = null; // The open room, checklist, settings page or room-by-room category
let _editingChore = null; // Chore currently open in the edit form
let _currentChecklist = null; // Checklist currently open in the detail view
let _currentRoom = null; // Room currently open in the detail view

// DOM Elements
const appContent = document.getElementById('app-content');
const navItems = document.querySelectorAll('.nav-item');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  initSwipe();
  const place = readPlace();
  loadView(place.view, place.id, 'replace');
});

function esc(text) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(text ?? '').replace(/[&<>"']/g, ch => entities[ch]);
}

// Navigation

// The open place lives in the URL, so a refresh returns to it. Inside Home
// Assistant a refresh drops our part of the URL, so it's also kept for a few
// minutes in the browser tab.
const PLACE_KEY = 'aether-place';
const PLACE_MAX_AGE_MS = 10 * 60 * 1000;

function readPlace() {
  const match = location.hash.match(/^#(home|rooms|lists|settings)(?:\/([\w-]+))?$/);
  if (match) return { view: match[1], id: match[2] || null };
  try {
    const saved = JSON.parse(sessionStorage.getItem(PLACE_KEY));
    if (saved && Date.now() - saved.at < PLACE_MAX_AGE_MS) return saved;
  } catch (_) {
    // Storage can be blocked - Home is a fine place to start
  }
  return { view: 'home', id: null };
}

function savePlace() {
  try {
    sessionStorage.setItem(PLACE_KEY, JSON.stringify({ view: currentView, id: currentId, at: Date.now() }));
  } catch (_) {
    // Not essential
  }
}

function setPlace(view, id, historyMode) {
  currentView = view;
  currentId = id;
  if (historyMode) {
    history[`${historyMode}State`]({ view, id }, '', `#${view}${id ? '/' + id : ''}`);
  }
  savePlace();
  navItems.forEach(item => {
    const active = item.dataset.view === view;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
}

function initNavigation() {
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      loadView(item.dataset.view);
    });
  });

  // Handle back/forward
  window.addEventListener('popstate', () => {
    const place = readPlace();
    loadView(place.view, place.id, null);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.querySelector('.modal-overlay.visible')?.click();
  });

  // A phone can keep the app open in the background for days. Coming back
  // to it, show today instead of the day it was left.
  let hiddenAt = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      savePlace();
    } else if (hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000
        && (currentView === 'home' || currentView === 'rooms')) {
      refreshCurrentView();
    }
  });
}

// historyMode: 'push' for a new step, 'replace' for the first one, null when
// the browser already moved (back/forward) or nothing moved (refresh).
function loadView(view, id = null, historyMode = 'push') {
  const moved = view !== currentView || id !== currentId;
  setPlace(view, id, historyMode === 'push' && !moved ? null : historyMode);
  if (moved) window.scrollTo(0, 0);

  switch (view) {
    case 'home':
      return loadHomeView();
    case 'rooms':
      return id ? loadRoomDetail(id) : loadRoomsView();
    case 'lists':
      return id ? loadChecklistDetail(id) : loadListsView();
    case 'settings':
      if (id === 'categories') return loadSettingsCategoriesView();
      if (id === 'chores') return loadSettingsChoresView();
      if (id === 'vacation-history') return loadSettingsVacationHistoryView();
      return loadSettingsView();
  }
}

function refreshCurrentView() {
  return loadView(currentView, currentId, null);
}

// Fetch data and show it. The current screen stays up meanwhile; "Loading"
// only appears when it takes long enough to notice. If another screen was
// opened in the meantime, the late answer is dropped.
let _loadCount = 0;

async function showWhenLoaded(what, fetchData, render) {
  const load = ++_loadCount;
  const isCurrent = () => load === _loadCount;
  const timer = setTimeout(() => {
    if (isCurrent()) appContent.innerHTML = '<div class="loading">Loading</div>';
  }, 400);

  try {
    const data = await fetchData();
    if (isCurrent()) render(data);
  } catch (err) {
    console.error(`Could not load ${what}:`, err);
    if (isCurrent()) {
      appContent.innerHTML = `
        <div class="empty-state">
          <p>Couldn't load ${what}</p>
          <button class="text-btn" onclick="refreshCurrentView()">Try again</button>
        </div>`;
    }
  } finally {
    clearTimeout(timer);
  }
}

// API Helpers
async function api(endpoint, options = {}) {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });

  if (!response.ok) {
    let detail = null;
    try {
      detail = (await response.json()).detail;
    } catch (_) {
      // Response wasn't JSON - keep the generic message
    }
    const error = new Error(typeof detail === 'string' ? detail : `API error: ${response.status}`);
    // Refusals (4xx) come with a reason worth showing
    error.reason = typeof detail === 'string' && response.status < 500 ? detail : null;
    throw error;
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

// Short message at the bottom of the screen, for when something went wrong
let _noticeTimer = null;

function showNotice(text) {
  let notice = document.getElementById('notice');
  if (!notice) {
    notice = document.createElement('div');
    notice.id = 'notice';
    notice.className = 'notice';
    notice.setAttribute('role', 'alert');
    document.body.appendChild(notice);
  }
  notice.textContent = text;
  notice.classList.add('visible');
  clearTimeout(_noticeTimer);
  _noticeTimer = setTimeout(() => notice.classList.remove('visible'), 6000);
}

function showError(message, err) {
  console.error(message, err);
  const reason = err?.reason ? err.reason.replace(/\.?$/, '.') : 'Check your connection and try again.';
  showNotice(`${message}. ${reason}`);
}

// Wording helpers
function formatDue(days) {
  if (days < -1) return `${-days} days late`;
  if (days === -1) return '1 day late';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

function renderDue(chore) {
  const text = formatDue(chore.due_in_days);
  return chore.due_in_days < 0 ? `<span class="late">${text}</span>` : text;
}

function formatMinutes(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 30) / 2;
  return hours === 1 ? '1 hour' : `${hours} hours`;
}

function countInWords(n) {
  const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  return words[n] || String(n);
}

function formatVacationDays(days) {
  if (days < 1) return 'less than a day';
  const whole = Math.floor(days);
  return whole === 1 ? '1 day' : `${whole} days`;
}

// Ticking off and undoing

// One object per chore, shared by every place on screen that shows it, so a
// tick in one place shows in all of them.
const _chores = new Map();
const _saving = new Set();

function trackChore(chore) {
  const known = _chores.get(chore.id);
  if (!known) {
    _chores.set(chore.id, chore);
    return chore;
  }
  // A tap that is still being saved is newer than what the server sent
  if (!_saving.has(chore.id)) Object.assign(known, chore);
  return known;
}

function paintCurrentView() {
  if (currentView === 'home' && _home) renderHomeView();
  else if (currentView === 'rooms' && currentId && _currentRoom?.id === currentId) renderRoomDetail();
  else if (currentView === 'lists' && currentId && _currentChecklist?.id === currentId) renderChecklistDetail();
}

// Shows the change at once and saves it in the background. A second tap while
// the first is still saving is picked up when that one finishes.
async function toggleChore(choreId, askFeedback = false) {
  const chore = _chores.get(choreId);
  if (!chore) return;
  let saved = chore.done_today;
  chore.done_today = !chore.done_today;
  if (navigator.vibrate) navigator.vibrate(10);
  paintCurrentView();
  if (_saving.has(choreId)) return;

  _saving.add(choreId);
  const name = chore.title || chore.name;
  let result = null;
  try {
    while (chore.done_today !== saved) {
      if (chore.done_today) {
        result = await api(`/chores/${choreId}/complete`, { method: 'POST', keepalive: true });
        saved = true;
      } else {
        const undone = await api(`/chores/${choreId}/undo`, { method: 'POST', keepalive: true });
        // Still done if it was ticked twice today: then undo the other one too
        saved = undone.done_today;
        chore.due_in_days = undone.due_in_days;
      }
    }
  } catch (err) {
    const undoing = saved;
    chore.done_today = saved;
    paintCurrentView();
    showError(undoing ? `Couldn't undo ${name}` : `${name} wasn't saved, so it's not ticked`, err);
    return;
  } finally {
    _saving.delete(choreId);
  }

  paintCurrentView();
  refreshNumbersSoon();
  if (askFeedback && chore.done_today && result) askAboutChore(result);
}

// After a tick only the scores are fetched again. The lists stay as they are,
// so nothing moves under your finger.
let _numbersTimer = null;

function refreshNumbersSoon() {
  clearTimeout(_numbersTimer);
  _numbersTimer = setTimeout(async () => {
    const load = _loadCount;
    try {
      if (currentView === 'home' && _home) {
        const fresh = await api(`/dashboard/home?minutes=${_home.minutes}`);
        if (load !== _loadCount) return;
        Object.assign(_home, {
          freshness_percent: fresh.freshness_percent,
          rooms: fresh.rooms,
          due_total: countDue(fresh),
        });
      } else if (currentView === 'rooms' && currentId) {
        const room = await api(`/rooms/${currentId}`);
        if (load !== _loadCount) return;
        _currentRoom = room;
      }
      paintCurrentView();
    } catch (err) {
      // The tick itself was saved; the scores catch up on the next load
      console.error('Could not refresh scores:', err);
    }
  }, 500);
}

// Now and then Aether asks whether its estimates are right
function askAboutChore(result) {
  const { chore } = result;
  const askDuration = () => {
    if (result.ask_about_duration) {
      showDurationConfirmation(chore.id, chore.name, chore.estimated_minutes);
    }
  };
  if (result.ask_about_interval) {
    showIntervalConfirmation(
      chore.id, chore.name, chore.interval_days,
      result.suggested_interval, result.interval_context, askDuration
    );
  } else {
    askDuration();
  }
}

// Swiping a row to the right ticks it off
function initSwipe() {
  let row = null;
  let startX = 0;
  let startY = 0;
  let distance = 0;
  let swiped = false;

  appContent.addEventListener('touchstart', (e) => {
    row = e.touches.length === 1 ? e.target.closest('.row:not(.done)') : null;
    swiped = false;
    distance = 0;
    if (!row) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  appContent.addEventListener('touchmove', (e) => {
    if (!row) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    if (!swiped) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { row = null; return; }
      if (dx < 10) return;
      swiped = true;
      row.classList.add('swiping');
    }
    distance = Math.min(Math.max(dx, 0), 120);
    row.style.transform = `translateX(${distance}px)`;
  }, { passive: true });

  const end = (e) => {
    if (!row) return;
    row.classList.remove('swiping');
    row.style.transform = '';
    if (e.type === 'touchend' && distance > 80) toggleChore(row.dataset.choreId, true);
    row = null;
  };
  appContent.addEventListener('touchend', end);
  appContent.addEventListener('touchcancel', end);

  // Don't let a swipe also count as a tap
  appContent.addEventListener('click', (e) => {
    if (swiped) {
      e.preventDefault();
      e.stopPropagation();
      swiped = false;
    }
  }, true);
}

// Shared pieces

// Replaces the screen, keeping keyboard focus on the same control
function setContent(html) {
  const key = document.activeElement?.dataset?.key;
  appContent.innerHTML = html;
  if (key) appContent.querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
}

function renderRow(chore, { showRoom = true, removable = false } = {}) {
  const meta = chore.done_today
    ? 'Done, tap to undo'
    : [
      showRoom ? esc(chore.room_name || 'Whole house') : null,
      formatMinutes(chore.estimated_minutes),
      chore.due_in_days < 0 ? renderDue(chore) : renderDue(chore).toLowerCase(),
    ].filter(Boolean).join(', ');
  const toggle = `toggleChore('${chore.id}', true)`;
  return `
    <div class="row ${chore.done_today ? 'done' : ''}" data-chore-id="${chore.id}">
      <button class="row-text" data-key="text-${chore.id}"
        onclick="${chore.done_today ? toggle : `openChoreEditor('${chore.id}')`}"
        aria-label="${chore.done_today ? 'Undo' : 'Edit'} ${esc(chore.name)}">
        <span class="row-name">${esc(chore.name)}</span>
        <span class="row-meta">${meta}</span>
      </button>
      ${removable ? `
        <button class="icon-btn" data-key="remove-${chore.id}" onclick="removeChoreFromChecklist('${chore.id}')"
          aria-label="Take ${esc(chore.name)} off this list">${ICON_SVGS.close}</button>
      ` : `<button class="tick" data-key="tick-${chore.id}" onclick="${toggle}"
        aria-pressed="${chore.done_today}" aria-label="${esc(chore.name)} done">
        <span class="tick-circle">${chore.done_today ? ICON_SVGS.check : ''}</span>
      </button>`}
    </div>
  `;
}

// Grouped when a screen loads, so a tick doesn't move the row away
function groupByDue(chores) {
  const byDue = [...chores].sort((a, b) => a.due_in_days - b.due_in_days);
  const open = byDue.filter(c => !c.done_today);
  return [
    { title: 'To do now', chores: open.filter(c => c.due_in_days <= 0) },
    { title: 'Coming up', chores: open.filter(c => c.due_in_days > 0 && c.due_in_days <= 3) },
    { title: 'Later', chores: open.filter(c => c.due_in_days > 3) },
    { title: 'Done today', chores: byDue.filter(c => c.done_today) },
  ].filter(group => group.chores.length);
}

function renderGroups(groups, rowOptions) {
  return groups.map(group => `
    <section>
      <h2>${group.title}</h2>
      <div class="rows">${group.chores.map(c => renderRow(c, rowOptions)).join('')}</div>
    </section>
  `).join('');
}

function renderBack(view, label) {
  return `<a href="#${view}" class="back-link" data-key="back"
    onclick="loadView('${view}'); return false;">${label}</a>`;
}

// A row that opens something
function renderLinkRow({ name, meta = '', key, onclick }) {
  return `
    <button class="row link-row" data-key="${key}" onclick="${onclick}">
      <span class="row-text">
        <span class="row-name">${esc(name)}</span>
        ${meta ? `<span class="row-meta">${meta}</span>` : ''}
      </span>
      ${ICON_SVGS.chevronRight}
    </button>
  `;
}

function renderOrderRow(item, i, count, moveFunction) {
  return `
    <div class="row">
      <span class="row-text"><span class="row-name">${esc(item.name)}</span></span>
      <button class="icon-btn" data-key="up-${item.id}" ${i === 0 ? 'disabled' : ''}
        onclick="${moveFunction}('${item.id}', -1)" aria-label="Move ${esc(item.name)} up">${ICON_SVGS.up}</button>
      <button class="icon-btn" data-key="down-${item.id}" ${i === count - 1 ? 'disabled' : ''}
        onclick="${moveFunction}('${item.id}', 1)" aria-label="Move ${esc(item.name)} down">${ICON_SVGS.down}</button>
    </div>
  `;
}

function renderGauge(room, note = '') {
  return `
    <a href="#rooms/${room.id}" class="gauge" data-key="room-${room.id}"
       onclick="loadView('rooms', '${room.id}'); return false;">
      <span class="gauge-name">${esc(room.name)}</span>
      <span class="gauge-value">${room.freshness_percent}%</span>
      <span class="gauge-line"><span style="width: ${room.freshness_percent}%"></span></span>
      ${note ? `<span class="gauge-note">${note}</span>` : ''}
    </a>
  `;
}

// Home View
const TIME_CHOICES = [10, 20, 30, 60];
const TIME_KEY = 'aether-minutes';
const ROUND_HINTS = {
  vacuum: "Tap each room you've vacuumed",
  declutter: "Tap each room you've tidied",
  mop: "Tap each room you've mopped",
};

let _home = null;
let _choosingTime = false;

function getAvailableMinutes() {
  try {
    const saved = Number(localStorage.getItem(TIME_KEY));
    if (TIME_CHOICES.includes(saved)) return saved;
  } catch (_) {
    // Storage can be blocked - use the default
  }
  return 20;
}

function countDue(home) {
  return home.longer_jobs + home.jobs.filter(c => c.due_in_days <= 0).length;
}

function loadHomeView() {
  const minutes = getAvailableMinutes();
  return showWhenLoaded('your home', () => api(`/dashboard/home?minutes=${minutes}`), (home) => {
    home.due_total = countDue(home);
    home.jobs = home.jobs.map(trackChore);
    home.big_jobs = home.big_jobs.map(trackChore);
    home.rounds.forEach(round => { round.chores = round.chores.map(trackChore); });
    _home = home;
    renderHomeView();
  });
}

function toggleTimeChoice() {
  _choosingTime = !_choosingTime;
  renderHomeView();
  window.scrollTo(0, 0);
}

function chooseTime(minutes) {
  try {
    localStorage.setItem(TIME_KEY, minutes);
  } catch (_) {
    // Then it only lasts until the next visit
  }
  _choosingTime = false;
  loadHomeView();
}

// Opens a category to tick off room by room, or closes the open one
function toggleRound(categoryId) {
  setPlace('home', currentId === categoryId ? null : categoryId, 'replace');
  renderHomeView();
  if (currentId) {
    document.getElementById('rounds').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function renderHomeHeading(home) {
  if (home.jobs.length === 0 && home.due_total === 0) return 'Nothing due today';
  const time = `<button class="time-btn" data-key="time" aria-expanded="${_choosingTime}"
    onclick="toggleTimeChoice()">${home.minutes} minutes</button>`;
  if (home.jobs.length === 0) return `${time},<br>nothing that short`;
  if (home.jobs.every(c => c.done_today)) return `${time},<br>all done`;
  return `${time},<br>${countInWords(home.jobs.length)} ${home.jobs.length === 1 ? 'job' : 'jobs'}`;
}

function renderHomeSubtitle(home) {
  const fresh = `our home is ${home.freshness_percent}% fresh`;
  let text = `Y${fresh}`;
  if (home.household_name) {
    const hour = new Date().getHours();
    const period = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    text = `Good ${period} ${esc(home.household_name)}, y${fresh}`;
  }
  return text + (home.vacation_active ? '. Vacation mode is on' : '');
}

function renderMoreDue(home) {
  const more = home.due_total - home.jobs.filter(c => !c.done_today && c.due_in_days <= 0).length;
  if (more <= 0) return '';
  if (home.jobs.length > 0 && home.jobs.every(c => c.done_today)) {
    return `<button class="text-btn" data-key="more" onclick="loadHomeView()">Show the next jobs</button>`;
  }
  const longest = TIME_CHOICES[TIME_CHOICES.length - 1];
  const action = home.minutes < longest ? 'toggleTimeChoice()' : "loadView('rooms')";
  return `<button class="text-btn" data-key="more" onclick="${action}">${more} more due</button>`;
}

function renderRounds(home) {
  if (home.rounds.length === 0) return '';
  const open = home.rounds.find(r => r.id === currentId);
  const vacuumRound = home.rounds.find(r => r.id === 'vacuum');
  const isVacuumed = chore => (vacuumRound
    ? vacuumRound.chores.some(c => c.room_id === chore.room_id && c.done_today)
    : chore.vacuumed_today);

  return `
    <section id="rounds" class="${open ? 'open' : ''}">
      <h2>Room by room</h2>
      <div class="tabs ${home.rounds.length === 4 ? 'by-two' : ''}">
        ${home.rounds.map(round => {
          const due = round.chores.filter(c => !c.done_today && c.due_in_days <= 0).length;
          return `
            <button class="tab ${round === open ? 'active' : ''}" data-key="round-${round.id}"
              aria-expanded="${round === open}" onclick="toggleRound('${round.id}')">
              <span class="tab-name">${esc(round.label)}</span>
              <span class="tab-meta">${due ? `${due} due` : 'None due'}</span>
            </button>`;
        }).join('')}
      </div>
      ${open ? `
        <p class="hint">${ROUND_HINTS[open.id] || "Tap each room you've done"}</p>
        <div class="tiles">
          ${open.chores.map(chore => renderTile(chore, open.id === 'mop' && isVacuumed(chore))).join('')}
        </div>
      ` : ''}
    </section>
  `;
}

function renderTile(chore, vacuumed) {
  const where = chore.subtitle ? `${esc(chore.subtitle)}, ` : '';
  const due = where && chore.due_in_days >= 0 ? renderDue(chore).toLowerCase() : renderDue(chore);
  const meta = chore.done_today ? 'Done, tap to undo' : `${where}${due}${vacuumed ? ', vacuumed' : ''}`;
  return `
    <button class="tile ${chore.done_today ? 'done' : ''}" data-key="tile-${chore.id}"
      aria-pressed="${chore.done_today}" onclick="toggleChore('${chore.id}')">
      <span>
        <span class="tile-name">${esc(chore.title)}</span>
        <span class="tile-meta">${meta}</span>
      </span>
      ${chore.done_today ? ICON_SVGS.check : ''}
    </button>
  `;
}

function renderHomeView() {
  const home = _home;
  setContent(`<div class="home"><div class="home-column">
    <div>
    <h1>${renderHomeHeading(home)}</h1>
    ${_choosingTime ? `
      <div class="time-choices" role="group" aria-label="Time you have">
        ${TIME_CHOICES.map(minutes => `
          <button data-key="time-${minutes}" aria-pressed="${minutes === home.minutes}"
            onclick="chooseTime(${minutes})">${minutes} min</button>
        `).join('')}
      </div>
    ` : ''}
    <p class="subtitle">${renderHomeSubtitle(home)}</p>

    ${home.jobs.length ? `<div class="rows jobs">${home.jobs.map(c => renderRow(c)).join('')}</div>` : ''}
    ${renderMoreDue(home)}
    </div>

    ${home.big_jobs.length ? `
      <section class="home-last">
        <h2>When you have an afternoon</h2>
        <div class="rows">${home.big_jobs.map(c => renderRow(c)).join('')}</div>
      </section>
    ` : ''}
    </div><div class="home-column">
    ${renderRounds(home)}

    ${home.rooms.length ? `
      <section>
        <h2>Rooms to freshen up</h2>
        <div class="gauges">${home.rooms.map(room => renderGauge(room)).join('')}</div>
      </section>
    ` : ''}
    </div></div>`);
}

// Rooms View
let _roomsEditMode = false;
let _roomsCache = [];

function loadRoomsView() {
  return showWhenLoaded('your rooms', () => api('/rooms'), (rooms) => {
    _roomsCache = rooms;
    _roomsEditMode = false;
    renderRoomsView(rooms);
  });
}

function toggleRoomsEditMode() {
  _roomsEditMode = !_roomsEditMode;
  renderRoomsView(_roomsCache);
}

function renderRoomNote(room) {
  if (room.is_paused) return 'Paused';
  if (room.late_count) return `<span class="late">${room.late_count} late</span>`;
  if (room.due_count) return `${room.due_count} due today`;
  return room.chore_count ? 'Nothing due' : 'No chores yet';
}

function renderRoomsView(rooms) {
  setContent(`
    <h1>Rooms</h1>
    <div class="actions">
      <button class="text-btn" data-key="add-room" onclick="showRoomForm(null)">Add a room</button>
      ${rooms.length > 1 ? `
        <button class="text-btn" data-key="reorder" onclick="toggleRoomsEditMode()">
          ${_roomsEditMode ? 'Done' : 'Change the order'}
        </button>` : ''}
    </div>

    ${_roomsEditMode ? `
      <div class="rows">
        ${rooms.map((room, i) => renderOrderRow(room, i, rooms.length, 'moveRoom')).join('')}
      </div>
    ` : `
      <div class="gauges">${rooms.map(room => renderGauge(room, renderRoomNote(room))).join('')}</div>
    `}
  `);
}

async function moveRoom(roomId, direction) {
  const index = _roomsCache.findIndex(r => r.id === roomId);
  const swapWith = index + direction;
  if (index < 0 || swapWith < 0 || swapWith >= _roomsCache.length) return;

  const reordered = [..._roomsCache];
  [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
  _roomsCache = reordered;
  renderRoomsView(_roomsCache);

  try {
    await api('/rooms/reorder', {
      method: 'POST',
      body: JSON.stringify(reordered.map(r => r.id)),
    });
  } catch (err) {
    showError("Couldn't save the new order", err);
    loadRoomsView();
  }
}

// Room Detail
let _roomGroups = [];

function loadRoomDetail(roomId) {
  return showWhenLoaded('this room', () => Promise.all([
    api(`/rooms/${roomId}`),
    api(`/rooms/${roomId}/chores`),
  ]), ([room, chores]) => {
    _currentRoom = room;
    _roomGroups = groupByDue(chores.map(trackChore));
    renderRoomDetail();
  });
}

function renderRoomDetail() {
  const room = _currentRoom;
  setContent(`
    ${renderBack('rooms', 'Rooms')}
    <h1>${esc(room.name)}</h1>
    <p class="subtitle">${room.is_paused ? 'Paused, its chores are on hold' : `${room.freshness_percent}% fresh`}</p>
    <div class="gauge-line"><span style="width: ${room.freshness_percent}%"></span></div>
    <div class="actions">
      <button class="text-btn" data-key="add-chore" onclick="openChoreCreator('${room.id}')">Add a chore</button>
      <button class="text-btn" data-key="edit-room" onclick="showRoomForm(_currentRoom)">Edit room</button>
      <button class="text-btn" data-key="pause-room"
        onclick="${room.is_paused ? `showUnpauseRoomModal('${room.id}')` : `showPauseRoomModal('${room.id}')`}">
        ${room.is_paused ? 'Unpause' : 'Pause'}
      </button>
    </div>

    ${renderGroups(_roomGroups, { showRoom: false })
      || '<div class="empty-state"><p>No chores in this room yet</p></div>'}
  `);
}

// Room Management (Create / Edit / Delete / Pause)


function showRoomForm(room) {
  const isEdit = !!room;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'room-form-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'room-form-sheet';

  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">${isEdit ? 'Edit room' : 'New room'}</div>

    <div class="form-group">
      <label class="form-label">Name</label>
      <input type="text" id="room-form-name" class="form-input"
        value="${room ? room.name.replace(/"/g, '&quot;') : ''}"
        placeholder="e.g. Guest room"
        autocomplete="off" />
    </div>

    <div class="modal-buttons" style="margin-top: var(--space-lg);">
      <button class="modal-btn modal-btn-primary" onclick="submitRoomForm('${room ? room.id : ''}', ${isEdit})">
        ${isEdit ? 'Save changes' : 'Add room'}
      </button>
      ${isEdit ? `
        <button class="modal-btn modal-btn-secondary chore-delete-btn" onclick="confirmDeleteRoom()">
          Delete room
        </button>
      ` : ''}
      <button class="modal-btn modal-btn-tertiary" onclick="dismissRoomForm()">
        Cancel
      </button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissRoomForm);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
    if (!isEdit) {
      const nameInput = document.getElementById('room-form-name');
      if (nameInput) nameInput.focus();
    }
  });
}

async function submitRoomForm(roomId, isEdit) {
  const name = document.getElementById('room-form-name')?.value?.trim();

  if (!name) {
    const nameInput = document.getElementById('room-form-name');
    if (nameInput) { nameInput.focus(); nameInput.style.borderColor = 'var(--late)'; }
    return;
  }

  try {
    if (isEdit) {
      await api(`/rooms/${roomId}?${new URLSearchParams({ name })}`, { method: 'PUT' });
    } else {
      await api('/rooms', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
    }
    dismissRoomForm();
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't save room", err);
  }
}

function confirmDeleteRoom() {
  if (!_currentRoom) return;
  const sheet = document.getElementById('room-form-sheet');
  if (!sheet) return;
  const name = _currentRoom.name.replace(/"/g, '&quot;');
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Delete room?</div>
    <div class="modal-subtitle">"${name}" will be removed. Its chores stay, for the whole house.</div>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary chore-delete-btn" onclick="deleteRoomConfirmed()">
        Yes, delete
      </button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissRoomForm()">
        Cancel
      </button>
    </div>
  `;
}

async function deleteRoomConfirmed() {
  if (!_currentRoom) return;
  const roomId = _currentRoom.id;
  try {
    await api(`/rooms/${roomId}`, { method: 'DELETE' });
    dismissRoomForm();
    loadView('rooms');
  } catch (err) {
    const sheet = document.getElementById('room-form-sheet');
    if (sheet) {
      sheet.innerHTML = `
        <div class="modal-handle"></div>
        <div class="modal-title">Couldn't delete room</div>
        <div class="modal-subtitle">${err.message}</div>
        <div class="modal-buttons">
          <button class="modal-btn modal-btn-tertiary" onclick="dismissRoomForm()">Close</button>
        </div>
      `;
    }
  }
}

function dismissRoomForm() {
  const overlay = document.getElementById('room-form-overlay');
  const sheet = document.getElementById('room-form-sheet');
  if (!overlay) return;
  overlay.classList.remove('visible');
  sheet.classList.remove('visible');
  setTimeout(() => { overlay.remove(); sheet.remove(); }, 300);
}

function showPauseRoomModal(roomId) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'room-pause-modal-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'room-pause-modal-sheet';
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Pause ${esc(_currentRoom.name)}?</div>
    <div class="modal-subtitle">All chores in this room will stop counting down until you unpause it &mdash; useful while remodeling.</div>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary" onclick="confirmPauseRoom('${roomId}')">Pause room</button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissRoomPauseModal()">Cancel</button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissRoomPauseModal);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
  });
}

async function confirmPauseRoom(roomId) {
  dismissRoomPauseModal();
  try {
    await api(`/rooms/${roomId}/pause`, { method: 'POST' });
    loadRoomDetail(roomId);
  } catch (err) {
    showError("Couldn't pause room", err);
  }
}

function showUnpauseRoomModal(roomId) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'room-pause-modal-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'room-pause-modal-sheet';
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Unpause this room?</div>
    <div class="modal-subtitle">Its chores will resume counting down right where they left off.</div>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary" onclick="confirmUnpauseRoom('${roomId}')">Unpause room</button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissRoomPauseModal()">Not yet</button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissRoomPauseModal);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
  });
}

async function confirmUnpauseRoom(roomId) {
  dismissRoomPauseModal();
  try {
    await api(`/rooms/${roomId}/unpause`, { method: 'POST' });
    loadRoomDetail(roomId);
  } catch (err) {
    showError("Couldn't unpause room", err);
  }
}

function dismissRoomPauseModal() {
  const overlay = document.getElementById('room-pause-modal-overlay');
  const sheet = document.getElementById('room-pause-modal-sheet');
  if (!overlay) return;
  overlay.classList.remove('visible');
  sheet.classList.remove('visible');
  setTimeout(() => { overlay.remove(); sheet.remove(); }, 300);
}

// Lists View
function loadListsView() {
  return showWhenLoaded('your lists', () => api('/checklists'), renderListsView);
}

function renderListsView(lists) {
  setContent(`
    <h1>Lists</h1>
    <div class="actions">
      <button class="text-btn" data-key="add-list" onclick="showChecklistForm(null)">New list</button>
    </div>
    ${lists.length ? `
      <div class="rows">
        ${lists.map(list => renderLinkRow({
          name: list.name,
          meta: [
            esc(list.description),
            list.due_count ? `${list.due_count} due, ${formatMinutes(list.due_minutes)}` : 'Nothing due',
          ].filter(Boolean).join('<br>'),
          key: `list-${list.id}`,
          onclick: `loadView('lists', '${list.id}')`,
        })).join('')}
      </div>
    ` : '<div class="empty-state"><p>Make a list for things like visitors or a holiday</p></div>'}
  `);
}

// Checklist Detail
let _listGroups = [];
let _removingFromList = false;

function loadChecklistDetail(checklistId) {
  return showWhenLoaded('this list', () => api(`/checklists/${checklistId}`), (checklist) => {
    if (_currentChecklist?.id !== checklist.id) _removingFromList = false;
    checklist.chores = checklist.chores.map(trackChore);
    if (checklist.chores.length === 0) _removingFromList = false;
    _currentChecklist = checklist;
    _listGroups = groupByDue(checklist.chores);
    renderChecklistDetail();
  });
}

function toggleListRemoving() {
  _removingFromList = !_removingFromList;
  renderChecklistDetail();
}

function renderChecklistDetail() {
  const list = _currentChecklist;
  const due = list.chores.filter(c => !c.done_today && c.due_in_days <= 0);
  const minutes = due.reduce((sum, c) => sum + c.estimated_minutes, 0);
  setContent(`
    ${renderBack('lists', 'Lists')}
    <h1>${esc(list.name)}</h1>
    <p class="subtitle">
      ${list.description ? `${esc(list.description)}<br>` : ''}
      ${due.length ? `${due.length} due, ${formatMinutes(minutes)}` : 'Nothing due'}
    </p>
    <div class="actions">
      ${_removingFromList ? '' : `
        <button class="text-btn" data-key="add-chores" onclick="openChecklistChoreAdder()">Add chores</button>
        <button class="text-btn" data-key="edit-list" onclick="showChecklistForm(_currentChecklist)">Edit list</button>
      `}
      ${list.chores.length ? `
        <button class="text-btn" data-key="remove-chores" onclick="toggleListRemoving()">
          ${_removingFromList ? 'Done' : 'Take chores off'}
        </button>` : ''}
    </div>
    ${renderGroups(_listGroups, { removable: _removingFromList })
      || '<div class="empty-state"><p>No chores on this list yet</p></div>'}
  `);
}

// Duration Confirmation Modal
let _durationOnDone = null;
let _intervalOnDone = null;

function showDurationConfirmation(choreId, choreName, estimatedMinutes, onDone) {
  _durationOnDone = onDone || null;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'duration-modal-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'duration-modal-sheet';
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Was that about right?</div>
    <div class="modal-subtitle">${choreName} is estimated at ${estimatedMinutes} min.</div>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary" onclick="confirmDuration('${choreId}', true)">
        Yes, that's accurate
      </button>
      <button class="modal-btn modal-btn-secondary" onclick="showDurationAdjust('${choreId}', ${estimatedMinutes})">
        No, it takes different time
      </button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissDurationModal()">
        Skip
      </button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);

  // Dismiss on overlay tap
  overlay.addEventListener('click', dismissDurationModal);

  // Animate in
  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
  });
}

function showDurationAdjust(choreId, estimatedMinutes) {
  const sheet = document.getElementById('duration-modal-sheet');
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">How long does it take?</div>
    <div class="modal-subtitle">Enter the actual time in minutes.</div>
    <div class="duration-input-group">
      <button class="duration-btn" onclick="stepDuration(-5)">−</button>
      <input
        type="number"
        id="duration-input"
        class="duration-input"
        value="${estimatedMinutes}"
        min="1"
        inputmode="numeric"
      />
      <button class="duration-btn" onclick="stepDuration(5)">+</button>
    </div>
    <div class="modal-buttons" style="margin-top: var(--space-lg)">
      <button class="modal-btn modal-btn-primary" onclick="submitDurationAdjust('${choreId}')">
        Save
      </button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissDurationModal()">
        Cancel
      </button>
    </div>
  `;

  // Focus input after render
  requestAnimationFrame(() => {
    const input = document.getElementById('duration-input');
    if (input) {
      input.focus();
      input.select();
    }
  });
}

function stepDuration(delta) {
  const input = document.getElementById('duration-input');
  if (!input) return;
  const current = parseInt(input.value, 10) || 0;
  input.value = Math.max(1, current + delta);
}

async function submitDurationAdjust(choreId) {
  const input = document.getElementById('duration-input');
  const actualMinutes = input ? parseInt(input.value, 10) : null;
  if (!actualMinutes || actualMinutes < 1) return;
  await confirmDuration(choreId, false, actualMinutes);
}

async function confirmDuration(choreId, accurate, actualMinutes = null) {
  dismissDurationModal();
  try {
    const body = { accurate };
    if (actualMinutes) body.actual_minutes = actualMinutes;
    await api(`/chores/${choreId}/duration-feedback`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  } catch (err) {
    showError("Couldn't record duration feedback", err);
  }
}

function dismissDurationModal() {
  const overlay = document.getElementById('duration-modal-overlay');
  const sheet = document.getElementById('duration-modal-sheet');
  if (!overlay) return;

  overlay.classList.remove('visible');
  sheet.classList.remove('visible');

  setTimeout(() => {
    overlay.remove();
    sheet.remove();
    if (_durationOnDone) {
      const cb = _durationOnDone;
      _durationOnDone = null;
      cb();
    }
  }, 300);
}

// Interval Confirmation Modal
function formatInterval(days) {
  if (days === 1) return 'every day';
  if (days === 7) return 'every week';
  if (days === 14) return 'every 2 weeks';
  if (days === 30) return 'every month';
  if (days % 7 === 0) return `every ${days / 7} weeks`;
  return `every ${days} days`;
}

function showIntervalConfirmation(choreId, choreName, intervalDays, suggestedDays, context, onDone) {
  _intervalOnDone = onDone || null;
  const prefill = suggestedDays || intervalDays;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'interval-modal-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'interval-modal-sheet';
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Right schedule?</div>
    <div class="modal-subtitle">${choreName} is set to ${formatInterval(intervalDays)}.${context ? ` Done ${context}.` : ''}</div>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary" onclick="confirmInterval('${choreId}', true)">
        Yes, that's right
      </button>
      <button class="modal-btn modal-btn-secondary" onclick="showIntervalAdjust('${choreId}', ${prefill})">
        No, change the schedule
      </button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissIntervalModal()">
        Skip
      </button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);

  overlay.addEventListener('click', dismissIntervalModal);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
  });
}

function showIntervalAdjust(choreId, intervalDays) {
  const sheet = document.getElementById('interval-modal-sheet');
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">How often?</div>
    <div class="modal-subtitle">Enter the number of days between completions.</div>
    <div class="duration-input-group">
      <button class="duration-btn" onclick="stepInterval(-1)">−</button>
      <input
        type="number"
        id="interval-input"
        class="duration-input"
        value="${intervalDays}"
        min="1"
        inputmode="numeric"
      />
      <button class="duration-btn" onclick="stepInterval(1)">+</button>
    </div>
    <div class="modal-subtitle" id="interval-preview" style="margin-top: var(--space-sm); margin-bottom: 0; text-align: center;">
      ${formatInterval(intervalDays)}
    </div>
    <div class="modal-buttons" style="margin-top: var(--space-lg)">
      <button class="modal-btn modal-btn-primary" onclick="submitIntervalAdjust('${choreId}')">
        Save
      </button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissIntervalModal()">
        Cancel
      </button>
    </div>
  `;

  const input = document.getElementById('interval-input');
  input.addEventListener('input', () => {
    const days = parseInt(input.value, 10);
    const preview = document.getElementById('interval-preview');
    if (preview && days > 0) preview.textContent = formatInterval(days);
  });

  requestAnimationFrame(() => {
    if (input) { input.focus(); input.select(); }
  });
}

function stepInterval(delta) {
  const input = document.getElementById('interval-input');
  if (!input) return;
  const current = parseInt(input.value, 10) || 0;
  input.value = Math.max(1, current + delta);
  input.dispatchEvent(new Event('input'));
}

async function submitIntervalAdjust(choreId) {
  const input = document.getElementById('interval-input');
  const actualDays = input ? parseInt(input.value, 10) : null;
  if (!actualDays || actualDays < 1) return;
  await confirmInterval(choreId, false, actualDays);
}

async function confirmInterval(choreId, accurate, actualDays = null) {
  dismissIntervalModal();
  try {
    const body = { accurate };
    if (actualDays) body.actual_days = actualDays;
    await api(`/chores/${choreId}/interval-feedback`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  } catch (err) {
    showError("Couldn't record interval feedback", err);
  }
}

function dismissIntervalModal() {
  const overlay = document.getElementById('interval-modal-overlay');
  const sheet = document.getElementById('interval-modal-sheet');
  if (!overlay) return;

  overlay.classList.remove('visible');
  sheet.classList.remove('visible');

  setTimeout(() => {
    overlay.remove();
    sheet.remove();
    if (_intervalOnDone) {
      const cb = _intervalOnDone;
      _intervalOnDone = null;
      cb();
    }
  }, 300);
}

// Vacation Mode

async function showStartVacationModal() {
  let eligibility = [];
  try {
    eligibility = await api('/vacation/eligibility');
  } catch (err) {
    showError("Couldn't load vacation eligibility", err);
  }
  const willPause = eligibility.filter(c => c.vacation_eligible).length;
  const wontPause = eligibility.length - willPause;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'vacation-modal-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'vacation-modal-sheet';
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Start vacation mode?</div>
    <div class="modal-subtitle">
      ${willPause} chore${willPause === 1 ? '' : 's'} will pause while you're away${wontPause > 0 ? `, ${wontPause} won't (maintenance)` : ''}.
    </div>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary" onclick="confirmStartVacation()">Start vacation</button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissVacationModal()">Cancel</button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissVacationModal);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
  });
}

async function confirmStartVacation() {
  dismissVacationModal();
  try {
    await api('/vacation/start', { method: 'POST' });
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't start vacation mode", err);
  }
}

function showEndVacationModal() {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'vacation-modal-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'vacation-modal-sheet';
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Welcome back!</div>
    <div class="modal-subtitle">Ending vacation mode resumes paused chores right where they left off.</div>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary" onclick="confirmEndVacation()">End vacation</button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissVacationModal()">Not yet</button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissVacationModal);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
  });
}

async function confirmEndVacation() {
  try {
    const result = await api('/vacation/end', { method: 'POST' });
    const sheet = document.getElementById('vacation-modal-sheet');
    if (sheet) {
      sheet.innerHTML = `
        <div class="modal-handle"></div>
        <div class="modal-title">Welcome back!</div>
        <div class="modal-subtitle">${result.chores_affected} chore${result.chores_affected === 1 ? '' : 's'} shifted forward by ${formatVacationDays(result.days_elapsed)}.</div>
        <div class="modal-buttons">
          <button class="modal-btn modal-btn-primary" onclick="dismissVacationModal(); refreshCurrentView();">Done</button>
        </div>
      `;
    } else {
      refreshCurrentView();
    }
  } catch (err) {
    showError("Couldn't end vacation mode", err);
    dismissVacationModal();
  }
}

function dismissVacationModal() {
  const overlay = document.getElementById('vacation-modal-overlay');
  const sheet = document.getElementById('vacation-modal-sheet');
  if (!overlay) return;
  overlay.classList.remove('visible');
  sheet.classList.remove('visible');
  setTimeout(() => { overlay.remove(); sheet.remove(); }, 300);
}

// Settings

function loadSettingsView() {
  return showWhenLoaded('settings', () => Promise.all([
    api('/vacation'),
    api('/settings'),
  ]), ([status, appSettings]) => renderSettingsView(status, appSettings));
}

function renderSettingsView(status, appSettings) {
  setContent(`
    <h1>Settings</h1>

    <div class="rows">
      ${renderLinkRow({
        name: 'All chores', key: 'chores', meta: 'Add, change or delete them',
        onclick: "loadView('settings', 'chores')",
      })}
      ${renderLinkRow({
        name: 'Categories', key: 'categories', meta: 'Vacuuming, dusting, and what shows in Room by room',
        onclick: "loadView('settings', 'categories')",
      })}
    </div>

    <section>
      <h2>Vacation mode</h2>
      <p class="hint">${status.is_active
        ? `On for ${formatVacationDays(status.days_elapsed)}. Chores wait until you're back.`
        : "Off. Turn it on when you leave, and chores wait until you're back."}</p>
      <div class="actions">
        ${status.is_active
          ? '<button class="text-btn" data-key="vacation" onclick="showEndVacationModal()">I\'m back</button>'
          : '<button class="text-btn" data-key="vacation" onclick="showStartVacationModal()">Turn on</button>'}
        <button class="text-btn" data-key="history" onclick="loadView('settings', 'vacation-history')">Past vacations</button>
      </div>
    </section>

    <section>
      <h2><label for="settings-household-name">Your name</label></h2>
      <p class="hint">Aether greets you with it on Home. Leave it empty if you'd rather not.</p>
      <input type="text" id="settings-household-name" class="form-input" autocomplete="off"
        value="${esc(appSettings.household_name)}" onchange="saveHouseholdName()" />
    </section>
  `);
}

async function saveHouseholdName() {
  const input = document.getElementById('settings-household-name');
  if (!input) return;
  const name = input.value.trim();
  try {
    await api('/settings', {
      method: 'PUT',
      body: JSON.stringify({ household_name: name || null }),
    });
  } catch (err) {
    showError("Couldn't save name", err);
  }
}

function loadSettingsVacationHistoryView() {
  return showWhenLoaded('vacation history', () => api('/vacation/history'), renderSettingsVacationHistoryView);
}

function formatVacationDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function renderSettingsVacationHistoryView(entries) {
  setContent(`
    ${renderBack('settings', 'Settings')}
    <h1>Past vacations</h1>
    ${entries.length ? `
      <div class="rows">
        ${entries.map(e => `
          <div class="row">
            <span class="row-text">
              <span class="row-name">${formatVacationDate(e.started_at)} to ${formatVacationDate(e.ended_at)}</span>
              <span class="row-meta">${formatVacationDays(e.days_elapsed)},
                ${e.chores_affected} ${e.chores_affected === 1 ? 'chore' : 'chores'} waited</span>
            </span>
          </div>
        `).join('')}
      </div>
    ` : '<div class="empty-state"><p>None yet</p></div>'}
  `);
}

// Category Management

let _categoriesCache = [];
let _currentCategory = null;

function loadSettingsCategoriesView() {
  return showWhenLoaded('categories', () => api('/categories'), (categories) => {
    _categoriesCache = categories;
    renderSettingsCategoriesView();
  });
}

let _categoriesEditMode = false;

function toggleCategoriesEditMode() {
  _categoriesEditMode = !_categoriesEditMode;
  renderSettingsCategoriesView();
}

function renderSettingsCategoriesView() {
  const categories = _categoriesCache;
  setContent(`
    ${renderBack('settings', 'Settings')}
    <h1>Categories</h1>
    <div class="actions">
      <button class="text-btn" data-key="add-category" onclick="showCategoryForm(null)">New category</button>
      <button class="text-btn" data-key="reorder" onclick="toggleCategoriesEditMode()">
        ${_categoriesEditMode ? 'Done' : 'Change the order'}
      </button>
    </div>
    <div class="rows">
      ${categories.map((cat, i) => (_categoriesEditMode
        ? renderOrderRow(cat, i, categories.length, 'moveCategory')
        : renderLinkRow({
          name: cat.name,
          meta: [
            cat.room_by_room ? 'Room by room on Home' : null,
            cat.is_vacation_pausable_default ? 'waits during vacation' : 'continues during vacation',
          ].filter(Boolean).join(', ').replace(/^./, ch => ch.toUpperCase()),
          key: `category-${cat.id}`,
          onclick: `showCategoryForm('${cat.id}')`,
        }))).join('')}
    </div>
  `);
}

async function moveCategory(categoryId, direction) {
  const index = _categoriesCache.findIndex(c => c.id === categoryId);
  const swapWith = index + direction;
  if (index < 0 || swapWith < 0 || swapWith >= _categoriesCache.length) return;

  const reordered = [..._categoriesCache];
  [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
  _categoriesCache = reordered;
  renderSettingsCategoriesView();

  try {
    await api('/categories/reorder', {
      method: 'POST',
      body: JSON.stringify(reordered.map(c => c.id)),
    });
  } catch (err) {
    showError("Couldn't reorder categories", err);
    loadSettingsCategoriesView();
  }
}

function showCategoryForm(categoryId) {
  const category = _categoriesCache.find(c => c.id === categoryId) || null;
  const isEdit = !!category;
  _currentCategory = category;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'category-form-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'category-form-sheet';

  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">${isEdit ? 'Edit category' : 'New category'}</div>

    <div class="form-group">
      <label class="form-label">Name</label>
      <input type="text" id="category-form-name" class="form-input"
        value="${category ? category.name.replace(/"/g, '&quot;') : ''}"
        placeholder="e.g. Polish"
        autocomplete="off" />
    </div>

    <div class="form-group">
      <label class="form-switch">
        Waits during vacation
        <span class="switch">
          <input type="checkbox" id="category-form-pausable" ${!category || category.is_vacation_pausable_default ? 'checked' : ''}>
          <span class="switch-track"></span>
        </span>
      </label>
    </div>

    <div class="form-group">
      <label class="form-switch">
        Tick off room by room on Home
        <span class="switch">
          <input type="checkbox" id="category-form-rounds" ${category?.room_by_room ? 'checked' : ''}>
          <span class="switch-track"></span>
        </span>
      </label>
    </div>

    <div class="modal-buttons" style="margin-top: var(--space-lg);">
      <button class="modal-btn modal-btn-primary" onclick="submitCategoryForm('${category ? category.id : ''}', ${isEdit})">
        ${isEdit ? 'Save changes' : 'Add category'}
      </button>
      ${isEdit ? `
        <button class="modal-btn modal-btn-secondary chore-delete-btn" onclick="confirmDeleteCategory()">
          Delete category
        </button>
      ` : ''}
      <button class="modal-btn modal-btn-tertiary" onclick="dismissCategoryForm()">
        Cancel
      </button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissCategoryForm);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
    if (!isEdit) {
      const nameInput = document.getElementById('category-form-name');
      if (nameInput) nameInput.focus();
    }
  });
}

async function submitCategoryForm(categoryId, isEdit) {
  const name = document.getElementById('category-form-name')?.value?.trim();
  const pausable = document.getElementById('category-form-pausable')?.checked ?? true;

  if (!name) {
    const nameInput = document.getElementById('category-form-name');
    if (nameInput) { nameInput.focus(); nameInput.style.borderColor = 'var(--late)'; }
    return;
  }

  const roomByRoom = document.getElementById('category-form-rounds')?.checked ?? false;
  const body = {
    name,
    is_vacation_pausable_default: pausable,
    room_by_room: roomByRoom,
  };

  try {
    if (isEdit) {
      await api(`/categories/${categoryId}`, { method: 'PUT', body: JSON.stringify(body) });
    } else {
      await api('/categories', { method: 'POST', body: JSON.stringify(body) });
    }
    dismissCategoryForm();
    loadSettingsCategoriesView();
  } catch (err) {
    showError("Couldn't save category", err);
  }
}

function confirmDeleteCategory() {
  if (!_currentCategory) return;
  const sheet = document.getElementById('category-form-sheet');
  if (!sheet) return;
  const name = _currentCategory.name.replace(/"/g, '&quot;');
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Delete category?</div>
    <div class="modal-subtitle">"${name}" will be removed permanently.</div>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary chore-delete-btn" onclick="deleteCategoryConfirmed()">
        Yes, delete
      </button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissCategoryForm()">
        Cancel
      </button>
    </div>
  `;
}

async function deleteCategoryConfirmed() {
  if (!_currentCategory) return;
  const categoryId = _currentCategory.id;
  try {
    await api(`/categories/${categoryId}`, { method: 'DELETE' });
    dismissCategoryForm();
    loadSettingsCategoriesView();
  } catch (err) {
    const sheet = document.getElementById('category-form-sheet');
    if (sheet) {
      sheet.innerHTML = `
        <div class="modal-handle"></div>
        <div class="modal-title">Couldn't delete category</div>
        <div class="modal-subtitle">${err.message}</div>
        <div class="modal-buttons">
          <button class="modal-btn modal-btn-tertiary" onclick="dismissCategoryForm()">Close</button>
        </div>
      `;
    }
  }
}

function dismissCategoryForm() {
  const overlay = document.getElementById('category-form-overlay');
  const sheet = document.getElementById('category-form-sheet');
  if (!overlay) return;
  overlay.classList.remove('visible');
  sheet.classList.remove('visible');
  setTimeout(() => { overlay.remove(); sheet.remove(); }, 300);
}

// Chores Browser

let _settingsChoresFilters = { room_id: '', category_id: '' };

function loadSettingsChoresView() {
  const params = new URLSearchParams({ active_only: 'true' });
  if (_settingsChoresFilters.room_id) params.set('room_id', _settingsChoresFilters.room_id);
  if (_settingsChoresFilters.category_id) params.set('category_id', _settingsChoresFilters.category_id);

  return showWhenLoaded('chores', () => Promise.all([
    api(`/chores?${params}`),
    api('/rooms'),
    api('/categories'),
  ]), ([chores, rooms, categories]) => renderSettingsChoresView(chores, rooms, categories));
}

function onSettingsChoresFilterChange() {
  _settingsChoresFilters.room_id = document.getElementById('chores-filter-room')?.value || '';
  _settingsChoresFilters.category_id = document.getElementById('chores-filter-category')?.value || '';
  loadSettingsChoresView();
}

function renderSettingsChoresView(chores, rooms, categories) {
  const groupByRoom = !_settingsChoresFilters.room_id;

  let listHtml;
  if (chores.length === 0) {
    listHtml = '<div class="empty-state"><p>No chores here</p></div>';
  } else if (groupByRoom) {
    // Same order as the Rooms screen, then what belongs to no room
    const groups = [...rooms, { id: null, name: 'Whole house' }].map(room => ({
      name: room.name,
      chores: chores.filter(c => (c.room_id || null) === room.id),
    }));
    listHtml = groups.filter(group => group.chores.length).map(group => `
      <section>
        <h2>${esc(group.name)}</h2>
        <div class="rows">${group.chores.map(renderSettingsChoreRow).join('')}</div>
      </section>
    `).join('');
  } else {
    listHtml = `<div class="rows">${chores.map(renderSettingsChoreRow).join('')}</div>`;
  }

  const renderOptions = (items, selected) => items.map(item => `
    <option value="${item.id}" ${selected === item.id ? 'selected' : ''}>${esc(item.name)}</option>
  `).join('');

  setContent(`
    ${renderBack('settings', 'Settings')}
    <h1>All chores</h1>
    <div class="actions">
      <button class="text-btn" data-key="add-chore"
        onclick="openChoreCreator(_settingsChoresFilters.room_id || null)">New chore</button>
    </div>
    <div class="filters">
      <select id="chores-filter-room" class="form-select" data-key="filter-room" aria-label="Room"
        onchange="onSettingsChoresFilterChange()">
        <option value="">All rooms</option>
        ${renderOptions(rooms, _settingsChoresFilters.room_id)}
      </select>
      <select id="chores-filter-category" class="form-select" data-key="filter-category" aria-label="Category"
        onchange="onSettingsChoresFilterChange()">
        <option value="">All categories</option>
        ${renderOptions(categories, _settingsChoresFilters.category_id)}
      </select>
    </div>
    ${listHtml}
  `);
}

function renderSettingsChoreRow(chore) {
  return renderLinkRow({
    name: chore.name,
    meta: [
      esc(chore.category_name),
      formatMinutes(chore.estimated_minutes),
      formatInterval(chore.interval_days),
    ].filter(Boolean).join(', '),
    key: `chore-${chore.id}`,
    onclick: `openChoreEditor('${chore.id}')`,
  });
}

// Checklist Management

async function removeChoreFromChecklist(choreId) {
  try {
    await api(`/checklists/${currentId}/chores/${choreId}`, { method: 'DELETE' });
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't remove the chore", err);
  }
}

let _pendingChecklistAdds = new Set();

async function openChecklistChoreAdder() {
  _pendingChecklistAdds = new Set();
  try {
    const allChores = await api('/chores');
    // Filter to chores not already in the checklist
    const available = allChores.filter(c => !_currentChecklist.chores.some(own => own.id === c.id));
    showChecklistChoreAdder(available);
  } catch (err) {
    showError("Couldn't load chores", err);
  }
}

function showChecklistChoreAdder(chores) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'checklist-adder-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'checklist-adder-sheet';

  // Group by room
  const groups = {};
  chores.forEach(c => {
    const roomName = c.room ? c.room.name : 'Whole house';
    if (!groups[roomName]) groups[roomName] = [];
    groups[roomName].push(c);
  });

  const groupsHtml = Object.entries(groups).map(([roomName, roomChores]) => `
    <h2 class="chore-picker-room">${esc(roomName)}</h2>
    ${roomChores.map(c => `
      <label class="chore-picker-item chore-picker-item-selectable">
        <input type="checkbox" class="chore-picker-checkbox" onchange="toggleChecklistChoreSelection('${c.id}')">
        <span class="chore-picker-info">
          <span class="chore-picker-name">${c.name}</span>
          <span class="chore-picker-meta">${formatMinutes(c.estimated_minutes)}, ${formatInterval(c.interval_days)}</span>
        </span>
      </label>
    `).join('')}
  `).join('');

  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Add chores</div>
    ${chores.length === 0 ? `
      <div class="modal-subtitle">All chores are already in this list.</div>
    ` : groupsHtml}
    <div class="modal-buttons" style="margin-top: var(--space-lg);">
      <button class="modal-btn modal-btn-primary" id="checklist-adder-confirm-btn" disabled onclick="confirmChecklistChoreAdd()">Add 0</button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissChecklistAdder()">Cancel</button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissChecklistAdder);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
  });
}

function toggleChecklistChoreSelection(choreId) {
  if (_pendingChecklistAdds.has(choreId)) {
    _pendingChecklistAdds.delete(choreId);
  } else {
    _pendingChecklistAdds.add(choreId);
  }
  const btn = document.getElementById('checklist-adder-confirm-btn');
  if (btn) {
    const count = _pendingChecklistAdds.size;
    btn.textContent = `Add ${count}`;
    btn.disabled = count === 0;
  }
}

async function confirmChecklistChoreAdd() {
  const choreIds = Array.from(_pendingChecklistAdds);
  if (choreIds.length === 0) return;
  dismissChecklistAdder();
  try {
    await api(`/checklists/${currentId}/chores/bulk`, {
      method: 'POST',
      body: JSON.stringify({ chore_ids: choreIds }),
    });
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't add chores to this list", err);
  }
}

function dismissChecklistAdder() {
  const overlay = document.getElementById('checklist-adder-overlay');
  const sheet = document.getElementById('checklist-adder-sheet');
  if (!overlay) return;
  overlay.classList.remove('visible');
  sheet.classList.remove('visible');
  setTimeout(() => { overlay.remove(); sheet.remove(); }, 300);
}

// Create / Edit / Delete a checklist

function showChecklistForm(checklist) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'checklist-form-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'checklist-form-sheet';
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">${checklist ? 'Edit list' : 'New list'}</div>

    <div class="form-group">
      <label class="form-label" for="checklist-form-name">Name</label>
      <input type="text" id="checklist-form-name" class="form-input"
        value="${esc(checklist?.name)}" placeholder="e.g. Parents visiting" autocomplete="off" />
    </div>

    <div class="form-group">
      <label class="form-label" for="checklist-form-desc">Description, if you like</label>
      <input type="text" id="checklist-form-desc" class="form-input"
        value="${esc(checklist?.description)}" autocomplete="off" />
    </div>

    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary" onclick="submitChecklistForm('${checklist?.id || ''}')">
        ${checklist ? 'Save changes' : 'Make list'}
      </button>
      ${checklist ? `
        <button class="modal-btn chore-delete-btn" onclick="confirmDeleteChecklist()">Delete list</button>
      ` : ''}
      <button class="modal-btn modal-btn-tertiary" onclick="dismissChecklistForm()">Cancel</button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissChecklistForm);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
    if (!checklist) document.getElementById('checklist-form-name')?.focus();
  });
}

async function submitChecklistForm(checklistId) {
  const nameInput = document.getElementById('checklist-form-name');
  const name = nameInput.value.trim();
  const description = document.getElementById('checklist-form-desc').value.trim();
  if (!name) {
    nameInput.focus();
    nameInput.style.borderColor = 'var(--late)';
    return;
  }

  try {
    if (checklistId) {
      await api(`/checklists/${checklistId}`, {
        method: 'PUT',
        body: JSON.stringify({ name, description }),
      });
      refreshCurrentView();
    } else {
      const list = await api('/checklists', {
        method: 'POST',
        body: JSON.stringify({ name, description, chore_ids: [] }),
      });
      loadView('lists', list.id); // Straight in, to add chores
    }
    dismissChecklistForm();
  } catch (err) {
    showError("Couldn't save this list", err);
  }
}

function confirmDeleteChecklist() {
  document.getElementById('checklist-form-sheet').innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Delete this list?</div>
    <div class="modal-subtitle">${esc(_currentChecklist.name)} will be gone for good. Its chores stay.</div>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary chore-delete-btn" onclick="deleteChecklist()">Yes, delete</button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissChecklistForm()">Cancel</button>
    </div>
  `;
}

async function deleteChecklist() {
  try {
    await api(`/checklists/${_currentChecklist.id}`, { method: 'DELETE' });
    dismissChecklistForm();
    loadView('lists');
  } catch (err) {
    showError("Couldn't delete this list", err);
  }
}

function dismissChecklistForm() {
  const overlay = document.getElementById('checklist-form-overlay');
  const sheet = document.getElementById('checklist-form-sheet');
  if (!overlay) return;
  overlay.classList.remove('visible');
  sheet.classList.remove('visible');
  setTimeout(() => { overlay.remove(); sheet.remove(); }, 300);
}

// Chore Management (Create / Edit / Delete)

async function openChoreEditor(choreId) {
  try {
    const [chore, rooms, categories] = await Promise.all([
      api(`/chores/${choreId}`),
      api('/rooms'),
      api('/categories'),
    ]);
    showChoreForm(chore, rooms, categories);
  } catch (err) {
    showError("Couldn't load chore for editing", err);
  }
}

async function openChoreCreator(roomId = null) {
  try {
    const [rooms, categories] = await Promise.all([
      api('/rooms'),
      api('/categories'),
    ]);
    showChoreForm(null, rooms, categories, roomId);
  } catch (err) {
    showError("Couldn't load rooms", err);
  }
}

function showChoreForm(chore, rooms, categories, defaultRoomId = null) {
  const isEdit = !!chore;
  _editingChore = chore || null;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'chore-form-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.id = 'chore-form-sheet';

  const selectedRoom = chore ? chore.room_id : defaultRoomId;
  const roomOptions = rooms.map(r =>
    `<option value="${r.id}" ${selectedRoom === r.id ? 'selected' : ''}>${r.name}</option>`
  ).join('');

  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">${isEdit ? 'Edit chore' : 'New chore'}</div>

    <div class="form-group">
      <label class="form-label">Name</label>
      <input type="text" id="chore-form-name" class="form-input"
        value="${chore ? chore.name.replace(/"/g, '&quot;') : ''}"
        placeholder="e.g. Vacuum living room"
        autocomplete="off" />
    </div>

    <div class="form-group">
      <label class="form-label">Room</label>
      <select id="chore-form-room" class="form-select">
        <option value="" ${!selectedRoom ? 'selected' : ''}>Whole house</option>
        ${roomOptions}
      </select>
    </div>

    <div class="form-group">
      <label class="form-label">Category</label>
      <select id="chore-form-category" class="form-select">
        ${categories.map(c =>
          `<option value="${c.id}" ${(chore ? chore.category_id : categories[0]?.id) === c.id ? 'selected' : ''}>${c.name}</option>`
        ).join('')}
      </select>
    </div>

    <div class="form-group">
      <label class="form-label">During vacation</label>
      <select id="chore-form-vacation-override" class="form-select">
        <option value="" ${!chore || !chore.vacation_override ? 'selected' : ''}>Same as its category</option>
        <option value="force_pause" ${chore && chore.vacation_override === 'force_pause' ? 'selected' : ''}>Always waits</option>
        <option value="force_exclude" ${chore && chore.vacation_override === 'force_exclude' ? 'selected' : ''}>Never waits</option>
      </select>
    </div>

    <div class="form-group">
      <label class="form-label">Repeat every</label>
      <div class="duration-input-group">
        <button class="duration-btn" onclick="stepFormValue('chore-form-interval', -1)">−</button>
        <input type="number" id="chore-form-interval" class="duration-input"
          value="${chore ? chore.interval_days : 7}" min="1" inputmode="numeric" />
        <button class="duration-btn" onclick="stepFormValue('chore-form-interval', 1)">+</button>
      </div>
      <div class="form-hint">days</div>
    </div>

    <div class="form-group">
      <label class="form-label">Takes about</label>
      <div class="duration-input-group">
        <button class="duration-btn" onclick="stepFormValue('chore-form-duration', -5)">−</button>
        <input type="number" id="chore-form-duration" class="duration-input"
          value="${chore ? chore.estimated_minutes : 15}" min="1" inputmode="numeric" />
        <button class="duration-btn" onclick="stepFormValue('chore-form-duration', 5)">+</button>
      </div>
      <div class="form-hint">minutes</div>
    </div>

    <div class="modal-buttons" style="margin-top: var(--space-lg);">
      <button class="modal-btn modal-btn-primary" onclick="submitChoreForm('${chore ? chore.id : ''}', ${isEdit})">
        ${isEdit ? 'Save changes' : 'Add chore'}
      </button>
      ${isEdit ? `
        <button class="modal-btn modal-btn-secondary chore-delete-btn" onclick="confirmDeleteChore()">
          Delete chore
        </button>
      ` : ''}
      <button class="modal-btn modal-btn-tertiary" onclick="dismissChoreForm()">
        Cancel
      </button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissChoreForm);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
    if (!isEdit) {
      const nameInput = document.getElementById('chore-form-name');
      if (nameInput) nameInput.focus();
    }
  });
}

function stepFormValue(inputId, delta) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const current = parseInt(input.value, 10) || 0;
  input.value = Math.max(1, current + delta);
}

async function submitChoreForm(choreId, isEdit) {
  const name = document.getElementById('chore-form-name')?.value?.trim();
  const roomId = document.getElementById('chore-form-room')?.value || null;
  const categoryId = document.getElementById('chore-form-category')?.value;
  const intervalDays = parseInt(document.getElementById('chore-form-interval')?.value, 10);
  const estimatedMinutes = parseInt(document.getElementById('chore-form-duration')?.value, 10);
  const vacationOverride = document.getElementById('chore-form-vacation-override')?.value || null;

  if (!name) {
    const nameInput = document.getElementById('chore-form-name');
    if (nameInput) { nameInput.focus(); nameInput.style.borderColor = 'var(--late)'; }
    return;
  }

  const body = {
    name,
    room_id: roomId || null,
    category_id: categoryId,
    interval_days: intervalDays,
    estimated_minutes: estimatedMinutes,
    vacation_override: vacationOverride,
  };

  try {
    if (isEdit) {
      await api(`/chores/${choreId}`, { method: 'PUT', body: JSON.stringify(body) });
    } else {
      await api('/chores', { method: 'POST', body: JSON.stringify(body) });
    }
    dismissChoreForm();
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't save chore", err);
  }
}

function confirmDeleteChore() {
  if (!_editingChore) return;
  const sheet = document.getElementById('chore-form-sheet');
  if (!sheet) return;
  const name = _editingChore.name.replace(/"/g, '&quot;');
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Delete chore?</div>
    <div class="modal-subtitle">"${name}" and its completion history will be removed permanently.</div>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary chore-delete-btn" onclick="deleteChore()">
        Yes, delete
      </button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissChoreForm()">
        Cancel
      </button>
    </div>
  `;
}

async function deleteChore() {
  if (!_editingChore) return;
  const choreId = _editingChore.id;
  try {
    await api(`/chores/${choreId}`, { method: 'DELETE' });
    dismissChoreForm();
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't delete chore", err);
    dismissChoreForm();
  }
}

function dismissChoreForm() {
  const overlay = document.getElementById('chore-form-overlay');
  const sheet = document.getElementById('chore-form-sheet');
  if (!overlay) return;
  _editingChore = null;
  overlay.classList.remove('visible');
  sheet.classList.remove('visible');
  setTimeout(() => { overlay.remove(); sheet.remove(); }, 300);
}
