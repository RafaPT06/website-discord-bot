import { dashboardChannels, CHANNELS_REFRESHED } from './components/dashboardChannelRefresh.js';
import { createFeatureDraftStore, featureDrafts } from './components/featureDrafts.js';
import { isDemoRoute as isDemo } from './demoData.js';
import { updateStatusBadge } from './components/dashboardCards.js';
import { mountFeaturePage } from './components/featureLifecycle.js';
import { normalizeStarboardSettings as normalizeSettings, renderStarboardPage, renderStarboardPreview, starboardChannels } from './pages/dashboard/Starboard.js';
import { fetchJson, getDashboardServer } from './api.js';
const STARBOARD_SECTION = 'starboard';
const drafts = createFeatureDraftStore({ normalize: normalizeSettings, onChange: guildId => featureDrafts.changed(guildId) });
const loadedByGuild = new Map();

function demoPayload() {
  return {
    demo: true,
    settings: { enabled: true, channelId: 'demo-starboard', threshold: 3, emoji: '⭐' },
    channels: [
      { id: 'demo-starboard', name: 'starboard', typeName: 'text' },
      { id: 'demo-general', name: 'general', typeName: 'text' },
      { id: 'demo-media', name: 'media', typeName: 'text' },
    ],
  };
}

const getJson = (url, options = {}) => fetchJson(url, { timeoutMs: 9000, ...options });

async function loadStarboard(guildId) {
  if (loadedByGuild.has(guildId)) return loadedByGuild.get(guildId);
  if (isDemo()) {
    const data = demoPayload();
    loadedByGuild.set(guildId, data);
    return data;
  }

  const [settingsResult, serverResult] = await Promise.all([
    getJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/starboard`),
    getDashboardServer(guildId),
  ]);
  dashboardChannels.apply(guildId, serverResult?.server);
  const channels = Array.isArray(serverResult?.server?.channels) ? serverResult.server.channels : [];
  if (!dashboardChannels.read(guildId) && !channels.length && serverResult?.channelErrors?.length) throw new Error(serverResult.channelErrors.join(' · '));
  const data = { settings: normalizeSettings(settingsResult?.settings), channels };
  loadedByGuild.set(guildId, data);
  return data;
}

function readForm(form) {
  return normalizeSettings({
    enabled: form.elements.enabled.checked,
    channelId: form.elements.channelId.value,
    emoji: form.elements.emoji.value,
    threshold: form.elements.threshold.value,
  });
}

function bindPage(host, guildId, data) {
  const form = host.querySelector('[data-starboard-form]');
  if (!form) return;
  const refresh = () => {
    const state = drafts.update(guildId, readForm(form));
    updateStatusBadge(form.querySelector('.status'), state.current.enabled);
    const enabled = state.current.enabled;
    for (const name of ['channelId', 'emoji', 'threshold']) {
      if (form.elements[name].disabled !== !enabled) form.elements[name].disabled = !enabled;
    }
    form.querySelector('[data-starboard-disabled-note]').hidden = enabled;
    const preview = host.querySelector('[data-starboard-preview]');
    if (preview) preview.innerHTML = renderStarboardPreview(state.current, data.channels);
  };
  host.firstElementChild?.addEventListener(CHANNELS_REFRESHED, () => {
    dashboardChannels.apply(guildId, data);
    const preview = host.querySelector('[data-starboard-preview]');
    if (preview) preview.innerHTML = renderStarboardPreview(readForm(form), data.channels);
  });
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
}

async function saveStarboard(guildId, submitted = drafts.snapshot(guildId)) {
  if (!submitted) return true;
  if (isDemo()) return false;
  const payload = normalizeSettings(submitted);
  if (payload.enabled && !starboardChannels(dashboardChannels.read(guildId)?.channels ?? loadedByGuild.get(guildId)?.channels ?? []).some(channel => channel.id === payload.channelId)) {
    throw new Error('Choose an available Starboard text channel before enabling it.');
  }
  // The bot's disabled PUT only toggles the enabled flag, so it cannot save
  // a disabled configuration's other fields. Do not silently drop edits.
  const original = drafts.get(guildId)?.original;
  if (!payload.enabled && original && ['channelId', 'emoji', 'threshold'].some(key => payload[key] !== original[key])) {
    throw new Error('Enable Starboard to save the edited channel, emoji or threshold, or discard those edits before disabling it.');
  }
  const data = await getJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/starboard`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  const saved = normalizeSettings(data?.settings || payload);
  loadedByGuild.set(guildId, { ...(loadedByGuild.get(guildId) || {}), settings: saved });
  drafts.commit(guildId, saved, submitted);
  page.refresh(guildId, loadedByGuild.get(guildId));
  return true;
}

function discardStarboard(guildId) {
  if (drafts.discard(guildId)) page.refresh(guildId, loadedByGuild.get(guildId));
}

featureDrafts.register(STARBOARD_SECTION, {
  label: 'Starboard',
  store: drafts,
  save: saveStarboard,
  discard: discardStarboard,
});

const page = mountFeaturePage({
  section: STARBOARD_SECTION,
  loadingTitle: 'Loading Starboard…',
  loadingMessage: 'Fetching the saved reaction settings.',
  errorTitle: 'Could not load Starboard',
  load: loadStarboard,
  invalidate: guildId => loadedByGuild.delete(guildId),
  render(host, guildId, data) {
    dashboardChannels.apply(guildId, data);
    const state = drafts.ensure(guildId, data.settings);
    host.innerHTML = renderStarboardPage(guildId, data, state.current);
    bindPage(host, guildId, data);
  },
});
