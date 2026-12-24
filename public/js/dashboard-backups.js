import { dashboardChannels, CHANNELS_REFRESHED } from './components/dashboardChannelRefresh.js';
import { createFeatureDraftStore, featureDrafts } from './components/featureDrafts.js';
import { isDemoRoute as isDemo } from './demoData.js';
import { escapeHtml as esc, getServerGuildId as guildIdFromPath } from './utils.js';
import { fetchJson, getDashboardServer } from './api.js';
import { updateStatusBadge } from './components/dashboardCards.js';
import { renderBackupsPage, renderBackupStatus } from './pages/dashboard/Backups.js';
import { mountFeaturePage } from './components/featureLifecycle.js';
const BACKUPS_SECTION = 'backups';
const loadedByGuild = new Map();
const drafts = createFeatureDraftStore({ normalize: normalizeSettings, editable, onChange: guildId => featureDrafts.changed(guildId) });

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
    getDashboardServer(guildId),
  ]);
  dashboardChannels.apply(guildId, serverResult?.server);
  const channels = Array.isArray(serverResult?.server?.channels) ? serverResult.server.channels : [];
  const data = { settings: normalizeSettings(settingsResult?.settings), channels };
  loadedByGuild.set(guildId, data);
  return data;
}

function readForm(form) {
  return {
    enabled: form.elements.enabled.checked,
    channelId: form.elements.channelId.value,
  };
}

function bindPage(host, guildId, data) {
  const form = host.querySelector('[data-backups-form]');
  if (!form) return;
  const refresh = () => {
    const state = drafts.update(guildId, readForm(form));
    updateStatusBadge(form.querySelector('.status'), state.current.enabled);
    const statusHost = host.querySelector('[data-backups-status]');
    if (statusHost) statusHost.innerHTML = renderBackupStatus(state.current, data.channels, { demo: isDemo(), dirty: state.dirty });
  };
  host.firstElementChild?.addEventListener(CHANNELS_REFRESHED, () => {
    dashboardChannels.apply(guildId, data);
    const state = drafts.get(guildId);
    const statusHost = host.querySelector('[data-backups-status]');
    if (state && statusHost) statusHost.innerHTML = renderBackupStatus(state.current, data.channels, { demo: isDemo(), dirty: state.dirty });
  });
  form.addEventListener('submit', event => event.preventDefault());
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
  page.refresh(guildId, loadedByGuild.get(guildId));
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

const page = mountFeaturePage({
  section: BACKUPS_SECTION,
  loadingTitle: 'Loading backups…',
  loadingMessage: 'Fetching the saved backup schedule and destination.',
  errorTitle: 'Could not load backups',
  load: loadBackups,
  invalidate: guildId => loadedByGuild.delete(guildId),
  render(host, guildId, data) {
    dashboardChannels.apply(guildId, data);
    const state = drafts.ensure(guildId, data.settings);
    host.innerHTML = renderBackupsPage(guildId, data, state.current, { demo: isDemo(), dirty: state.dirty });
    bindPage(host, guildId, data);
  },
});

document.addEventListener('click', async event => {
  const runButton = event.target.closest('[data-run-backup]');
  if (runButton) {
    const guildId = guildIdFromPath();
    if (guildId) await runBackup(guildId, runButton);
  }
});
