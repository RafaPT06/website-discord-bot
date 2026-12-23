import { getBotCommands } from './api.js';
import { startVisibleRefresh } from './components/visibleRefresh.js';
import { appState, PAGE_SIZE } from './state.js';
import { escapeHtml, setText } from './utils.js';
import { getPaginationPages } from './pagination.js';
import { openPageModal } from './pageModal.js';

const els = {
  body: document.querySelector('[data-commands-body]'),
  search: document.querySelector('[data-command-search]'),
  tabs: document.querySelector('[data-category-tabs]'),
  summary: document.querySelector('[data-command-summary]'),
  pagination: document.querySelector('[data-command-pagination]'),
  detail: document.querySelector('[data-command-detail]'),
  sheetBackdrop: document.querySelector('[data-command-sheet-backdrop]'),
};

const mobileDetail = window.matchMedia('(max-width: 48rem)');
let loading = false;

function categoryOf(command) { return command.category || 'Other'; }
function isMobileScreen() { return mobileDetail.matches; }

function visibilityLabel(value) {
  if (value === 'owner') return 'Owner';
  if (value === 'admin') return 'Admin';
  if (value === 'restricted') return 'Restricted';
  return value === 'public' ? 'Public' : 'Unknown';
}

function optionText(command) {
  const options = Array.isArray(command.options) ? command.options : [];
  if (!options.length) return '';
  const names = options.map((option) => `${option.required ? '<' : '['}${option.name}${option.required ? '>' : ']'}`);
  return ` ${names.join(' ')}`;
}

function commandUsage(command) {
  return `/${command.name}${optionText(command)}`;
}

function getFilteredCommands() {
  const query = (els.search?.value || '').trim().toLowerCase().replace(/^\//, '');
  return appState.commands.filter((command) => {
    const matchesCategory = appState.activeCategory === 'all' || categoryOf(command) === appState.activeCategory;
    const haystack = `${command.name} ${command.description} ${categoryOf(command)} ${command.visibility}`.toLowerCase();
    return matchesCategory && (!query || haystack.includes(query));
  });
}

function renderCategoryTabs() {
  if (!els.tabs) return;
  const counts = new Map();
  for (const command of appState.commands) {
    const category = categoryOf(command);
    counts.set(category, (counts.get(category) || 0) + 1);
  }
  const categories = ['all', ...counts.keys()];
  const scrollLeft = els.tabs.scrollLeft;
  els.tabs.innerHTML = categories.map((category) => {
    const label = category === 'all' ? 'All commands' : category;
    const count = category === 'all' ? appState.commands.length : counts.get(category);
    const active = category === appState.activeCategory ? 'active' : '';
    return `<button class="${active}" type="button" data-category="${escapeHtml(category)}" aria-pressed="${category === appState.activeCategory}"><span>${escapeHtml(label)}</span><span class="category-count" aria-label="${count} commands">${count}</span></button>`;
  }).join('');
  els.tabs.scrollLeft = scrollLeft;
}

function renderPagination(totalPages) {
  if (!els.pagination) return;
  if (totalPages <= 1) {
    els.pagination.innerHTML = '';
    return;
  }

  const buttons = [];
  buttons.push(`<button class="pagination-edge" type="button" data-page="prev" ${appState.currentPage === 1 ? 'disabled' : ''}>Previous</button>`);

  getPaginationPages(appState.currentPage, totalPages).forEach((page) => {
    if (page === 'jump') {
      buttons.push('<button class="pagination-jump" type="button" data-page="jump" aria-label="Choose page">...</button>');
      return;
    }
    buttons.push(`<button class="${page === appState.currentPage ? 'active' : ''}" type="button" data-page="${page}" ${page === appState.currentPage ? 'aria-current="page"' : ''}>${page}</button>`);
  });

  buttons.push(`<button class="pagination-edge" type="button" data-page="next" ${appState.currentPage === totalPages ? 'disabled' : ''}>Next</button>`);
  els.pagination.innerHTML = buttons.join('');
}

function renderCommandDetail(command) {
  if (!els.detail) return;

  if (!command) {
    els.detail.className = 'command-detail-panel command-detail-empty';
    els.detail.hidden = true;
    els.detail.innerHTML = '';
    els.detail.removeAttribute('role');
    els.detail.removeAttribute('aria-modal');
    els.detail.removeAttribute('aria-labelledby');
    if (els.sheetBackdrop) els.sheetBackdrop.hidden = true;
    document.body.classList.remove('sheet-open');
    return;
  }

  const options = Array.isArray(command.options) ? command.options : [];
  const optionList = options.length
    ? `<div class="detail-option-list">${options.map((option) => `
        <div class="detail-option">
          <div>
            <strong>${escapeHtml(option.name)}</strong>
            <span>${option.required ? 'Required' : 'Optional'}</span>
          </div>
          <p>${escapeHtml(option.description || 'No description provided.')}</p>
        </div>
      `).join('')}</div>`
    : '<p class="detail-muted">No parameters.</p>';

  const visibility = command.visibility || 'public';
  const usage = commandUsage(command);

  els.detail.className = 'command-detail-panel is-open';
  els.detail.hidden = false;
  els.detail.setAttribute('aria-labelledby', 'command-detail-title');
  els.detail.innerHTML = `
    <div class="command-detail-top">
      <div>
        <span class="detail-eyebrow">${escapeHtml(command.category || 'Other')}</span>
        <h3 id="command-detail-title">/${escapeHtml(command.name)}</h3>
      </div>
      <button class="command-detail-close" type="button" data-command-detail-close aria-label="Close command details">×</button>
    </div>

    <div class="detail-section detail-intro">
      <p class="detail-muted">${escapeHtml(command.description || 'No description provided.')}</p>
      <div class="detail-badges">
        <span class="visibility-badge ${escapeHtml(visibility)}">${visibilityLabel(visibility)}</span>
        <span class="command-chip">${command.dm ? 'DMs allowed' : 'Server only'}</span>
      </div>
    </div>

    ${typeof command.accessDescription === 'string' && command.accessDescription.trim()
      ? `<div class="detail-section"><h4>Access</h4><p class="detail-muted">${escapeHtml(command.accessDescription)}</p></div>`
      : ''}

    <div class="detail-section">
      <div class="detail-section-head">
        <h4>Usage</h4>
        <button class="copy-command" type="button" data-copy-command="${escapeHtml(usage)}">Copy</button>
      </div>
      <code>${escapeHtml(usage)}</code>
    </div>

    <div class="detail-section">
      <h4>Parameters</h4>
      ${optionList}
    </div>

    ${typeof command.notes === 'string' && command.notes.trim() && command.notes !== command.description
      ? `<div class="detail-section"><h4>Notes</h4><p class="detail-muted">${escapeHtml(command.notes)}</p></div>`
      : ''}
  `;

  syncDetailMode();
}

function syncDetailMode() {
  if (!els.detail || els.detail.hidden) return;
  const mobile = isMobileScreen();
  if (mobile) { els.detail.setAttribute('role', 'dialog'); els.detail.setAttribute('aria-modal', 'true'); }
  else { els.detail.removeAttribute('role'); els.detail.removeAttribute('aria-modal'); }
  if (els.sheetBackdrop) els.sheetBackdrop.hidden = !mobile;
  document.body.classList.toggle('sheet-open', mobile);
}

function commandSummary(filtered, start) {
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  return `${filtered.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE, filtered.length)} of ${filtered.length} commands${appState.activeCategory !== 'all' ? ` in ${appState.activeCategory}` : ''} · Page ${appState.currentPage} of ${totalPages}`;
}

function renderCommands() {
  if (!els.body) return;
  const filtered = getFilteredCommands();
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (appState.currentPage > totalPages) appState.currentPage = totalPages;

  const start = (appState.currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  setText(els.summary, commandSummary(filtered, start));

  if (!visible.length) {
    els.body.innerHTML = '<div class="meowz-command-empty public-surface" role="status"><strong>No commands found</strong><span>Try another search or category.</span></div>';
    renderPagination(0);
    return;
  }

  els.body.innerHTML = visible.map((command) => {
    const visibility = command.visibility || 'public';
    const isSelected = appState.selectedCommand === command.name;
    return `
      <button type="button" class="meowz-command-card ${isSelected ? 'is-selected' : ''}"
        data-command-name="${escapeHtml(command.name)}"
        aria-pressed="${isSelected}" aria-label="View details for /${escapeHtml(command.name)}">
        <span class="meowz-command-copy">
          <span class="meowz-command-title">/${escapeHtml(command.name)}</span>
          <span class="meowz-command-description">${escapeHtml(command.description || 'No description provided.')}</span>
        </span>
        <span class="meowz-command-meta"><span>${escapeHtml(categoryOf(command))}</span><span class="visibility-badge ${escapeHtml(visibility)}">${visibilityLabel(visibility)}</span></span>
        <span class="meowz-command-arrow" aria-hidden="true">›</span>
      </button>
    `;
  }).join('');

  renderPagination(totalPages);
}

function replaceCommandHash(name) {
  const url = new URL(window.location.href);
  if (name) url.hash = `command-${encodeURIComponent(name)}`;
  else if (url.hash.startsWith('#command-')) url.hash = '';
  history.replaceState(null, '', url.pathname + url.search + url.hash);
}

function selectCommandByName(name, updateHash = true, focus = true) {
  const command = appState.commands.find((item) => item.name === name);
  if (!command) return;
  appState.selectedCommand = name;
  renderCommands();
  renderCommandDetail(command);
  if (focus) {
    els.detail.querySelector('[data-command-detail-close]')?.focus({ preventScroll: true });
    if (!isMobileScreen()) els.detail.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
  if (updateHash) replaceCommandHash(name);
}

function closeCommandDetails({ focus = false } = {}) {
  const previous = appState.selectedCommand;
  appState.selectedCommand = null;
  renderCommandDetail(null);
  replaceCommandHash(null);
  if (focus && previous) {
    renderCommands();
    [...els.body.querySelectorAll('[data-command-name]')].find(card => card.dataset.commandName === previous)?.focus({ preventScroll: true });
  }
}

function resetSelection() {
  if (appState.selectedCommand) closeCommandDetails();
}

function hashCommandName() {
  try { return decodeURIComponent(window.location.hash || '').match(/^#command-(.+)$/)?.[1]; }
  catch { return undefined; }
}

export async function loadCommands() {
  if (loading) return;
  loading = true;
  try {
    const data = await getBotCommands();
    if (!data.ok) throw new Error('Commands unavailable');
    const commands = Array.isArray(data.commands) ? data.commands : [];
    if (appState.commands.length && JSON.stringify(commands) === JSON.stringify(appState.commands)) {
      // Restore the count after a transient error without replacing focused controls.
      const filtered = getFilteredCommands();
      const start = (appState.currentPage - 1) * PAGE_SIZE;
      setText(els.summary, commandSummary(filtered, start));
      return;
    }
    appState.commands = commands;
    if (!appState.commands.some(item => categoryOf(item) === appState.activeCategory)) appState.activeCategory = 'all';
    renderCategoryTabs();
    const name = appState.selectedCommand || hashCommandName();
    const filtered = getFilteredCommands();
    const index = name ? filtered.findIndex(command => command.name === name) : -1;
    if (index >= 0) {
      appState.currentPage = Math.floor(index / PAGE_SIZE) + 1;
      selectCommandByName(name, false, !appState.selectedCommand && isMobileScreen());
    } else {
      resetSelection();
      renderCommands();
    }
  } catch {
    // Keep an already-loaded reference usable during temporary failures.
    if (!appState.commands.length) {
      setText(els.summary, 'Commands unavailable');
      if (els.body) els.body.innerHTML = '<div class="meowz-command-empty public-surface" role="status"><strong>Could not load slash commands</strong><span>Try again when the bot API is reachable.</span><button type="button" data-command-retry>Retry</button></div>';
    } else setText(els.summary, 'Showing the last loaded commands. Refreshing automatically.');
  } finally { loading = false; }
}

function initSearch() {
  els.search?.addEventListener('input', () => {
    appState.currentPage = 1;
    resetSelection();
    renderCommands();
  });
}

function initCategoryTabs() {
  els.tabs?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-category]');
    if (!button) return;
    appState.activeCategory = button.dataset.category || 'all';
    appState.currentPage = 1;
    resetSelection();
    renderCategoryTabs();
    renderCommands();
    [...els.tabs.querySelectorAll('[data-category]')].find(item => item.dataset.category === appState.activeCategory)?.focus({ preventScroll: true });
  });
}

function initPagination() {
  els.pagination?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]');
    if (!button || button.disabled) return;
    const filtered = getFilteredCommands();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const action = button.dataset.page;

    if (action === 'prev') appState.currentPage = Math.max(1, appState.currentPage - 1);
    else if (action === 'next') appState.currentPage = Math.min(totalPages, appState.currentPage + 1);
    else if (action === 'jump') {
      openPageModal({
        currentPage: appState.currentPage,
        totalPages,
        onSelect: (page) => {
          appState.currentPage = page;
          resetSelection();
          renderCommands();
        },
      });
      return;
    } else appState.currentPage = Number(action) || 1;

    resetSelection();
    renderCommands();
    els.pagination.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
  });
}

function initCommandSelection() {
  els.body?.addEventListener('click', (event) => {
    if (event.target.closest('[data-command-retry]')) { loadCommands(); return; }
    const row = event.target.closest('[data-command-name]');
    if (!row) return;
    const name = row.dataset.commandName;
    if (appState.selectedCommand === name) {
      if (isMobileScreen()) selectCommandByName(name);
      else closeCommandDetails({ focus: true });
      return;
    }
    selectCommandByName(name);
  });

  els.detail?.addEventListener('click', async (event) => {
    const closeButton = event.target.closest('[data-command-detail-close]');
    if (closeButton) {
      closeCommandDetails({ focus: true });
      return;
    }

    const copyButton = event.target.closest('[data-copy-command]');
    if (!copyButton) return;
    try {
      await navigator.clipboard.writeText(copyButton.dataset.copyCommand || '');
      copyButton.textContent = 'Copied';
      setTimeout(() => { copyButton.textContent = 'Copy'; }, 1200);
    } catch {
      copyButton.textContent = 'Failed';
      setTimeout(() => { copyButton.textContent = 'Copy'; }, 1200);
    }
  });

  els.sheetBackdrop?.addEventListener('click', () => closeCommandDetails({ focus: true }));
  document.addEventListener('keydown', (event) => {
    if (!appState.selectedCommand) return;
    if (event.key === 'Escape') { event.preventDefault(); closeCommandDetails({ focus: true }); }
    if (event.key !== 'Tab' || !isMobileScreen()) return;
    const buttons = [...els.detail.querySelectorAll('button:not(:disabled)')];
    const first = buttons[0], last = buttons.at(-1);
    if (!first) return;
    if (!els.detail.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });
}

function initResponsiveDetailRefresh() {
  mobileDetail.addEventListener('change', () => {
    syncDetailMode();
    if (mobileDetail.matches && appState.selectedCommand) els.detail.querySelector('[data-command-detail-close]')?.focus();
  });
}

let stopRefresh = null;
export function initDocumentation() {
  if (!els.body || stopRefresh) return;
  initSearch();
  initCategoryTabs();
  initPagination();
  initCommandSelection();
  initResponsiveDetailRefresh();
  stopRefresh = startVisibleRefresh(loadCommands, 60000);
}
