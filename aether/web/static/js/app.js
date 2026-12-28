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

// Icon system - curated line icons (matching the bottom-nav style) that
// replace emoji as the storage format for room/category/checklist icons.
// Keys are stored as plain strings in the DB (e.g. room.icon = "sofa").
// renderIcon() falls back to printing the raw string for any value that
// isn't a known key, so rooms/checklists created before this change (with
// an emoji icon) keep rendering exactly as they did.
const ICON_SVGS = {
  // UI icons
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><path d="M12 9v4"></path><path d="M12 17h.01"></path></svg>',
  vacation: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"></rect><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="3" y1="13" x2="21" y2="13"></line></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>',
  play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 3 20 12 6 21 6 3"></polygon></svg>',
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41L11 3.83A2 2 0 0 0 9.59 3.24L4 3a1 1 0 0 0-1 1l.24 5.59a2 2 0 0 0 .59 1.41l9.58 9.58a2 2 0 0 0 2.83 0l4.35-4.35a2 2 0 0 0 0-2.82z"></path><circle cx="7.5" cy="7.5" r="1"></circle></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>',
  chevronRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>',
  // Room icons
  door: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="1"></rect><circle cx="14" cy="12" r="1"></circle></svg>',
  walk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2"></circle><path d="M12 7v5l-3 8"></path><path d="M12 12l3 8"></path><path d="M9 11l6-1"></path></svg>',
  sofa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 12h20v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"></path><line x1="4" y1="18" x2="4" y2="20"></line><line x1="20" y1="18" x2="20" y2="20"></line></svg>',
  dining: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2s2-.9 2-2V2"></path><path d="M5 11v11"></path><path d="M19 2c-1.5 0-3 2-3 6s1.5 6 3 6 0-4 0-6-1.5-6 0-6z"></path><path d="M19 14v8"></path></svg>',
  bed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 18v-6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v6"></path><path d="M2 18v2"></path><path d="M22 18v2"></path><path d="M4 10V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4"></path><line x1="2" y1="14" x2="22" y2="14"></line></svg>',
  shower: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4a4 4 0 0 1 8 0v2"></path><path d="M12 6h6a2 2 0 0 1 2 2v1"></path><line x1="3" y1="12" x2="21" y2="12"></line><line x1="7" y1="16" x2="7" y2="16.01"></line><line x1="12" y1="16" x2="12" y2="16.01"></line><line x1="17" y1="16" x2="17" y2="16.01"></line><line x1="9" y1="20" x2="9" y2="20.01"></line><line x1="15" y1="20" x2="15" y2="20.01"></line></svg>',
  toilet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h8v6a4 4 0 0 1-4 4 4 4 0 0 1-4-4z"></path><path d="M6 13h12l-1.2 7.2a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.8z"></path></svg>',
  pan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="12" r="7"></circle><line x1="21" y1="12" x2="17" y2="12"></line></svg>',
  box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"></path><path d="M3 8v8l9 5 9-5V8"></path><line x1="12" y1="13" x2="12" y2="21"></line></svg>',
  leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 4 13c0-5 4-9 11-11 1 6-2 10-4 10s-3-2-3-4"></path><path d="M4 13c0 4 3 7 7 7"></path></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
  // Category icons
  vacuum: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3v6"></path><path d="M9 9a5 5 0 0 1 5 5v7H9"></path><circle cx="6" cy="21" r="1"></circle><path d="M9 21H5"></path></svg>',
  mop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="2" x2="12" y2="14"></line><path d="M6 14h12l1 6a1 1 0 0 1-1 2H6a1 1 0 0 1-1-2z"></path></svg>',
  dust: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="8" r="1"></circle><circle cx="12" cy="5" r="1"></circle><circle cx="17" cy="9" r="1"></circle><path d="M4 16c3-2 6-2 8 0s5 2 8 0"></path><path d="M4 20c3-2 6-2 8 0s5 2 8 0"></path></svg>',
  declutter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="9" width="12" height="12" rx="1"></rect><path d="M17 13l4-4-4-4"></path><line x1="21" y1="9" x2="9" y2="9"></line></svg>',
  clean: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4"></path><path d="M12 17v4"></path><path d="M3 12h4"></path><path d="M17 12h4"></path><path d="M5.6 5.6l2.8 2.8"></path><path d="M15.6 15.6l2.8 2.8"></path><path d="M18.4 5.6l-2.8 2.8"></path><path d="M8.4 15.6l-2.8 2.8"></path></svg>',
  wash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2s7 8 7 13a7 7 0 0 1-14 0c0-5 7-13 7-13z"></path></svg>',
  wipe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"></rect><path d="M8 12c1-1 2-1 3 0s2 1 3 0 2-1 3 0"></path></svg>',
  maintain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.8 2.8-2-2z"></path></svg>',
  // Checklist icons
  clipboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="12" height="18" rx="2"></rect><rect x="9" y="1.5" width="6" height="3" rx="1"></rect><line x1="9" y1="11" x2="15" y2="11"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>',
  broom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l6-6"></path><path d="M9 15l7-7 3 3-7 7z"></path><path d="M16 8l3-3"></path><path d="M4 20l2-6"></path></svg>',
  party: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21l4-9 9-9"></path><path d="M12 3l2 2"></path><path d="M16 7l2 2"></path><path d="M8 15l2 2"></path><circle cx="18" cy="4" r="1"></circle><circle cx="20" cy="9" r="1"></circle><circle cx="15" cy="4" r="1"></circle></svg>',
  plane: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L2 9l7 3 3 7 10-17z"></path></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"></path></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"></circle><line x1="12" y1="2" x2="12" y2="4"></line><line x1="12" y1="20" x2="12" y2="22"></line><line x1="4.2" y1="4.2" x2="5.6" y2="5.6"></line><line x1="18.4" y1="18.4" x2="19.8" y2="19.8"></line><line x1="2" y1="12" x2="4" y2="12"></line><line x1="20" y1="12" x2="22" y2="12"></line><line x1="4.2" y1="19.8" x2="5.6" y2="18.4"></line><line x1="18.4" y1="5.6" x2="19.8" y2="4.2"></line></svg>',
  tree: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L6 10h3l-5 7h6v5h4v-5h6l-5-7h3z"></path></svg>',
  flower: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.5"></circle><circle cx="12" cy="6" r="2.5"></circle><circle cx="12" cy="18" r="2.5"></circle><circle cx="6" cy="12" r="2.5"></circle><circle cx="18" cy="12" r="2.5"></circle><line x1="12" y1="18" x2="12" y2="22"></line></svg>',
};

const ROOM_ICON_KEYS = ['door', 'walk', 'sofa', 'dining', 'bed', 'shower', 'toilet', 'pan', 'box', 'leaf', 'home', 'tag'];
const CATEGORY_ICON_KEYS = ['vacuum', 'mop', 'dust', 'declutter', 'clean', 'wash', 'wipe', 'maintain', 'tag'];
const CHECKLIST_ICON_KEYS = ['clipboard', 'home', 'broom', 'sofa', 'shower', 'leaf', 'party', 'plane', 'moon', 'sun', 'tree', 'flower'];

// Renders a stored icon value. Known keys render as line-icon SVGs; any
// other value (e.g. an emoji saved before this system existed) is printed
// as-is so older data keeps displaying without a forced migration.
function renderIcon(key, extraClass = '') {
  if (key && ICON_SVGS[key]) {
    return `<span class="icon ${extraClass}">${ICON_SVGS[key]}</span>`;
  }
  return `<span class="icon icon-emoji ${extraClass}">${key || ''}</span>`;
}

// State
let currentView = 'home';
let currentId = null; // The open room, checklist, settings page or room-by-room category
let currentChecklistId = null;
let _editingChore = null; // Chore currently open in the edit form
let _currentChecklistChoreIds = new Set(); // IDs of chores in the open checklist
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
function askAboutChore(result, onDone = () => {}) {
  const { chore } = result;
  const askDuration = () => {
    if (result.ask_about_duration) {
      showDurationConfirmation(chore.id, chore.name, chore.estimated_minutes, onDone);
    } else {
      onDone();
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

// Tick from a checklist
async function completeChore(choreId) {
  try {
    const result = await api(`/chores/${choreId}/complete`, { method: 'POST', keepalive: true });
    askAboutChore(result, refreshCurrentView);
  } catch (err) {
    showError("Couldn't save that tick", err);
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

function renderRow(chore, showRoom = true) {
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
      <button class="tick" data-key="tick-${chore.id}" onclick="${toggle}"
        aria-pressed="${chore.done_today}" aria-label="${esc(chore.name)} done">
        <span class="tick-circle">${chore.done_today ? ICON_SVGS.check : ''}</span>
      </button>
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
  setContent(`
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

    ${renderRounds(home)}

    ${home.rooms.length ? `
      <section>
        <h2>Rooms to freshen up</h2>
        <div class="gauges">${home.rooms.map(room => renderGauge(room)).join('')}</div>
      </section>
    ` : ''}

    ${home.big_jobs.length ? `
      <section>
        <h2>When you have an afternoon</h2>
        <div class="rows">${home.big_jobs.map(c => renderRow(c)).join('')}</div>
      </section>
    ` : ''}
  `);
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
        ${rooms.map((room, i) => `
          <div class="row">
            <span class="row-text"><span class="row-name">${esc(room.name)}</span></span>
            <button class="icon-btn" data-key="up-${room.id}" ${i === 0 ? 'disabled' : ''}
              onclick="moveRoom('${room.id}', -1)" aria-label="Move ${esc(room.name)} up">${ICON_SVGS.up}</button>
            <button class="icon-btn" data-key="down-${room.id}" ${i === rooms.length - 1 ? 'disabled' : ''}
              onclick="moveRoom('${room.id}', 1)" aria-label="Move ${esc(room.name)} down">${ICON_SVGS.down}</button>
          </div>
        `).join('')}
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
    const tracked = chores.map(trackChore);
    const open = tracked.filter(c => !c.done_today);
    // Grouped once, so a tick doesn't move the row away
    _roomGroups = [
      { title: 'To do now', chores: open.filter(c => c.due_in_days <= 0) },
      { title: 'Coming up', chores: open.filter(c => c.due_in_days > 0 && c.due_in_days <= 3) },
      { title: 'Later', chores: open.filter(c => c.due_in_days > 3) },
      { title: 'Done today', chores: tracked.filter(c => c.done_today) },
    ].filter(group => group.chores.length);
    renderRoomDetail();
  });
}

function renderRoomDetail() {
  const room = _currentRoom;
  setContent(`
    <a href="#rooms" class="back-link" data-key="back" onclick="loadView('rooms'); return false;">Rooms</a>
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

    ${_roomGroups.map(group => `
      <section>
        <h2>${group.title}</h2>
        <div class="rows">${group.chores.map(c => renderRow(c, false)).join('')}</div>
      </section>
    `).join('') || '<div class="empty-state"><p>No chores in this room yet</p></div>'}
  `);
}

// Room Management (Create / Edit / Delete / Pause)

let _selectedRoomIcon = 'home';

function showRoomForm(room) {
  const isEdit = !!room;
  _selectedRoomIcon = room ? room.icon : 'home';

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'room-form-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet chore-form-sheet';
  sheet.id = 'room-form-sheet';

  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">${isEdit ? 'Edit room' : 'New room'}</div>

    <div class="form-group">
      <label class="form-label">Icon</label>
      <div class="icon-picker">
        ${ROOM_ICON_KEYS.map(icon => `
          <button class="icon-picker-btn ${icon === _selectedRoomIcon ? 'selected' : ''}"
            data-icon="${icon}" onclick="selectRoomIcon('${icon}')">${renderIcon(icon)}</button>
        `).join('')}
      </div>
    </div>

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

function selectRoomIcon(icon) {
  _selectedRoomIcon = icon;
  const sheet = document.getElementById('room-form-sheet');
  if (!sheet) return;
  sheet.querySelectorAll('.icon-picker-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.icon === icon);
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
      await api(`/rooms/${roomId}?${new URLSearchParams({ name, icon: _selectedRoomIcon })}`, { method: 'PUT' });
    } else {
      await api('/rooms', {
        method: 'POST',
        body: JSON.stringify({ name, icon: _selectedRoomIcon }),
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
  const html = `
    <div class="view-header">
      <h1>Lists</h1>
      <button class="icon-btn" onclick="showCreateChecklistForm()" title="New checklist">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="5" x2="12" y2="19"></line>
          <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
      </button>
    </div>

    ${lists.length > 0 ? lists.map(list => {
      const statParts = [];
      if (list.overdue_count > 0) statParts.push(`${list.overdue_count} need attention`);
      if (list.remaining_minutes > 0) statParts.push(`~${list.remaining_minutes} min to complete`);
      return `
      <a href="#" class="card" style="display: block; margin-bottom: var(--space-md); text-decoration: none; color: inherit;"
         onclick="loadView('lists', '${list.id}'); return false;">
        <div class="title">${renderIcon(list.icon)} ${list.name}</div>
        ${list.description ? `<div class="caption mt-sm">${list.description}</div>` : ''}
        ${statParts.length > 0 ? `<div class="caption mt-sm" style="color:var(--muted)">${statParts.join(' · ')}</div>` : ''}
      </a>
    `}).join('') : `
      <div class="empty-state">
        <div class="empty-state-icon">${ICON_SVGS.clipboard}</div>
        <div class="empty-state-text">No checklists yet</div>
      </div>
    `}
  `;

  appContent.innerHTML = html;
}

// Checklist Detail
function loadChecklistDetail(checklistId) {
  currentChecklistId = checklistId;
  return showWhenLoaded('this list', () => api(`/checklists/${checklistId}`), renderChecklistDetail);
}

function renderChecklistDetail(checklist) {
  _currentChecklist = checklist;
  // Track which chores are already in this checklist (for the adder picker)
  _currentChecklistChoreIds = new Set(checklist.chores.map(c => c.id));

  const html = `
    <div class="view-header">
      <a href="#" class="back-btn" onclick="loadView('lists'); return false;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
        Lists
      </a>
      <div style="display:flex;gap:var(--space-sm)">
        <button class="icon-btn" onclick="showEditChecklistForm(_currentChecklist)" title="Edit checklist">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>
        <button class="icon-btn" onclick="openChecklistChoreAdder()" title="Add chore">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </button>
        <button class="icon-btn" onclick="deleteChecklist(_currentChecklist.id, _currentChecklist.name)" title="Delete checklist" style="color:var(--late)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
            <path d="M10 11v6"></path>
            <path d="M14 11v6"></path>
            <path d="M9 6V4h6v2"></path>
          </svg>
        </button>
      </div>
    </div>

    <div class="checklist-header">
      <div class="title">${renderIcon(checklist.icon)} ${checklist.name}</div>
      <div class="caption">${checklist.description}</div>
      <div class="checklist-meta">
        <span>~${checklist.remaining_minutes} min to complete</span>
        <span>${checklist.overdue_count} need attention</span>
      </div>
    </div>

    <div id="checklist-items">
      ${checklist.chores.length === 0 ? `
        <div class="empty-state" style="padding: var(--space-xl) 0;">
          <div class="empty-state-icon">+</div>
          <div class="empty-state-text">Tap + to add chores</div>
        </div>
      ` : [...checklist.chores].sort((a, b) => a.days_until_due - b.days_until_due).map(chore => {
        const isDone = !chore.is_overdue && chore.days_until_due > 0;
        return `
          <div class="checklist-item ${isDone ? 'done' : ''}" data-chore-id="${chore.id}">
            <div class="checklist-check ${isDone ? 'done' : ''}" onclick="completeChore('${chore.id}')">
              ${isDone ? `
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              ` : ''}
            </div>
            <div class="checklist-item-info">
              <div class="checklist-item-name">${chore.name}</div>
              <div class="checklist-item-meta">
                ${chore.room_name || 'Whole house'} · ${formatDue(chore.due_in_days).toLowerCase()}
              </div>
            </div>
            <button class="checklist-remove-btn" onclick="removeChoreFromChecklist('${chore.id}')" title="Remove from list">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
        `;
      }).join('')}
    </div>
  `;

  appContent.innerHTML = html;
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
  const html = `
    <h1>Settings</h1>

    <div class="section-header">
      <span class="section-title">Personalize</span>
    </div>
    <div class="settings-panel">
      <label class="form-label" for="settings-household-name">Your name</label>
      <input type="text" id="settings-household-name" class="form-input"
        placeholder="Used in the Home greeting" autocomplete="off"
        value="${(appSettings.household_name || '').replace(/"/g, '&quot;')}"
        onblur="saveHouseholdName()" />
    </div>

    <div class="section-header" style="margin-top: var(--space-lg);">
      <span class="section-title">Manage</span>
    </div>
    <a href="#" class="settings-row" onclick="loadView('settings', 'categories'); return false;">
      <span>Categories</span>
      ${ICON_SVGS.chevronRight}
    </a>
    <a href="#" class="settings-row" onclick="loadView('settings', 'chores'); return false;">
      <span>All chores</span>
      ${ICON_SVGS.chevronRight}
    </a>

    <div class="section-header" style="margin-top: var(--space-lg);">
      <span class="section-title">Vacation mode</span>
    </div>
    <div class="settings-panel">
      <div class="settings-panel-status">
        ${status.is_active
          ? `${ICON_SVGS.vacation} Active &mdash; ${formatVacationDays(status.days_elapsed)} paused`
          : `${ICON_SVGS.vacation} Not active`}
      </div>
      <div class="modal-buttons" style="margin-top: var(--space-md);">
        ${status.is_active
          ? `<button class="modal-btn modal-btn-secondary" onclick="showEndVacationModal()">End vacation</button>`
          : `<button class="modal-btn modal-btn-secondary" onclick="showStartVacationModal()">Start vacation</button>`}
      </div>
    </div>
    <a href="#" class="settings-row" onclick="loadView('settings', 'vacation-history'); return false;">
      <span>Vacation history</span>
      ${ICON_SVGS.chevronRight}
    </a>
  `;

  appContent.innerHTML = html;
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
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function renderSettingsVacationHistoryView(entries) {
  const html = `
    <div class="view-header">
      <a href="#" class="back-btn" onclick="loadView('settings'); return false;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
        Vacation history
      </a>
    </div>

    ${entries.length === 0 ? `
      <div class="empty-state">
        <div class="empty-state-icon">${ICON_SVGS.vacation}</div>
        <div class="empty-state-text">No vacations logged yet</div>
      </div>
    ` : entries.map(e => `
      <div class="settings-panel" style="margin-bottom: var(--space-sm);">
        <div class="settings-panel-status">
          ${formatVacationDate(e.started_at)} &ndash; ${formatVacationDate(e.ended_at)}
        </div>
        <div class="caption mt-sm">${formatVacationDays(e.days_elapsed)} &middot; ${e.chores_affected} chore${e.chores_affected === 1 ? '' : 's'} paused</div>
      </div>
    `).join('')}
  `;

  appContent.innerHTML = html;
}

// Category Management

let _selectedCategoryIcon = 'tag';
let _categoriesCache = [];
let _currentCategory = null;

function loadSettingsCategoriesView() {
  return showWhenLoaded('categories', () => api('/categories'), (categories) => {
    _categoriesCache = categories;
    renderSettingsCategoriesView(categories);
  });
}

function renderSettingsCategoriesView(categories) {
  const html = `
    <div class="view-header">
      <a href="#" class="back-btn" onclick="loadView('settings'); return false;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
        Categories
      </a>
      <button class="icon-btn" onclick="showCategoryForm(null)" title="Add category">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="5" x2="12" y2="19"></line>
          <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
      </button>
    </div>
    <div class="caption mb-lg">The switch decides whether a category pauses during vacation mode. Edit a category to tick it off room by room on Home.</div>

    ${categories.map((cat, i) => `
      <div class="category-row">
        <span class="category-row-icon">${renderIcon(cat.icon)}</span>
        <span class="category-row-name">${cat.name}</span>
        <label class="switch" title="Pauses by default on vacation">
          <input type="checkbox" ${cat.is_vacation_pausable_default ? 'checked' : ''}
            onchange="toggleCategoryPausable('${cat.id}', this.checked)">
          <span class="switch-track"></span>
        </label>
        <div class="category-row-reorder">
          <button class="icon-btn" ${i === 0 ? 'disabled' : ''} onclick="moveCategory('${cat.id}', -1)">${ICON_SVGS.up}</button>
          <button class="icon-btn" ${i === categories.length - 1 ? 'disabled' : ''} onclick="moveCategory('${cat.id}', 1)">${ICON_SVGS.down}</button>
        </div>
        <button class="icon-btn" onclick='showCategoryForm(${JSON.stringify(cat)})' title="Edit category">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path>
          </svg>
        </button>
      </div>
    `).join('')}
  `;

  appContent.innerHTML = html;
}

async function toggleCategoryPausable(categoryId, checked) {
  try {
    await api(`/categories/${categoryId}`, {
      method: 'PUT',
      body: JSON.stringify({ is_vacation_pausable_default: checked }),
    });
    const cat = _categoriesCache.find(c => c.id === categoryId);
    if (cat) cat.is_vacation_pausable_default = checked;
  } catch (err) {
    showError("Couldn't update category", err);
    loadSettingsCategoriesView();
  }
}

async function moveCategory(categoryId, direction) {
  const index = _categoriesCache.findIndex(c => c.id === categoryId);
  const swapWith = index + direction;
  if (index < 0 || swapWith < 0 || swapWith >= _categoriesCache.length) return;

  const reordered = [..._categoriesCache];
  [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
  _categoriesCache = reordered;
  renderSettingsCategoriesView(_categoriesCache);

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

function showCategoryForm(category) {
  const isEdit = !!category;
  _currentCategory = category || null;
  _selectedCategoryIcon = category ? category.icon : 'tag';

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'category-form-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet chore-form-sheet';
  sheet.id = 'category-form-sheet';

  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">${isEdit ? 'Edit category' : 'New category'}</div>

    <div class="form-group">
      <label class="form-label">Icon</label>
      <div class="icon-picker">
        ${CATEGORY_ICON_KEYS.map(icon => `
          <button class="icon-picker-btn ${icon === _selectedCategoryIcon ? 'selected' : ''}"
            data-icon="${icon}" onclick="selectCategoryIcon('${icon}')">${renderIcon(icon)}</button>
        `).join('')}
      </div>
    </div>

    <div class="form-group">
      <label class="form-label">Name</label>
      <input type="text" id="category-form-name" class="form-input"
        value="${category ? category.name.replace(/"/g, '&quot;') : ''}"
        placeholder="e.g. Polish"
        autocomplete="off" />
    </div>

    <div class="form-group">
      <label class="form-label" style="display:flex;align-items:center;justify-content:space-between;">
        Pauses by default on vacation
        <label class="switch">
          <input type="checkbox" id="category-form-pausable" ${!category || category.is_vacation_pausable_default ? 'checked' : ''}>
          <span class="switch-track"></span>
        </label>
      </label>
    </div>

    <div class="form-group">
      <label class="form-label" style="display:flex;align-items:center;justify-content:space-between;">
        Tick off room by room on Home
        <label class="switch">
          <input type="checkbox" id="category-form-rounds" ${category?.room_by_room ? 'checked' : ''}>
          <span class="switch-track"></span>
        </label>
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

function selectCategoryIcon(icon) {
  _selectedCategoryIcon = icon;
  const sheet = document.getElementById('category-form-sheet');
  if (!sheet) return;
  sheet.querySelectorAll('.icon-picker-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.icon === icon);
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
    icon: _selectedCategoryIcon,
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
    listHtml = `
      <div class="empty-state">
        <div class="empty-state-icon">${ICON_SVGS.check}</div>
        <div class="empty-state-text">No chores match these filters</div>
      </div>
    `;
  } else if (groupByRoom) {
    const groups = {};
    chores.forEach(c => {
      const roomName = c.room ? c.room.name : 'Whole house';
      if (!groups[roomName]) groups[roomName] = [];
      groups[roomName].push(c);
    });
    listHtml = Object.entries(groups).map(([roomName, roomChores]) => `
      <div class="chore-picker-room">${roomName}</div>
      ${roomChores.map(c => renderSettingsChoreRow(c)).join('')}
    `).join('');
  } else {
    listHtml = chores.map(c => renderSettingsChoreRow(c)).join('');
  }

  const roomOptions = rooms.map(r => `<option value="${r.id}" ${_settingsChoresFilters.room_id === r.id ? 'selected' : ''}>${r.name}</option>`).join('');
  const categoryOptions = categories.map(c => `<option value="${c.id}" ${_settingsChoresFilters.category_id === c.id ? 'selected' : ''}>${c.name}</option>`).join('');

  const html = `
    <div class="view-header">
      <a href="#" class="back-btn" onclick="loadView('settings'); return false;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
        All chores
      </a>
      <button class="icon-btn" onclick="openChoreCreator()" title="Add chore">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="5" x2="12" y2="19"></line>
          <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
      </button>
    </div>

    <div class="chores-filter-bar">
      <select id="chores-filter-room" class="form-select" onchange="onSettingsChoresFilterChange()">
        <option value="">All rooms</option>
        <option value="" disabled>&mdash;</option>
        ${roomOptions}
      </select>
      <select id="chores-filter-category" class="form-select" onchange="onSettingsChoresFilterChange()">
        <option value="">All categories</option>
        ${categoryOptions}
      </select>
    </div>

    <div id="settings-chore-list">
      ${listHtml}
    </div>
  `;

  appContent.innerHTML = html;
}

function renderSettingsChoreRow(chore) {
  return `
    <button class="chore-picker-item" onclick="openChoreEditor('${chore.id}')">
      <span class="chore-picker-name">${chore.name}</span>
      <span class="chore-picker-meta">${chore.category_name || ''} &middot; ${chore.estimated_minutes} min &middot; every ${chore.interval_days}d</span>
    </button>
  `;
}

// Checklist Management

async function removeChoreFromChecklist(choreId) {
  try {
    await api(`/checklists/${currentChecklistId}/chores/${choreId}`, { method: 'DELETE' });
    loadChecklistDetail(currentChecklistId);
  } catch (err) {
    showError("Couldn't remove chore from checklist", err);
  }
}

let _pendingChecklistAdds = new Set();

async function openChecklistChoreAdder() {
  _pendingChecklistAdds = new Set();
  try {
    const allChores = await api('/chores');
    // Filter to chores not already in the checklist
    const available = allChores.filter(c => !_currentChecklistChoreIds.has(c.id));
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
  sheet.className = 'modal-sheet chore-form-sheet';
  sheet.id = 'checklist-adder-sheet';

  // Group by room
  const groups = {};
  chores.forEach(c => {
    const roomName = c.room ? c.room.name : 'Whole house';
    if (!groups[roomName]) groups[roomName] = [];
    groups[roomName].push(c);
  });

  const groupsHtml = Object.entries(groups).map(([roomName, roomChores]) => `
    <div class="chore-picker-room">${roomName}</div>
    ${roomChores.map(c => `
      <label class="chore-picker-item chore-picker-item-selectable">
        <input type="checkbox" class="chore-picker-checkbox" onchange="toggleChecklistChoreSelection('${c.id}')">
        <span class="chore-picker-info">
          <span class="chore-picker-name">${c.name}</span>
          <span class="chore-picker-meta">${c.estimated_minutes} min · every ${c.interval_days}d</span>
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
    await api(`/checklists/${currentChecklistId}/chores/bulk`, {
      method: 'POST',
      body: JSON.stringify({ chore_ids: choreIds }),
    });
    loadChecklistDetail(currentChecklistId);
  } catch (err) {
    showError("Couldn't add chores to checklist", err);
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

// Create Checklist

let _selectedChecklistIcon = 'clipboard';

function showCreateChecklistForm() {
  _selectedChecklistIcon = 'clipboard';

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'checklist-form-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet chore-form-sheet';
  sheet.id = 'checklist-form-sheet';

  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">New checklist</div>

    <div class="form-group">
      <label class="form-label">Icon</label>
      <div class="icon-picker">
        ${CHECKLIST_ICON_KEYS.map(icon => `
          <button class="icon-picker-btn ${icon === _selectedChecklistIcon ? 'selected' : ''}"
            data-icon="${icon}" onclick="selectChecklistIcon('${icon}')">${renderIcon(icon)}</button>
        `).join('')}
      </div>
    </div>

    <div class="form-group">
      <label class="form-label">Name</label>
      <input type="text" id="checklist-form-name" class="form-input"
        placeholder="e.g. Parents visiting"
        autocomplete="off" />
    </div>

    <div class="form-group">
      <label class="form-label">Description <span style="color:var(--muted);font-size:var(--font-size-caption);">(optional)</span></label>
      <input type="text" id="checklist-form-desc" class="form-input"
        placeholder="e.g. Get the house ready for guests"
        autocomplete="off" />
    </div>

    <div class="modal-buttons" style="margin-top: var(--space-lg);">
      <button class="modal-btn modal-btn-primary" onclick="submitCreateChecklist()">Create</button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissChecklistForm()">Cancel</button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissChecklistForm);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
    const nameInput = document.getElementById('checklist-form-name');
    if (nameInput) nameInput.focus();
  });
}

function selectChecklistIcon(icon) {
  _selectedChecklistIcon = icon;
  document.querySelectorAll('.icon-picker-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.icon === icon);
  });
}

async function submitCreateChecklist() {
  const name = document.getElementById('checklist-form-name')?.value?.trim();
  const description = document.getElementById('checklist-form-desc')?.value?.trim() || '';

  if (!name) {
    const nameInput = document.getElementById('checklist-form-name');
    if (nameInput) { nameInput.focus(); nameInput.style.borderColor = 'var(--late)'; }
    return;
  }

  try {
    const newList = await api('/checklists', {
      method: 'POST',
      body: JSON.stringify({ name, description, icon: _selectedChecklistIcon, chore_ids: [] }),
    });
    dismissChecklistForm();
    // Navigate straight into the new checklist so user can add chores
    loadView('lists', newList.id);
  } catch (err) {
    showError("Couldn't create checklist", err);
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

// Edit Checklist

function showEditChecklistForm(checklist) {
  _selectedChecklistIcon = checklist.icon || 'clipboard';

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'checklist-form-overlay';

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet chore-form-sheet';
  sheet.id = 'checklist-form-sheet';

  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-title">Edit checklist</div>

    <div class="form-group">
      <label class="form-label">Icon</label>
      <div class="icon-picker">
        ${CHECKLIST_ICON_KEYS.map(icon => `
          <button class="icon-picker-btn ${icon === _selectedChecklistIcon ? 'selected' : ''}"
            data-icon="${icon}" onclick="selectChecklistIcon('${icon}')">${renderIcon(icon)}</button>
        `).join('')}
      </div>
    </div>

    <div class="form-group">
      <label class="form-label">Name</label>
      <input type="text" id="checklist-form-name" class="form-input"
        value="${checklist.name.replace(/"/g, '&quot;')}"
        autocomplete="off" />
    </div>

    <div class="form-group">
      <label class="form-label">Description <span style="color:var(--muted);font-size:var(--font-size-caption);">(optional)</span></label>
      <input type="text" id="checklist-form-desc" class="form-input"
        value="${(checklist.description || '').replace(/"/g, '&quot;')}"
        autocomplete="off" />
    </div>

    <div class="modal-buttons" style="margin-top: var(--space-lg);">
      <button class="modal-btn modal-btn-primary" onclick="submitEditChecklist('${checklist.id}')">Save</button>
      <button class="modal-btn modal-btn-tertiary" onclick="dismissChecklistForm()">Cancel</button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(sheet);
  overlay.addEventListener('click', dismissChecklistForm);

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
    const nameInput = document.getElementById('checklist-form-name');
    if (nameInput) nameInput.focus();
  });
}

async function submitEditChecklist(checklistId) {
  const name = document.getElementById('checklist-form-name')?.value?.trim();
  const description = document.getElementById('checklist-form-desc')?.value?.trim() || '';

  if (!name) {
    const nameInput = document.getElementById('checklist-form-name');
    if (nameInput) { nameInput.focus(); nameInput.style.borderColor = 'var(--late)'; }
    return;
  }

  try {
    await api(`/checklists/${checklistId}`, {
      method: 'PUT',
      body: JSON.stringify({ name, description, icon: _selectedChecklistIcon }),
    });
    dismissChecklistForm();
    loadChecklistDetail(checklistId);
  } catch (err) {
    showError("Couldn't update checklist", err);
  }
}

async function deleteChecklist(checklistId, checklistName) {
  if (!confirm(`Delete "${checklistName}"? This cannot be undone.`)) return;

  try {
    await api(`/checklists/${checklistId}`, { method: 'DELETE' });
    loadView('lists');
  } catch (err) {
    showError("Couldn't delete checklist", err);
  }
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
  sheet.className = 'modal-sheet chore-form-sheet';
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
      <label class="form-label">Vacation pausing</label>
      <select id="chore-form-vacation-override" class="form-select">
        <option value="" ${!chore || !chore.vacation_override ? 'selected' : ''}>Use category default</option>
        <option value="force_pause" ${chore && chore.vacation_override === 'force_pause' ? 'selected' : ''}>Always pause</option>
        <option value="force_exclude" ${chore && chore.vacation_override === 'force_exclude' ? 'selected' : ''}>Never pause</option>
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

// Expose functions globally
window.loadHomeView = loadHomeView;
window.loadRoomsView = loadRoomsView;
window.loadListsView = loadListsView;
window.loadRoomDetail = loadRoomDetail;
window.loadChecklistDetail = loadChecklistDetail;
window.toggleChore = toggleChore;
window.toggleRound = toggleRound;
window.toggleTimeChoice = toggleTimeChoice;
window.chooseTime = chooseTime;
window.refreshCurrentView = refreshCurrentView;
window.completeChore = completeChore;
window.confirmDuration = confirmDuration;
window.dismissDurationModal = dismissDurationModal;
window.showDurationAdjust = showDurationAdjust;
window.stepDuration = stepDuration;
window.submitDurationAdjust = submitDurationAdjust;
window.showIntervalConfirmation = showIntervalConfirmation;
window.showIntervalAdjust = showIntervalAdjust;
window.stepInterval = stepInterval;
window.submitIntervalAdjust = submitIntervalAdjust;
window.confirmInterval = confirmInterval;
window.dismissIntervalModal = dismissIntervalModal;
window.openChoreEditor = openChoreEditor;
window.openChoreCreator = openChoreCreator;
window.stepFormValue = stepFormValue;
window.submitChoreForm = submitChoreForm;
window.confirmDeleteChore = confirmDeleteChore;
window.deleteChore = deleteChore;
window.dismissChoreForm = dismissChoreForm;
window.removeChoreFromChecklist = removeChoreFromChecklist;
window.openChecklistChoreAdder = openChecklistChoreAdder;
window.toggleChecklistChoreSelection = toggleChecklistChoreSelection;
window.confirmChecklistChoreAdd = confirmChecklistChoreAdd;
window.dismissChecklistAdder = dismissChecklistAdder;
window.showCreateChecklistForm = showCreateChecklistForm;
window.selectChecklistIcon = selectChecklistIcon;
window.submitCreateChecklist = submitCreateChecklist;
window.dismissChecklistForm = dismissChecklistForm;
window.showEditChecklistForm = showEditChecklistForm;
window.submitEditChecklist = submitEditChecklist;
window.deleteChecklist = deleteChecklist;
window.showStartVacationModal = showStartVacationModal;
window.confirmStartVacation = confirmStartVacation;
window.showEndVacationModal = showEndVacationModal;
window.confirmEndVacation = confirmEndVacation;
window.dismissVacationModal = dismissVacationModal;
window.toggleRoomsEditMode = toggleRoomsEditMode;
window.moveRoom = moveRoom;
window.showRoomForm = showRoomForm;
window.selectRoomIcon = selectRoomIcon;
window.submitRoomForm = submitRoomForm;
window.confirmDeleteRoom = confirmDeleteRoom;
window.deleteRoomConfirmed = deleteRoomConfirmed;
window.dismissRoomForm = dismissRoomForm;
window.showPauseRoomModal = showPauseRoomModal;
window.confirmPauseRoom = confirmPauseRoom;
window.showUnpauseRoomModal = showUnpauseRoomModal;
window.confirmUnpauseRoom = confirmUnpauseRoom;
window.dismissRoomPauseModal = dismissRoomPauseModal;
window.loadView = loadView;
window.toggleCategoryPausable = toggleCategoryPausable;
window.moveCategory = moveCategory;
window.showCategoryForm = showCategoryForm;
window.selectCategoryIcon = selectCategoryIcon;
window.submitCategoryForm = submitCategoryForm;
window.confirmDeleteCategory = confirmDeleteCategory;
window.deleteCategoryConfirmed = deleteCategoryConfirmed;
window.dismissCategoryForm = dismissCategoryForm;
window.onSettingsChoresFilterChange = onSettingsChoresFilterChange;
window.saveHouseholdName = saveHouseholdName;
