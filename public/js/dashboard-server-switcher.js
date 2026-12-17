import { escapeHtml as esc, getServerGuildId as currentGuildId } from './utils.js';
import { getActiveUser } from './auth.js';
import { serverIcon } from './components/dashboardCards.js';
import { dashboardDirectory, dashboardDirectoryScope } from './components/dashboardDirectory.js';
import { DEMO_DASHBOARD, isDemoRoute as isDemo } from './demoData.js';

const VIEW_MODE_KEY = 'meowzDashboardViewMode';
let enhanceQueued = false;
let activeMenu = null;
const sheetMedia = matchMedia('(max-width: 980px)');
const renderedRows = new WeakMap();

function dashboardBase() {
  return isDemo() ? '/demo/dashboard' : '/dashboard';
}

function serverPath(id) {
  return `${isDemo() ? '/demo/server' : '/dashboard/server'}/${encodeURIComponent(id)}#overview`;
}

function directoryScope() {
  let mode = 'user';
  try { mode = localStorage.getItem(VIEW_MODE_KEY) === 'owner' ? 'owner' : 'user'; } catch { /* Storage is optional. */ }
  return dashboardDirectoryScope(getActiveUser(), mode, isDemo());
}
function readCachedServers(scope) {
  return isDemo() ? DEMO_DASHBOARD.installed : dashboardDirectory.readServers(scope);
}
async function loadServers(scope) {
  if (isDemo()) return DEMO_DASHBOARD.installed;
  return (await dashboardDirectory.loadDirectory(scope)).installed;
}

function currentServerContext(guildId) {
  const card = document.querySelector('.dash-sidebar .dash-current-server');
  return {
    id: guildId,
    name: card?.querySelector('strong')?.textContent || 'Current server',
    iconUrl: card?.querySelector('img')?.src,
  };
}

function menuMarkup() {
  return `<dialog class="dash-server-switcher-menu" data-server-switcher-menu aria-labelledby="dash-switcher-title">
    <header class="dash-switcher-head"><h2 id="dash-switcher-title">Switch server</h2><button type="button" data-server-switcher-close aria-label="Close server switcher" autofocus>×</button></header>
    <div class="dash-switcher-current" data-switcher-current></div>
    <div class="dash-switcher-search" data-switcher-search-wrap hidden><label for="dash-switcher-search">Search servers</label><input id="dash-switcher-search" type="search" data-switcher-search placeholder="Search by server name" autocomplete="off"></div>
    <div class="dash-switcher-list" data-switcher-list aria-label="Other servers"></div>
    <p class="dash-switcher-message" data-switcher-message role="status" hidden></p>
    <a class="dash-switcher-all" href="${esc(dashboardBase())}">View all servers <span aria-hidden="true">→</span></a>
  </dialog>`;
}

function serverRow(server, current = false) {
  const name = esc(server.name || 'Unnamed server');
  const copy = `${serverIcon(server, 'dash-switcher-icon')}<span><strong>${name}</strong><small>${current ? 'Current server' : server.manageable === false ? 'View only' : 'Manage server'}</small></span>`;
  if (current) return `<div class="dash-switcher-server is-current" data-server-switcher-current data-server-id="${esc(server.id)}">${copy}<span class="dash-switcher-check" aria-hidden="true">✓</span></div>`;
  return `<a class="dash-switcher-server" href="${esc(serverPath(server.id))}" data-server-switcher-link data-server-id="${esc(server.id)}" data-search-text="${esc(String(server.name || '').toLocaleLowerCase())}">${copy}<span class="dash-switcher-arrow" aria-hidden="true">›</span></a>`;
}

function applySearch(menu) {
  const query = menu.querySelector('[data-switcher-search]').value.trim().toLocaleLowerCase();
  const links = [...menu.querySelectorAll('[data-server-switcher-link]')];
  let visible = 0;
  for (const link of links) {
    link.hidden = !link.dataset.searchText.includes(query);
    if (!link.hidden) visible++;
  }
  const message = menu.querySelector('[data-switcher-message]');
  message.hidden = visible > 0;
  message.textContent = links.length ? 'No matching servers.' : menu.dataset.emptyMessage || 'No other servers available.';
}

function renderServers(menu, servers, guildId, fallback, { loading = false, error = false } = {}) {
  const current = servers.find(server => String(server.id) === String(guildId)) || fallback;
  const alternatives = servers.filter(server => String(server.id) !== String(guildId))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const currentMarkup = serverRow(current, true);
  const currentHost = menu.querySelector('[data-switcher-current]');
  if (currentHost.innerHTML !== currentMarkup) currentHost.innerHTML = currentMarkup;
  const list = menu.querySelector('[data-switcher-list]');
  const rows = alternatives.map(server => serverRow(server)).join('');
  // Do not replace identical results or reset search/focus during a refresh.
  if (renderedRows.get(list) !== rows) {
    list.innerHTML = rows;
    renderedRows.set(list, rows);
  }
  const search = menu.querySelector('[data-switcher-search]');
  const showSearch = alternatives.length >= 3 || Boolean(search.value);
  menu.querySelector('[data-switcher-search-wrap]').hidden = !showSearch;
  menu.dataset.emptyMessage = loading ? 'Loading servers…' : error ? 'Could not load servers. Open the dashboard to try again.' : 'No other servers available.';
  applySearch(menu);
}

function closeMenu({ restoreFocus = true } = {}) {
  if (!activeMenu) return;
  const { menu, trigger } = activeMenu;
  activeMenu = null;
  menu.close();
  menu.remove();
  trigger.setAttribute('aria-expanded', 'false');
  trigger.removeAttribute('aria-controls');
  if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
}

function positionPopover(menu, trigger) {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(336, window.innerWidth - 24);
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
  const below = window.innerHeight - rect.bottom - 20;
  const above = rect.top - 20;
  const openAbove = below < 300 && above > below;
  menu.style.setProperty('--switcher-width', width + 'px');
  menu.style.setProperty('--switcher-left', left + 'px');
  menu.style.setProperty('--switcher-top', openAbove ? 'auto' : Math.max(12, rect.bottom + 8) + 'px');
  menu.style.setProperty('--switcher-bottom', openAbove ? Math.max(12, window.innerHeight - rect.top + 8) + 'px' : 'auto');
  menu.style.setProperty('--switcher-space', Math.max(120, openAbove ? above : below) + 'px');
}

async function openMenu(trigger) {
  const guildId = currentGuildId();
  if (!guildId) return;
  if (activeMenu?.trigger === trigger) {
    closeMenu();
    return;
  }
  closeMenu({ restoreFocus: false });
  const scope = directoryScope();
  const fallback = currentServerContext(guildId);
  const placeholder = document.createElement('div');
  placeholder.innerHTML = menuMarkup();
  const menu = placeholder.firstElementChild;
  menu.id = 'dash-server-switcher';
  document.body.append(menu);
  const sheet = sheetMedia.matches;
  menu.classList.toggle('is-sheet', sheet);
  renderServers(menu, readCachedServers(scope), guildId, fallback, { loading: true });
  trigger.setAttribute('aria-expanded', 'true');
  trigger.setAttribute('aria-controls', menu.id);
  activeMenu = { menu, trigger, guildId, scopeKey: scope?.key };
  menu.querySelector('[data-switcher-search]').addEventListener('input', () => applySearch(menu));
  menu.addEventListener('cancel', event => { event.preventDefault(); closeMenu(); });
  if (sheet) menu.showModal();
  else {
    positionPopover(menu, trigger);
    menu.show();
  }

  const stillActive = () => activeMenu?.menu === menu && menu.isConnected &&
    currentGuildId() === guildId && directoryScope()?.key === scope?.key;
  try {
    const servers = await loadServers(scope);
    if (stillActive()) renderServers(menu, servers, guildId, fallback);
  } catch {
    if (stillActive()) {
      const cached = readCachedServers(scope);
      renderServers(menu, cached, guildId, fallback, { error: true });
    }
  }
}

function makeTrigger(element) {
  if (!element || element.dataset.serverSwitcherReady === 'true') return;
  element.dataset.serverSwitcherReady = 'true';
  element.dataset.serverSwitcherTrigger = 'true';
  element.setAttribute('aria-haspopup', 'dialog');
  element.setAttribute('aria-expanded', 'false');
  element.setAttribute('title', 'Switch server');
}

function enhance() {
  const shell = document.querySelector('.dash-shell[data-dashboard-server-shell]');
  if (!shell || !currentGuildId()) {
    closeMenu();
    return;
  }

  if (activeMenu && (!activeMenu.trigger.isConnected || activeMenu.guildId !== currentGuildId() || activeMenu.scopeKey !== directoryScope()?.key)) closeMenu({ restoreFocus: false });
  shell.querySelectorAll('.dash-sidebar .dash-current-server, [data-compact-server-switcher]').forEach(makeTrigger);
}

function queueEnhance() {
  if (enhanceQueued) return;
  enhanceQueued = true;
  requestAnimationFrame(() => {
    enhanceQueued = false;
    enhance();
  });
}

document.addEventListener('click', async (event) => {
  const close = event.target.closest('[data-server-switcher-close]');
  if (close) {
    event.preventDefault();
    closeMenu();
    return;
  }

  const trigger = event.target.closest('[data-server-switcher-trigger]');
  if (trigger) {
    event.preventDefault();
    event.stopPropagation();
    await openMenu(trigger);
    return;
  }

  const serverLink = event.target.closest('[data-server-switcher-link], .dash-switcher-all');
  if (serverLink) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const saveBar = document.querySelector('[data-global-save-bar]');
    if (saveBar && !window.confirm('You have unsaved changes. Switch servers and leave them unsaved?')) {
      return;
    }
    const href = serverLink.href;
    closeMenu({ restoreFocus: false });
    window.location.assign(href);
    return;
  }

  if (!activeMenu) return;
  const { menu } = activeMenu;
  if (event.target === menu && menu.classList.contains('is-sheet')) {
    const rect = menu.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeMenu();
  } else if (!event.target.closest('[data-server-switcher-menu]')) closeMenu({ restoreFocus: false });
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && activeMenu) { event.preventDefault(); closeMenu(); }
});

function routeChanged() {
  closeMenu({ restoreFocus: false });
  queueEnhance();
}
window.addEventListener('hashchange', routeChanged);
window.addEventListener('popstate', routeChanged);
sheetMedia.addEventListener('change', () => closeMenu({ restoreFocus: false }));
window.addEventListener('resize', () => {
  if (activeMenu && !sheetMedia.matches) positionPopover(activeMenu.menu, activeMenu.trigger);
});
window.addEventListener('scroll', event => {
  if (activeMenu && !sheetMedia.matches && !(event.target instanceof Node && activeMenu.menu.contains(event.target))) positionPopover(activeMenu.menu, activeMenu.trigger);
}, true);

const observer = new MutationObserver(queueEnhance);
observer.observe(document.documentElement, { childList: true, subtree: true });
queueEnhance();
