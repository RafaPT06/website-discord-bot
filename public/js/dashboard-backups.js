import { createFeatureDraftStore, featureDrafts } from './components/featureDrafts.js';
import { switchField, textChannels, renderChannelOptions } from './components/forms.js';
import { isDemoRoute as isDemo } from './demoData.js';
import { escapeHtml as esc, getServerGuildId as guildIdFromPath } from './utils.js';
import { fetchJson } from './api.js';
import { cardHeader, statusBadge } from './components/dashboardCards.js';
import { mountFeatureNavigation, syncServerNavigation } from './components/serverNavigation.js';
const BACKUPS_SECTION = 'backups';
const loadedByGuild = new Map();
const drafts = createFeatureDraftStore({ normalize: normalizeSettings, editable, onChange: guildId => featureDrafts.changed(guildId) });
let renderToken = 0;
let renderInFlight = false;
let autoRetryBlocked = false;

function isBackupsHash() {
  return String(window.location.hash || '').toLowerCase() === '#backups';
}

function normalizeSettings(input = {}) {
  return {
    configured: Boolean(input.configured || input.channelId),
    enabled: Boolean(input.enabled),
    channelId: input.channelId ? String(input.channelId) : '',
    lastSentAt: input.lastSentAt || null,
    nextDueAt: input.nextDueAt || null,
    intervalDays: Number(input.intervalDays) || 7,
  };
}

function editable(settings) {
  return {
    enabled: Boolean(settings?.enabled),
    channelId: settings?.channelId ? String(settings.channelId) : '',
  };
}

function demoPayload() {
  const now = Date.now();
  return {
    settings: {
      configured: true,
      enabled: true,
      channelId: 'demo-backups',
      lastSentAt: new Date(now - (2 * 24 * 60 * 60 * 1000)).toISOString(),
      nextDueAt: new Date(now + (5 * 24 * 60 * 60 * 1000)).toISOString(),
      intervalDays: 7,
    },
    channels: [
      { id: 'demo-backups', name: 'database-backups', typeName: 'text' },
      { id: 'demo-logs', name: 'bot-logs', typeName: 'text' },
      { id: 'demo-admin', name: 'admin', typeName: 'text' },
    ],
  };
}

const getJson = (url, options = {}) => fetchJson(url, { timeoutMs: 10000, ...options });

async function loadBackups(guildId) {
  if (loadedByGuild.has(guildId)) return loadedByGuild.get(guildId);
  if (isDemo()) {
    const data = demoPayload();
    loadedByGuild.set(guildId, data);
    return data;
  }

  const [settingsResult, serverResult] = await Promise.all([
    getJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/backups`),
    getJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}`),
  ]);
  const channels = Array.isArray(serverResult?.server?.channels) ? serverResult.server.channels : [];
  const data = { settings: normalizeSettings(settingsResult?.settings), channels };
  loadedByGuild.set(guildId, data);
  return data;
}

function ensureNavigation() {
  mountFeatureNavigation(BACKUPS_SECTION, guildIdFromPath());
}

function formatDate(value, fallback = 'Not yet') {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function relativeDate(value) {
  if (!value) return 'Not scheduled';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not scheduled';
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const units = [
    ['day', 86400000],
    ['hour', 3600000],
    ['minute', 60000],
  ];
  for (const [unit, size] of units) {
    if (abs >= size || unit === 'minute') {
      const amount = Math.round(diff / size);
      return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(amount, unit);
    }
  }
  return 'soon';
}

function statusPanel(settings, channels) {
  const channel = channels.find((item) => String(item.id) === String(settings.channelId));
  const channelName = channel?.name ? `#${String(channel.name).replace(/^#\s*/, '')}` : 'Not configured';
  return `<article class="dash-card backup-status-card">
    <span>Backup Status</span>
    <div class="backup-status-head"><div><h2>${settings.enabled ? 'Scheduled backups active' : 'Scheduled backups paused'}</h2><p>Meowz exports the PostgreSQL tables into a JSON backup file and sends it to Discord.</p></div>${statusBadge(settings.enabled, 'disabled')}</div>
    <div class="backup-timeline">
      <div><small>Destination</small><strong>${esc(channelName)}</strong></div>
      <div><small>Last backup</small><strong>${esc(formatDate(settings.lastSentAt))}</strong><span>${settings.lastSentAt ? esc(relativeDate(settings.lastSentAt)) : 'No backup has been sent yet.'}</span></div>
      <div><small>Next scheduled</small><strong>${settings.enabled ? esc(formatDate(settings.nextDueAt, 'Due now')) : 'Paused'}</strong><span>${settings.enabled ? esc(relativeDate(settings.nextDueAt)) : 'Enable scheduled backups to resume.'}</span></div>
      <div><small>Schedule</small><strong>Every ${esc(settings.intervalDays)} days</strong><span>The scheduler checks hourly.</span></div>
    </div>
    <button type="button" class="dash-save-btn backup-run-button" data-run-backup ${settings.channelId ? '' : 'disabled'}>Run Backup Now</button>
    <small class="preview-note">Manual backups update the last-backup time and restart the weekly schedule.</small>
  </article>`;
}

function pageMarkup(guildId, data, state) {
  const settings = state.current;
  return `<section class="dash-designer backups-layout" data-backups-page data-guild-id="${esc(guildId)}">
    ${isDemo() ? '<div class="dash-note demo-note"><strong>Demo Mode</strong><span>This is fake backup data. Demo mode never creates or sends database exports.</span></div>' : ''}
    <form class="dash-card dash-form-card" data-backups-form>
      ${cardHeader("Database Backups", "Weekly backup delivery", "Keep a recent export of Meowz database tables in a private Discord channel.", statusBadge(settings.enabled, 'disabled'))}
      ${switchField('enabled', settings.enabled, 'Enable scheduled backups', 'Send a new backup when the previous one is at least seven days old.')}
      <hr>
      <label class="dash-field"><span>Backup Channel</span><select name="channelId">${renderChannelOptions(textChannels({ channels: data.channels }, { includeAnnouncements: false, sort: false }), settings.channelId, { placeholder: 'Choose a channel' })}</select><small>Use a private text channel that Meowz can view and send files in.</small></label>
      <div class="dash-note"><strong>What gets backed up?</strong><span>The bot exports its PostgreSQL tables to JSON. Backups are sent only to the channel selected above.</span></div>
      <div class="dash-note backup-security-note"><strong>Keep this channel private</strong><span>Database exports can contain server configuration and bot data. Restrict channel access to trusted administrators.</span></div>
    </form>
    <div class="dash-section-stack dash-sticky-column" data-backups-status>${statusPanel(settings, data.channels)}</div>
  </section>`;
}

function readForm(form) {
  return {
    enabled: form.elements.enabled.checked,
    channelId: form.elements.channelId.value,
  };
}

function bindPage(guildId, data) {
  const form = document.querySelector('[data-backups-form]');
  if (!form) return;
  const refresh = () => {
    const state = drafts.update(guildId, readForm(form));
    const status = form.querySelector('.status');
    if (status) {
      status.textContent = state.current.enabled ? 'Enabled' : 'Disabled';
      status.classList.toggle('enabled', state.current.enabled);
      status.classList.toggle('disabled', !state.current.enabled);
    }
    const statusHost = document.querySelector('[data-backups-status]');
    if (statusHost) statusHost.innerHTML = statusPanel(state.current, data.channels);
  };
  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
}

async function saveBackups(guildId, submitted = drafts.snapshot(guildId)) {
  if (!submitted) return true;
  if (isDemo()) return false;
  const payload = editable(submitted);
  if (payload.enabled && !payload.channelId) throw new Error('Choose a backup channel before enabling scheduled backups.');
  const data = await getJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/backups`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  const saved = normalizeSettings(data?.settings || { ...submitted, ...payload });
  const cached = loadedByGuild.get(guildId) || {};
  loadedByGuild.set(guildId, { ...cached, settings: saved });
  drafts.commit(guildId, saved, submitted);
  rerenderCurrent(guildId);
  return true;
}

function discardBackups(guildId) {
  if (drafts.discard(guildId)) rerenderCurrent(guildId);
}

featureDrafts.register(BACKUPS_SECTION, {
  label: 'Backups',
  store: drafts,
  save: saveBackups,
  discard: discardBackups,
});

function showInline(message, type = 'info') {
  const page = document.querySelector('[data-backups-page]');
  if (!page) return;
  let note = page.querySelector('[data-backups-feedback]');
  if (!note) {
    note = document.createElement('div');
    note.dataset.backupsFeedback = 'true';
    note.className = 'dash-note backup-feedback';
    page.prepend(note);
  }
  note.classList.toggle('is-error', type === 'error');
  note.innerHTML = `<strong>${type === 'error' ? 'Backup action failed' : 'Backup status'}</strong><span>${esc(message)}</span>`;
}

function rerenderCurrent(guildId) {
  const host = document.querySelector('[data-server-tab-content]');
  const data = loadedByGuild.get(guildId);
  const state = drafts.get(guildId);
  if (!host || !data || !state || !isBackupsHash() || guildId !== guildIdFromPath()) return;
  host.innerHTML = pageMarkup(guildId, data, state);
  bindPage(guildId, data);
}

async function runBackup(guildId, button) {
  if (isDemo()) {
    showInline('Demo mode is read-only. No database export was created.');
    return;
  }

  if (!featureDrafts.begin(guildId)) {
    showInline('Another settings or backup action is already running.');
    return;
  }
  const state = drafts.get(guildId);
  const originalText = button?.textContent || 'Run Backup Now';
  if (button) {
    button.disabled = true;
    button.textContent = state?.dirty ? 'Saving & Running…' : 'Running…';
  }

  try {
    if (state?.dirty) await saveBackups(guildId);
    const submitted = drafts.get(guildId)?.original;
    const result = await getJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/backups/run`, {
      method: 'POST',
      body: JSON.stringify({}),
      timeoutMs: 30000,
    });
    const saved = normalizeSettings(result?.settings || submitted || {});
    const cached = loadedByGuild.get(guildId) || {};
    loadedByGuild.set(guildId, { ...cached, settings: saved });
    drafts.commit(guildId, saved, submitted);
    rerenderCurrent(guildId);
    if (guildId === guildIdFromPath()) showInline('Backup sent successfully. The weekly schedule now counts from this backup.');
  } catch (err) {
    if (guildId === guildIdFromPath()) showInline(err.message || 'Could not run backup.', 'error');
    if (button?.isConnected) {
      button.disabled = false;
      button.textContent = originalText;
    }
  } finally {
    featureDrafts.end(guildId);
  }
}

async function renderBackups() {
  if (!isBackupsHash() || renderInFlight) return;
  const guildId = guildIdFromPath();
  const host = document.querySelector('[data-server-tab-content]');
  if (!guildId || !host) return;
  const token = ++renderToken;
  renderInFlight = true;

  ensureNavigation();
  syncServerNavigation();
  document.querySelectorAll('[data-dashboard-active-crumb]').forEach((crumb) => { crumb.textContent = 'Backups'; crumb.hidden = false; });
  document.querySelectorAll('[data-dashboard-active-separator]').forEach((separator) => { separator.hidden = false; });
  host.dataset.activeSection = BACKUPS_SECTION;
  host.innerHTML = '<article class="dash-card"><span>Backups</span><h2>Loading backups…</h2><p>Fetching the saved backup schedule and destination.</p></article>';

  try {
    const data = await loadBackups(guildId);
    if (token !== renderToken || !isBackupsHash() || guildId !== guildIdFromPath() || !host.isConnected) return;
    const state = drafts.ensure(guildId, data.settings);
    host.innerHTML = pageMarkup(guildId, data, state);
    document.title = 'Backups — Meowz';
    autoRetryBlocked = false;
    bindPage(guildId, data);
  } catch (err) {
    if (token !== renderToken || !isBackupsHash() || guildId !== guildIdFromPath() || !host.isConnected) return;
    autoRetryBlocked = true;
    host.innerHTML = `<article class="dash-card"><span>Backups</span><h2>Could not load backups</h2><p>${esc(err.message || 'Try again later.')}</p><button type="button" class="dash-save-btn" data-backups-retry>Try Again</button></article>`;
  } finally {
    renderInFlight = false;
    scheduleRender();
  }
}

function scheduleRender(event) {
  ensureNavigation();
  if (event?.type === 'hashchange' || event?.type === 'popstate') autoRetryBlocked = false;
  if (isBackupsHash()) {
    const host = document.querySelector('[data-server-tab-content]');
    const rendered = host?.dataset.activeSection === BACKUPS_SECTION && host.querySelector('[data-backups-page]');
    if (host && !rendered && !renderInFlight && !autoRetryBlocked) setTimeout(renderBackups, 0);
  }
}

document.addEventListener('click', async (event) => {
  const link = event.target.closest('[data-backups-tab]');
  if (link) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!isBackupsHash()) history.pushState(null, '', '#backups');
    autoRetryBlocked = false;
    await renderBackups();
    return;
  }

  if (event.target.closest('[data-backups-retry]')) {
    const guildId = guildIdFromPath();
    if (guildId) loadedByGuild.delete(guildId);
    autoRetryBlocked = false;
    await renderBackups();
    return;
  }

  const runButton = event.target.closest('[data-run-backup]');
  if (runButton) {
    const guildId = guildIdFromPath();
    if (guildId) await runBackup(guildId, runButton);
    return;
  }
});

window.addEventListener('hashchange', scheduleRender);
window.addEventListener('popstate', scheduleRender);

const observer = new MutationObserver(() => scheduleRender());
observer.observe(document.documentElement, { childList: true, subtree: true });
scheduleRender();