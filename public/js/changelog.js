import { escapeHtml } from './utils.js';
import { getLocale } from './components/i18n.js';

const changelogList = document.querySelector('[data-changelog-list]');
const CHANGELOG_SOURCES = [
  '/data/changelog-latest.json',
  '/data/changelog.json',
  '/data/changelog-foundation.json',
  '/data/changelog-hotfixes.json',
];

let changelogEntries = [];
let selectedMonth = 'all';
let failedSourceCount = 0;
let currentPage = 1;
const PAGE_SIZE = 8;

async function fetchChangelogSource(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      cache: 'no-cache',
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });

    if (!response.ok) throw new Error(`${url} returned ${response.status}`);
    const text = await response.text();
    if (controller.signal.aborted) throw new Error('Changelog request timed out.');
    if (!text.trim()) return [];

    let entries;
    try {
      entries = JSON.parse(text);
    } catch {
      throw new Error(`${url} did not return valid JSON`);
    }

    if (!Array.isArray(entries)) throw new Error(`${url} did not return a changelog list`);
    return entries;
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeEntry(entry) {
  const title = entry?.title || entry?.version || '';
  const date = entry?.date || '';
  const rawChanges = Array.isArray(entry?.changes)
    ? entry.changes
    : Array.isArray(entry?.items)
      ? entry.items.map((item) => (typeof item === 'string'
        ? { type: entry.type || 'Update', text: item }
        : { type: item?.type || entry.type || 'Update', text: item?.text || item?.title || '' }))
      : [];

  const changes = rawChanges
    .map((change) => {
      if (typeof change === 'string') return { type: entry.type || 'Update', text: change };
      return {
        type: change?.type || entry.type || 'Update',
        text: change?.text || change?.title || '',
      };
    })
    .filter((change) => String(change.text || '').trim());

  return {
    title: String(title || '').trim(),
    date: String(date || '').trim(),
    changes,
  };
}

function monthKey(date) {
  const match = String(date || '').match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : 'unknown';
}

function monthLabel(key) {
  const match = String(key || '').match(/^(\d{4})-(\d{2})$/);
  if (!match) return 'Other updates';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

function displayDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(getLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function updateArchiveQuery() {
  const url = new URL(window.location.href);
  if (selectedMonth === 'all') url.searchParams.delete('month');
  else url.searchParams.set('month', selectedMonth);
  if (currentPage === 1) url.searchParams.delete('page');
  else url.searchParams.set('page', String(currentPage));
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
}

function renderEntry(entry) {
  return `
    <article class="changelog-card">
      <h3>${escapeHtml(entry.title)}</h3>
      <ul class="change-list">
        ${entry.changes.map((change) => {
          const type = String(change.type || '').trim();
          const showType = type && type.toLowerCase() !== 'update';
          return `<li><span>${showType ? `<span class="change-type ${escapeHtml(type.toLowerCase())}">${escapeHtml(type)}</span>` : ''}${escapeHtml(change.text)}</span></li>`;
        }).join('')}
      </ul>
    </article>
  `;
}

function renderMonthGroup(key, entries) {
  const label = monthLabel(key);
  const days = new Map();
  for (const entry of entries) {
    if (!days.has(entry.date)) days.set(entry.date, []);
    days.get(entry.date).push(entry);
  }
  return `
    <section class="changelog-month-group" data-changelog-month-group="${escapeHtml(key)}">
      <div class="changelog-month-heading">
        <h2>${escapeHtml(label)}</h2>
      </div>
      <div class="changelog-month-list">
        ${[...days.entries()].map(([date, releases]) => `
          <div class="changelog-day-group" data-changelog-day-group="${escapeHtml(date)}" role="group" aria-label="${escapeHtml(displayDate(date))}">
            <div class="changelog-day-stamp"><time class="changelog-date" datetime="${escapeHtml(date)}">${escapeHtml(displayDate(date))}</time></div>
            <div class="changelog-day-entries">${releases.map(renderEntry).join('')}</div>
          </div>`).join('')}
      </div>
    </section>
  `;
}

function availableMonths() {
  return [...new Set(changelogEntries.map((entry) => monthKey(entry.date)))]
    .filter((key) => key !== 'unknown')
    .sort((a, b) => b.localeCompare(a));
}

function renderChangelog() {
  const months = availableMonths();
  const monthCounts = new Map();
  for (const entry of changelogEntries) {
    const key = monthKey(entry.date);
    monthCounts.set(key, (monthCounts.get(key) || 0) + 1);
  }
  if (selectedMonth !== 'all' && !months.includes(selectedMonth)) selectedMonth = 'all';

  const filtered = selectedMonth === 'all'
    ? changelogEntries
    : changelogEntries.filter((entry) => monthKey(entry.date) === selectedMonth);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  currentPage = Math.max(1, Math.min(currentPage, totalPages));
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);
  const grouped = new Map();
  visible.forEach((entry) => {
    const key = monthKey(entry.date);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(entry);
  });

  const summary = `${filtered.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE, filtered.length)} of ${filtered.length} updates`;
  const pagination = totalPages > 1 ? `
    <nav class="pagination public-pagination changelog-pagination" aria-label="Update archive pages">
      <button type="button" data-changelog-page="prev" ${currentPage === 1 ? 'disabled' : ''}>Previous</button>
      <span>Page ${currentPage} of ${totalPages}</span>
      <button type="button" data-changelog-page="next" ${currentPage === totalPages ? 'disabled' : ''}>Next</button>
    </nav>` : '';

  changelogList.innerHTML = `
    <div class="changelog-toolbar">
      <div class="changelog-toolbar-copy">
        <strong data-changelog-summary tabindex="-1" role="status">${escapeHtml(summary)}</strong>
      </div>
      <label class="changelog-month-filter">
        <span>Filter by month</span>
        <select data-changelog-month-select>
          <option value="all" data-update-count="${changelogEntries.length}" ${selectedMonth === 'all' ? 'selected' : ''}>All months</option>
          ${months.map((month) => `<option value="${escapeHtml(month)}" data-update-count="${monthCounts.get(month)}" ${selectedMonth === month ? 'selected' : ''}>${escapeHtml(monthLabel(month))}</option>`).join('')}
        </select>
      </label>
    </div>
    ${failedSourceCount ? '<div class="changelog-source-note" role="status"><span>Some archived entries could not be reached, so the available updates are being shown.</span><button type="button" data-changelog-retry>Retry</button></div>' : ''}
    ${visible.length
      ? [...grouped.entries()].map(([key, entries]) => renderMonthGroup(key, entries)).join('')
      : '<div class="empty-card">No updates were found for this month.</div>'}
    ${pagination}
  `;
}

function renderLoadError() {
  changelogList.innerHTML = `
    <div class="empty-card changelog-load-error" role="alert">
      <strong>Could not load the changelog.</strong>
      <span>The update files could not be reached. Check the connection and try again.</span>
      <button type="button" data-changelog-retry>Retry</button>
    </div>`;
}

export async function loadChangelog() {
  if (!changelogList) return;

  changelogList.setAttribute('aria-busy', 'true');
  const results = await Promise.allSettled(CHANGELOG_SOURCES.map(fetchChangelogSource));
  const loadedEntries = results
    .filter((result) => result.status === 'fulfilled')
    .flatMap((result) => result.value);

  failedSourceCount = results.filter((result) => result.status === 'rejected').length;

  const byEntry = new Map();
  for (const raw of loadedEntries) {
    const entry = normalizeEntry(raw);
    if (!entry.title || !entry.date || !entry.changes.length) continue;
    const key = `${entry.date}:${entry.title}`.toLowerCase();
    const previous = byEntry.get(key);
    if (!previous) { byEntry.set(key, entry); continue; }
    const texts = new Set(previous.changes.map(change => change.text));
    for (const change of entry.changes) {
      if (!texts.has(change.text)) {
        previous.changes.push(change);
        texts.add(change.text);
      }
    }
  }
  changelogEntries = [...byEntry.values()].sort((a, b) => b.date.localeCompare(a.date));

  changelogList.removeAttribute('aria-busy');

  if (!changelogEntries.length) {
    if (failedSourceCount) renderLoadError();
    else changelogList.innerHTML = '<div class="empty-card">No changelog entries are available yet.</div>';
    return;
  }

  const months = availableMonths();
  const query = new URLSearchParams(window.location.search);
  const requestedMonth = query.get('month');
  selectedMonth = requestedMonth && months.includes(requestedMonth) ? requestedMonth : 'all';
  currentPage = Math.max(1, Number.parseInt(query.get('page'), 10) || 1);
  renderChangelog();
}

changelogList?.addEventListener('change', (event) => {
  const select = event.target.closest('[data-changelog-month-select]');
  if (!select) return;
  selectedMonth = select.value || 'all';
  currentPage = 1;
  renderChangelog();
  updateArchiveQuery();
});

changelogList?.addEventListener('click', (event) => {
  const pageButton = event.target.closest('[data-changelog-page]');
  if (pageButton && !pageButton.disabled) {
    currentPage += pageButton.dataset.changelogPage === 'next' ? 1 : -1;
    renderChangelog();
    updateArchiveQuery();
    const summary = changelogList.querySelector('[data-changelog-summary]');
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView({ block: 'center', behavior: 'instant' });
    return;
  }
  const retry = event.target.closest('[data-changelog-retry]');
  if (!retry) return;
  changelogList.innerHTML = '<article class="changelog-card skeleton-block"></article><article class="changelog-card skeleton-block"></article>';
  loadChangelog();
});

window.addEventListener('meowz:language-change', () => {
  if (changelogEntries.length) renderChangelog();
});
