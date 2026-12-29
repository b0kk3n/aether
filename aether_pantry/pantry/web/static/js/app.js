/**
 * Aether Pantry
 * Main application JavaScript
 *
 * Looks and behaves like the sibling Aether app (see docs/DESIGN_SYSTEM.md),
 * but is written separately, with no shared code.
 */

// When served via HA ingress, window.AETHER_PANTRY_BASE is injected server-side.
// Fallback: derive the base from the current page URL (works when
// X-Ingress-Path is not forwarded - the browser URL already contains the
// ingress prefix, e.g. /api/hassio_ingress/TOKEN/).
const API_BASE = (window.AETHER_PANTRY_BASE != null && window.AETHER_PANTRY_BASE !== '')
    ? window.AETHER_PANTRY_BASE + '/api'
    : window.location.pathname.replace(/\/+$/, '') + '/api';

const ICON_SVGS = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"></path></svg>',
  chevronRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>',
};

const STATUSES = ['in_stock', 'low', 'out'];
const STATUS_SHORT = { in_stock: 'In', low: 'Low', out: 'Out' };
const STATUS_LABELS = { in_stock: 'In stock', low: 'Low', out: 'Out' };
const MAX_INTERVAL_DAYS = 3650; // Same limit as IntervalDays in core/models.py

// State
let currentView = 'grocery';
let currentId = null; // The open list or settings page
let _shop = null; // Grocery: { items, low, vacation }
let _pantry = null; // Products: { products, categories, suggestions }
let _list = null; // The open list
let _removingFromList = false;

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
const PLACE_KEY = 'aether-pantry-place';
const PLACE_MAX_AGE_MS = 10 * 60 * 1000;

function readPlace() {
  const match = location.hash.match(/^#(grocery|products|lists|settings)(?:\/([\w-]+))?$/);
  if (match) return { view: match[1], id: match[2] || null };
  try {
    const saved = JSON.parse(sessionStorage.getItem(PLACE_KEY));
    if (saved && Date.now() - saved.at < PLACE_MAX_AGE_MS) return saved;
  } catch (_) {
    // Storage can be blocked - the grocery list is a fine place to start
  }
  return { view: 'grocery', id: null };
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
    closeSheet();
    const place = readPlace();
    loadView(place.view, place.id, null);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
  });

  // A phone can keep the app open in the background for days. Coming back
  // to it, show how things are now. An open form is left alone.
  let hiddenAt = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      savePlace();
    } else if (hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000 && !_sheet) {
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
    case 'grocery':
      return loadGroceryView();
    case 'products':
      return loadProductsView();
    case 'lists':
      return id ? loadListDetail(id) : loadListsView();
    case 'settings':
      if (id === 'categories') return loadCategoriesView();
      if (id === 'vacation-history') return loadVacationHistoryView();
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
async function api(endpoint, { method = 'GET', body } = {}) {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    // A change still gets saved when the app is closed right after a tap
    keepalive: method !== 'GET',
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

  return response.status === 204 ? null : response.json();
}

// Short message at the bottom of the screen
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
function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function countInWords(n) {
  const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
  return words[n] || String(n);
}

function formatVacationDays(days) {
  if (days < 1) return 'less than a day';
  return plural(Math.floor(days), 'day');
}

function formatInterval(days) {
  return days === 1 ? 'Every day' : `Every ${days} days`;
}

// Calendar days from today, so "tomorrow" means tomorrow
function daysUntil(iso) {
  const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((startOfDay(new Date(iso)) - startOfDay(new Date())) / 86400000);
}

function describeInterval(product) {
  if (!product.interval_days) return '';
  const every = formatInterval(product.interval_days);
  if (product.effective_status !== 'in_stock') {
    // Turned low by itself, rather than by someone looking
    return product.status === 'in_stock' ? `${every}, time to check` : every;
  }
  const days = daysUntil(product.next_due);
  if (days <= 0) return `${every}, low today`;
  return `${every}, low ${days === 1 ? 'tomorrow' : `in ${days} days`}`;
}

function describeCounts(out, low) {
  return [
    out ? `<span class="late">${out} out</span>` : '',
    low ? `${low} low` : '',
  ].filter(Boolean).join(', ');
}

function renderStatus(status) {
  return status === 'out' ? '<span class="late">Out</span>' : STATUS_LABELS[status];
}

// Changing things

// One object per product and per grocery line, shared by every place that
// shows it.
const _products = new Map();
const _items = new Map();

function track(known, fresh) {
  const existing = known.get(fresh.id);
  if (!existing) {
    known.set(fresh.id, fresh);
    return fresh;
  }
  // A tap that is still being saved is newer than what the server sent
  if (!existing.saving) Object.assign(existing, fresh);
  return existing;
}

function paintCurrentView() {
  if (currentView === 'grocery' && _shop) renderGroceryView();
  else if (currentView === 'products' && _pantry) renderProductsView();
  else if (currentView === 'lists' && currentId && _list?.id === currentId) renderListDetail();
}

// Shows a change at once and saves it in the background. Another tap while the
// first is still saving is picked up when that one finishes. If saving fails,
// everything goes back to what the server last confirmed.
async function change(thing, changes, save, failed) {
  if (navigator.vibrate) navigator.vibrate(10);
  if (thing.saving) {
    Object.assign(thing, changes);
    thing.next = save;
    paintCurrentView();
    return;
  }

  let confirmed = { ...thing };
  Object.assign(thing, changes);
  thing.saving = true;
  thing.next = save;
  paintCurrentView();
  try {
    while (thing.next) {
      const send = thing.next;
      const wanted = { ...thing };
      thing.next = null;
      const fresh = await send();
      confirmed = { ...wanted, ...fresh };
      if (!thing.next) Object.assign(thing, fresh);
    }
  } catch (err) {
    Object.assign(thing, confirmed);
    showError(failed, err);
  } finally {
    thing.saving = false;
    thing.next = null;
  }
  paintCurrentView();
}

function setStatus(productId, status) {
  const product = _products.get(productId);
  if (!product) return;
  change(
    product,
    { status, effective_status: status },
    () => api(`/products/${productId}/status`, { method: 'PATCH', body: { status } }),
    `${product.name} wasn't saved`
  );
}

function toggleItem(itemId) {
  const item = _items.get(itemId);
  if (!item) return;
  const done = !item.done;
  change(
    item,
    { done },
    () => api(`/grocery-list/${itemId}/${done ? 'check-off' : 'undo'}`, { method: 'POST' }),
    done ? `${item.raw_text} wasn't saved, so it's not ticked` : `Couldn't undo ${item.raw_text}`
  );
}

// Swiping a grocery line to the right ticks it off
function initSwipe() {
  let row = null;
  let startX = 0;
  let startY = 0;
  let distance = 0;
  let swiped = false;

  appContent.addEventListener('touchstart', (e) => {
    row = e.touches.length === 1 ? e.target.closest('.row[data-item-id]:not(.done)') : null;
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
    if (e.type === 'touchend' && distance > 80) toggleItem(row.dataset.itemId);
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

// Replaces part of the screen, keeping keyboard focus on the same control
function setContent(html, target = appContent) {
  const active = document.activeElement;
  const key = target.contains(active) ? active.dataset.key : null;
  target.innerHTML = html;
  if (key) target.querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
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

function renderStatusPicker(product) {
  return `
    <div class="status" role="group" aria-label="${esc(product.name)}">
      ${STATUSES.map(status => `
        <button class="status-${status}" data-key="${status}-${product.id}"
          aria-pressed="${product.effective_status === status}" aria-label="${STATUS_LABELS[status]}"
          onclick="setStatus('${product.id}', '${status}')">${STATUS_SHORT[status]}</button>
      `).join('')}
    </div>
  `;
}

function renderProductRow(product, { meta = '', removable = false } = {}) {
  return `
    <div class="row">
      <button class="row-text" data-key="text-${product.id}" onclick="openProductForm('${product.id}')"
        aria-label="Edit ${esc(product.name)}">
        <span class="row-name">${esc(product.name)}</span>
        ${meta ? `<span class="row-meta">${meta}</span>` : ''}
      </button>
      ${removable ? `
        <button class="icon-btn" data-key="remove-${product.id}" onclick="removeFromList('${product.id}')"
          aria-label="Take ${esc(product.name)} off this list">${ICON_SVGS.close}</button>
      ` : renderStatusPicker(product)}
    </div>
  `;
}

// Grocery View

function loadGroceryView() {
  return showWhenLoaded('your grocery list', () => Promise.all([
    api('/grocery-list'),
    api('/products/needing-attention'),
    api('/vacation'),
  ]), ([items, low, vacation]) => {
    _shop = {
      items: items.map(item => track(_items, { ...item, done: false })),
      low: low.map(product => track(_products, product)),
      vacation,
    };
    renderGroceryView();
  });
}

// The form is drawn once and then left alone, so a tick or a save never
// closes the keyboard or eats what you're typing.
function renderGroceryView() {
  if (!document.getElementById('shop-form')) {
    appContent.innerHTML = `
      <div class="home">
        <div class="home-column">
          <div id="shop-heading"></div>
          <form class="add-form" id="shop-form" onsubmit="addItem(); return false;">
            <input type="text" id="shop-input" class="form-input" placeholder="Add anything"
              aria-label="Add to the list" maxlength="200" autocomplete="off" enterkeyhint="done">
            <button class="modal-btn">Add</button>
          </form>
          <div id="shop-items"></div>
        </div>
        <div class="home-column" id="shop-low"></div>
      </div>
    `;
  }

  const { items, vacation } = _shop;
  const listed = new Set(items.map(i => i.product_id));
  const low = _shop.low.filter(p => p.effective_status !== 'in_stock' && !listed.has(p.id));
  const open = items.filter(i => !i.done).length;

  let heading = `${countInWords(open)} ${open === 1 ? 'thing' : 'things'}<br>to buy`;
  if (items.length === 0) heading = 'Nothing to buy';
  else if (open === 0) heading = 'All done';

  setContent(`
    <h1>${heading}</h1>
    ${vacation.is_active ? '<p class="subtitle">Vacation mode is on</p>' : ''}
    ${items.length && low.length ? `
      <button class="text-btn narrow-only" data-key="low" onclick="showLow()">${low.length} more running low</button>
    ` : ''}
  `, document.getElementById('shop-heading'));

  setContent(items.length ? `
    <div class="rows">${items.map(renderItemRow).join('')}</div>
  ` : '', document.getElementById('shop-items'));

  setContent(low.length ? `
    <section>
      <h2>Running low</h2>
      <div class="rows">
        ${low.map(p => `
          <div class="row">
            <button class="row-text" data-key="text-${p.id}" onclick="openProductForm('${p.id}')"
              aria-label="Edit ${esc(p.name)}">
              <span class="row-name">${esc(p.name)}</span>
              <span class="row-meta">${renderStatus(p.effective_status)}</span>
            </button>
            <button class="text-btn row-action" data-key="add-${p.id}" onclick="addLowProduct('${p.id}')"
              aria-label="Add ${esc(p.name)} to the list">Add</button>
          </div>
        `).join('')}
      </div>
    </section>
  ` : '', document.getElementById('shop-low'));
}

function renderItemRow(item) {
  const toggle = `toggleItem('${item.id}')`;
  const status = item.linked_product_effective_status;
  const meta = item.done ? 'Done, tap to undo' : status ? renderStatus(status) : '';
  return `
    <div class="row ${item.done ? 'done' : ''}" data-item-id="${item.id}">
      <button class="row-text" data-key="text-${item.id}"
        onclick="${item.done ? toggle : `showItemOptions('${item.id}')`}"
        aria-label="${item.done ? 'Undo' : 'Options for'} ${esc(item.raw_text)}">
        <span class="row-name">${esc(item.raw_text)}</span>
        ${meta ? `<span class="row-meta">${meta}</span>` : ''}
      </button>
      <button class="tick" data-key="tick-${item.id}" onclick="${toggle}"
        aria-pressed="${!!item.done}" aria-label="${esc(item.raw_text)} done">
        <span class="tick-circle">${item.done ? ICON_SVGS.check : ''}</span>
      </button>
    </div>
  `;
}

function showLow() {
  document.getElementById('shop-low').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Puts a line the server returned on screen, without moving the others
function showItem(item) {
  const known = _shop.items.find(i => i.id === item.id);
  if (known) return false;
  _shop.items.push(track(_items, { ...item, done: false }));
  paintCurrentView();
  return true;
}

async function addItem() {
  const input = document.getElementById('shop-input');
  const text = input.value.trim();
  input.focus();
  if (!text) return;
  input.value = '';
  try {
    const item = await api('/grocery-list', { method: 'POST', body: { raw_text: text } });
    if (!showItem(item)) showNotice(`${item.raw_text} is already on the list.`);
  } catch (err) {
    if (!input.value) input.value = text;
    showError(`Couldn't add ${text}`, err);
  }
}

async function addLowProduct(productId) {
  try {
    showItem(await api(`/grocery-list/from-product/${productId}`, { method: 'POST' }));
  } catch (err) {
    showError(`Couldn't add ${_products.get(productId).name}`, err);
  }
}

function showItemOptions(itemId) {
  const item = _items.get(itemId);
  openSheet(`
    <h2 class="modal-title">${esc(item.raw_text)}</h2>
    <div class="modal-buttons">
      <button class="modal-btn" onclick="removeItem('${itemId}')">Take off the list</button>
      ${item.product_id ? `
        <button class="modal-btn" onclick="openProductForm('${item.product_id}')">Edit product</button>
      ` : ''}
      <button class="modal-btn modal-btn-tertiary" onclick="closeSheet()">Cancel</button>
    </div>
  `);
}

async function removeItem(itemId) {
  closeSheet();
  try {
    await api(`/grocery-list/${itemId}`, { method: 'DELETE' });
    _shop.items = _shop.items.filter(i => i.id !== itemId);
    paintCurrentView();
  } catch (err) {
    showError(`Couldn't take ${_items.get(itemId).raw_text} off the list`, err);
  }
}

// Products View

function loadProductsView() {
  return showWhenLoaded('your products', () => Promise.all([
    api('/products'),
    api('/categories'),
    api('/products/interval-suggestions'),
  ]), ([products, categories, suggestions]) => {
    _pantry = { products: products.map(p => track(_products, p)), categories, suggestions };
    renderProductsView();
  });
}

function groupByCategory(products, categories) {
  return [{ id: null, name: 'No category' }, ...categories]
    .map(category => ({ name: category.name, products: products.filter(p => p.category_id === category.id) }))
    .filter(group => group.products.length);
}

function renderProductsView() {
  const { products, categories, suggestions } = _pantry;
  const count = (status) => products.filter(p => p.effective_status === status).length;
  setContent(`
    <h1>Products</h1>
    ${products.length ? `
      <p class="subtitle">${describeCounts(count('out'), count('low')) || 'Everything in stock'}</p>
    ` : ''}
    <div class="actions">
      <button class="text-btn" data-key="add-product" onclick="openProductForm()">New product</button>
    </div>

    ${suggestions.length ? `
      <section>
        <h2>You buy these regularly</h2>
        <p class="hint">Set a reminder, and a product turns low by itself when it's time to check.</p>
        <div class="rows">
          ${suggestions.map(s => `
            <div class="row">
              <span class="row-text">
                <span class="row-name">${esc(s.product_name)}</span>
                <span class="row-meta">About ${formatInterval(s.suggested_interval_days).toLowerCase()}</span>
              </span>
              <button class="text-btn row-action" data-key="accept-${s.product_id}"
                onclick="acceptSuggestion('${s.product_id}', ${s.suggested_interval_days})"
                aria-label="Set a reminder for ${esc(s.product_name)}">Set</button>
              <button class="icon-btn" data-key="dismiss-${s.product_id}" onclick="dismissSuggestion('${s.product_id}')"
                aria-label="Not for ${esc(s.product_name)}">${ICON_SVGS.close}</button>
            </div>
          `).join('')}
        </div>
      </section>
    ` : ''}

    ${groupByCategory(products, categories).map(group => `
      <section>
        <h2>${esc(group.name)}</h2>
        <div class="rows">
          ${group.products.map(p => renderProductRow(p, { meta: describeInterval(p) })).join('')}
        </div>
      </section>
    `).join('') || '<div class="empty-state"><p>Add what you always want in the house</p></div>'}
  `);
}

async function acceptSuggestion(productId, days) {
  try {
    await api(`/products/${productId}`, { method: 'PUT', body: { interval_days: days } });
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't set the reminder", err);
  }
}

async function dismissSuggestion(productId) {
  try {
    await api(`/products/${productId}/interval-suggestion/dismiss`, { method: 'POST' });
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't dismiss this", err);
  }
}

// Without an id it's a new product
async function openProductForm(productId = null) {
  let product = null;
  let categories = [];
  try {
    [product, categories] = await Promise.all([
      productId ? api(`/products/${productId}`) : null,
      api('/categories'),
    ]);
  } catch (err) {
    showError("Couldn't open this product", err);
    return;
  }

  openSheet(`
    <h2 class="modal-title">${product ? 'Edit product' : 'New product'}</h2>
    <form onsubmit="submitProductForm('${product?.id || ''}'); return false;">
      ${renderNameField(product?.name, 'e.g. Olive oil')}

      <div class="form-group">
        <label class="form-label" for="form-category">Category</label>
        <select id="form-category" class="form-select">
          <option value="">No category</option>
          ${categories.map(c => `
            <option value="${esc(c.id)}" ${c.id === product?.category_id ? 'selected' : ''}>${esc(c.name)}</option>
          `).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label" for="form-interval">Turns low by itself after</label>
        <div class="duration-input-group">
          <button type="button" class="duration-btn" onclick="stepInterval(-1)" aria-label="Fewer days">−</button>
          <input type="number" id="form-interval" class="duration-input" inputmode="numeric"
            min="1" max="${MAX_INTERVAL_DAYS}" placeholder="Never" value="${product?.interval_days || ''}">
          <button type="button" class="duration-btn" onclick="stepInterval(1)" aria-label="More days">+</button>
        </div>
        <p class="form-hint">days. Leave it empty for never</p>
      </div>

      <div class="modal-buttons">
        <button class="modal-btn modal-btn-primary">${product ? 'Save changes' : 'Add product'}</button>
        ${product ? `
          <button type="button" class="modal-btn delete-btn" onclick="confirmDeleteProduct('${product.id}')">Delete product</button>
        ` : ''}
        <button type="button" class="modal-btn modal-btn-tertiary" onclick="closeSheet()">Cancel</button>
      </div>
    </form>
  `, { focusName: !product });
}

function stepInterval(delta) {
  const input = document.getElementById('form-interval');
  const days = (parseInt(input.value, 10) || 0) + delta;
  input.value = days < 1 ? '' : Math.min(days, MAX_INTERVAL_DAYS);
}

async function submitProductForm(productId) {
  const name = readNameField();
  if (!name) return;
  const body = {
    name,
    category_id: document.getElementById('form-category').value || null,
    interval_days: parseInt(document.getElementById('form-interval').value, 10) || null,
  };
  try {
    await api(productId ? `/products/${productId}` : '/products', { method: productId ? 'PUT' : 'POST', body });
    closeSheet();
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't save this product", err);
  }
}

function confirmDeleteProduct(productId) {
  confirmDelete('Delete this product?',
    `${document.getElementById('form-name').defaultValue} will be gone for good, also from your lists.`,
    `deleteProduct('${productId}')`);
}

async function deleteProduct(productId) {
  try {
    await api(`/products/${productId}`, { method: 'DELETE' });
    closeSheet();
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't delete this product", err);
  }
}

// Lists View

function loadListsView() {
  return showWhenLoaded('your lists', () => api('/checklists'), renderListsView);
}

function renderListsView(lists) {
  setContent(`
    <h1>Lists</h1>
    <div class="actions">
      <button class="text-btn" data-key="add-list" onclick="openListForm()">New list</button>
    </div>
    ${lists.length ? `
      <div class="rows">
        ${lists.map(list => {
          const empty = list.out_count + list.low_count + list.in_stock_count === 0;
          return renderLinkRow({
            name: list.name,
            meta: [
              esc(list.description),
              empty ? 'No products yet' : describeCounts(list.out_count, list.low_count) || 'Everything in stock',
            ].filter(Boolean).join('<br>'),
            key: `list-${list.id}`,
            onclick: `loadView('lists', '${list.id}')`,
          });
        }).join('')}
      </div>
    ` : '<div class="empty-state"><p>Make a list of products you check together, like the market or breakfast</p></div>'}
  `);
}

// The order is set when the list opens and stays put while you tap
function loadListDetail(listId) {
  return showWhenLoaded('this list', () => api(`/checklists/${listId}`), (list) => {
    if (_list?.id !== list.id || list.products.length === 0) _removingFromList = false;
    list.products = list.products.map(p => track(_products, p));
    _list = list;
    renderListDetail();
  });
}

function toggleListRemoving() {
  _removingFromList = !_removingFromList;
  renderListDetail();
}

function renderListDetail() {
  const { name, description, products } = _list;
  const count = (status) => products.filter(p => p.effective_status === status).length;
  setContent(`
    ${renderBack('lists', 'Lists')}
    <h1>${esc(name)}</h1>
    ${description || products.length ? `
      <p class="subtitle">
        ${description ? `${esc(description)}<br>` : ''}
        ${products.length ? describeCounts(count('out'), count('low')) || 'Everything in stock' : ''}
      </p>
    ` : ''}
    <div class="actions">
      ${_removingFromList ? '' : `
        <button class="text-btn" data-key="add-products" onclick="openProductPicker()">Add products</button>
        <button class="text-btn" data-key="edit-list" onclick="openListForm(_list)">Edit list</button>
      `}
      ${products.length ? `
        <button class="text-btn" data-key="remove-products" onclick="toggleListRemoving()">
          ${_removingFromList ? 'Done' : 'Take products off'}
        </button>` : ''}
    </div>
    ${products.length ? `
      <div class="rows">
        ${products.map(p => renderProductRow(p, {
          meta: esc(p.category_name),
          removable: _removingFromList,
        })).join('')}
      </div>
    ` : '<div class="empty-state"><p>No products on this list yet</p></div>'}
  `);
}

async function removeFromList(productId) {
  try {
    await api(`/checklists/${_list.id}/products/${productId}`, { method: 'DELETE' });
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't take this product off the list", err);
  }
}

async function openProductPicker() {
  let products;
  let categories;
  try {
    [products, categories] = await Promise.all([api('/products'), api('/categories')]);
  } catch (err) {
    showError("Couldn't load your products", err);
    return;
  }
  const own = new Set(_list.products.map(p => p.id));
  const groups = groupByCategory(products.filter(p => !own.has(p.id)), categories);
  const nothingLeft = products.length
    ? 'All your products are on this list already.'
    : "You don't have any products yet. Add them under Products first.";

  openSheet(`
    <h2 class="modal-title">Add products</h2>
    ${groups.length ? groups.map(group => `
      <h3 class="picker-group">${esc(group.name)}</h3>
      ${group.products.map(p => `
        <label class="picker-item">
          <input type="checkbox" class="picker-checkbox" value="${p.id}" onchange="updatePickerButton()">
          <span>${esc(p.name)}</span>
        </label>
      `).join('')}
    `).join('') : `<p class="modal-subtitle">${nothingLeft}</p>`}
    <div class="modal-buttons picker-buttons">
      ${groups.length ? `
        <button class="modal-btn modal-btn-primary" id="picker-add" disabled onclick="addPickedProducts()">Add</button>
      ` : ''}
      <button class="modal-btn modal-btn-tertiary" onclick="closeSheet()">${groups.length ? 'Cancel' : 'Close'}</button>
    </div>
  `);
}

function readPicked() {
  return [...document.querySelectorAll('.picker-checkbox:checked')].map(box => box.value);
}

function updatePickerButton() {
  const count = readPicked().length;
  const button = document.getElementById('picker-add');
  button.textContent = count ? `Add ${count}` : 'Add';
  button.disabled = count === 0;
}

async function addPickedProducts() {
  try {
    await api(`/checklists/${_list.id}/products/bulk`, { method: 'POST', body: { product_ids: readPicked() } });
    closeSheet();
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't add these products", err);
  }
}

function openListForm(list = null) {
  openSheet(`
    <h2 class="modal-title">${list ? 'Edit list' : 'New list'}</h2>
    <form onsubmit="submitListForm('${list?.id || ''}'); return false;">
      ${renderNameField(list?.name, 'e.g. Market')}
      <div class="form-group">
        <label class="form-label" for="form-description">Description, if you like</label>
        <input type="text" id="form-description" class="form-input" value="${esc(list?.description)}" autocomplete="off">
      </div>
      <div class="modal-buttons">
        <button class="modal-btn modal-btn-primary">${list ? 'Save changes' : 'Make list'}</button>
        ${list ? `
          <button type="button" class="modal-btn delete-btn" onclick="confirmDeleteList()">Delete list</button>
        ` : ''}
        <button type="button" class="modal-btn modal-btn-tertiary" onclick="closeSheet()">Cancel</button>
      </div>
    </form>
  `, { focusName: !list });
}

async function submitListForm(listId) {
  const name = readNameField();
  if (!name) return;
  const body = { name, description: document.getElementById('form-description').value.trim() };
  try {
    const saved = await api(listId ? `/checklists/${listId}` : '/checklists', { method: listId ? 'PUT' : 'POST', body });
    closeSheet();
    if (listId) refreshCurrentView();
    else loadView('lists', saved.id); // Straight in, to add products
  } catch (err) {
    showError("Couldn't save this list", err);
  }
}

function confirmDeleteList() {
  confirmDelete('Delete this list?', `${_list.name} will be gone for good. Its products stay.`, 'deleteList()');
}

async function deleteList() {
  try {
    await api(`/checklists/${_list.id}`, { method: 'DELETE' });
    closeSheet();
    loadView('lists');
  } catch (err) {
    showError("Couldn't delete this list", err);
  }
}

// Settings

function loadSettingsView() {
  return showWhenLoaded('settings', () => api('/vacation'), renderSettingsView);
}

function renderSettingsView(vacation) {
  setContent(`
    <h1>Settings</h1>
    <div class="rows">
      ${renderLinkRow({
        name: 'Categories', key: 'categories', meta: 'Fridge, spices, cleaning: how Products is grouped',
        onclick: "loadView('settings', 'categories')",
      })}
    </div>

    <section>
      <h2>Vacation mode</h2>
      <p class="hint">${vacation.is_active
        ? `On for ${formatVacationDays(vacation.days_elapsed)}. Nothing turns low by itself until you're back.`
        : 'Off. Turn it on when you leave, and nothing turns low by itself while you\'re away.'}</p>
      <div class="actions">
        ${vacation.is_active
          ? '<button class="text-btn" data-key="vacation" onclick="endVacation()">I\'m back</button>'
          : '<button class="text-btn" data-key="vacation" onclick="startVacation()">Turn on</button>'}
        <button class="text-btn" data-key="history" onclick="loadView('settings', 'vacation-history')">Past vacations</button>
      </div>
    </section>
  `);
}

async function startVacation() {
  try {
    await api('/vacation/start', { method: 'POST' });
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't start vacation mode", err);
  }
}

async function endVacation() {
  try {
    const result = await api('/vacation/end', { method: 'POST' });
    refreshCurrentView();
    showNotice(result.products_affected
      ? `Welcome back. ${plural(result.products_affected, 'product')} waited for you.`
      : 'Welcome back.');
  } catch (err) {
    showError("Couldn't end vacation mode", err);
  }
}

function loadVacationHistoryView() {
  return showWhenLoaded('past vacations', () => api('/vacation/history'), renderVacationHistoryView);
}

function renderVacationHistoryView(entries) {
  const format = (iso) => new Date(iso)
    .toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  setContent(`
    ${renderBack('settings', 'Settings')}
    <h1>Past vacations</h1>
    ${entries.length ? `
      <div class="rows">
        ${entries.map(entry => `
          <div class="row">
            <span class="row-text">
              <span class="row-name">${format(entry.started_at)} to ${format(entry.ended_at)}</span>
              <span class="row-meta">${formatVacationDays(entry.days_elapsed)},
                ${plural(entry.products_affected, 'product')} waited</span>
            </span>
          </div>
        `).join('')}
      </div>
    ` : '<div class="empty-state"><p>None yet</p></div>'}
  `);
}

// Categories

let _categories = [];

function loadCategoriesView() {
  return showWhenLoaded('your categories', () => api('/categories'), (categories) => {
    _categories = categories;
    setContent(`
      ${renderBack('settings', 'Settings')}
      <h1>Categories</h1>
      <div class="actions">
        <button class="text-btn" data-key="add-category" onclick="openCategoryForm()">New category</button>
      </div>
      ${categories.length ? `
        <div class="rows">
          ${categories.map(c => renderLinkRow({
            name: c.name, key: `category-${c.id}`, onclick: `openCategoryForm('${c.id}')`,
          })).join('')}
        </div>
      ` : '<div class="empty-state"><p>Categories group your products</p></div>'}
    `);
  });
}

function openCategoryForm(categoryId = null) {
  const category = _categories.find(c => c.id === categoryId);
  openSheet(`
    <h2 class="modal-title">${category ? 'Edit category' : 'New category'}</h2>
    <form onsubmit="submitCategoryForm('${category?.id || ''}'); return false;">
      ${renderNameField(category?.name, 'e.g. Baking')}
      <div class="modal-buttons">
        <button class="modal-btn modal-btn-primary">${category ? 'Save changes' : 'Add category'}</button>
        ${category ? `
          <button type="button" class="modal-btn delete-btn" onclick="confirmDeleteCategory('${category.id}')">Delete category</button>
        ` : ''}
        <button type="button" class="modal-btn modal-btn-tertiary" onclick="closeSheet()">Cancel</button>
      </div>
    </form>
  `, { focusName: !category });
}

async function submitCategoryForm(categoryId) {
  const name = readNameField();
  if (!name) return;
  try {
    await api(categoryId ? `/categories/${categoryId}` : '/categories',
      { method: categoryId ? 'PUT' : 'POST', body: { name } });
    closeSheet();
    refreshCurrentView();
  } catch (err) {
    showError("Couldn't save this category", err);
  }
}

function confirmDeleteCategory(categoryId) {
  const { name } = _categories.find(c => c.id === categoryId);
  confirmDelete('Delete this category?', `${name} will be gone for good.`, `deleteCategory('${categoryId}')`);
}

async function deleteCategory(categoryId) {
  closeSheet();
  try {
    await api(`/categories/${categoryId}`, { method: 'DELETE' });
    refreshCurrentView();
  } catch (err) {
    // Refused while products still use it, and the reason says so
    showError("Couldn't delete this category", err);
  }
}

// Sheets: forms and questions, one at a time

let _sheet = null; // { overlay, sheet, opener }

function openSheet(content, { focusName = false } = {}) {
  // An old message would cover the buttons
  document.getElementById('notice')?.classList.remove('visible');
  if (_sheet) {
    // Another step of the same sheet
    _sheet.sheet.innerHTML = `<div class="modal-handle"></div>${content}`;
    _sheet.sheet.scrollTop = 0;
    _sheet.sheet.focus();
    return;
  }

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.addEventListener('click', closeSheet);

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';
  sheet.tabIndex = -1;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.innerHTML = `<div class="modal-handle"></div>${content}`;

  _sheet = { overlay, sheet, opener: document.activeElement?.dataset?.key };
  document.body.append(overlay, sheet);
  document.querySelector('.app').inert = true;

  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    sheet.classList.add('visible');
    (focusName ? document.getElementById('form-name') : sheet)?.focus({ preventScroll: true });
  });
}

function closeSheet() {
  if (!_sheet) return;
  const { overlay, sheet, opener } = _sheet;
  _sheet = null;
  document.querySelector('.app').inert = false;
  overlay.classList.remove('visible');
  sheet.classList.remove('visible');
  // A new sheet can open while this one is still sliding away
  sheet.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
  setTimeout(() => { overlay.remove(); sheet.remove(); }, 300);
  if (opener) appContent.querySelector(`[data-key="${opener}"]`)?.focus({ preventScroll: true });
}

function renderNameField(name, example) {
  return `
    <div class="form-group">
      <label class="form-label" for="form-name">Name</label>
      <input type="text" id="form-name" class="form-input" value="${esc(name)}"
        placeholder="${example}" maxlength="200" autocomplete="off">
    </div>
  `;
}

// The typed name, or nothing after pointing out that it's missing
function readNameField() {
  const input = document.getElementById('form-name');
  const name = input.value.trim();
  if (!name) {
    input.classList.add('missing');
    input.focus();
  }
  return name;
}

function confirmDelete(title, text, onclick) {
  openSheet(`
    <h2 class="modal-title">${title}</h2>
    <p class="modal-subtitle">${esc(text)}</p>
    <div class="modal-buttons">
      <button class="modal-btn modal-btn-primary delete-btn" onclick="${onclick}">Yes, delete</button>
      <button class="modal-btn modal-btn-tertiary" onclick="closeSheet()">Cancel</button>
    </div>
  `);
}
