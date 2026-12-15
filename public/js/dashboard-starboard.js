import { createFeatureDraftStore, featureDrafts } from './components/featureDrafts.js';
import { isDemoRoute as isDemo } from './demoData.js';
import { escapeHtml as esc, getServerGuildId as guildIdFromPath } from './utils.js';
import { cardHeader, statusBadge, infoRow } from './components/dashboardCards.js';
import { mountFeatureNavigation, syncServerNavigation } from './components/serverNavigation.js';
import { switchField, textChannels, renderChannelOptions } from './components/forms.js';
import { fetchJson, getDashboardServer } from './api.js';
const STARBOARD_SECTION = 'starboard';
const drafts = createFeatureDraftStore({ normalize: normalizeSettings, onChange: guildId => featureDrafts.changed(guildId) });
const loadedByGuild = new Map();
let renderToken = 0;
let renderInFlight = false;
let autoRetryBlocked = false;

function isStarboardHash() {
  return String(window.location.hash || '').toLowerCase() === '#starboard';
}

function normalizeSettings(input = {}) {
  return {
    enabled: Boolean(input.enabled),
    channelId: input.channelId ? String(input.channelId) : '',
    threshold: Math.min(50, Math.max(1, Math.round(Number(input.threshold) || 3))),
    emoji: String(input.emoji || '⭐').trim().slice(0, 64) || '⭐',
  };
}

function demoPayload() {
  return {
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
  const channels = Array.isArray(serverResult?.server?.channels) ? serverResult.server.channels : [];
  if (!channels.length && serverResult?.channelErrors?.length) throw new Error(serverResult.channelErrors.join(' · '));
  const data = { settings: normalizeSettings(settingsResult?.settings), channels };
  loadedByGuild.set(guildId, data);
  return data;
}

function ensureNavigation() {
  mountFeatureNavigation(STARBOARD_SECTION, guildIdFromPath());
}

function previewMarkup(settings, channels) {
  const channel = channels.find((item) => String(item.id) === String(settings.channelId));
  const channelName = channel?.name ? `#${String(channel.name).replace(/^#\s*/, '')}` : 'No channel selected';
  return `<article class="dash-card starboard-preview-card">
    <span>Preview</span>
    <h2>Starboard post</h2>
    <p>Messages that reach the reaction threshold are reposted by Meowz in the selected channel.</p>
    <div class="starboard-preview-embed">
      <div class="starboard-preview-title"><span>${esc(settings.emoji)}</span><strong>Starboard</strong></div>
      <p>That one message everyone decided deserved a place here.</p>
      <div class="starboard-preview-meta"><span>Author <strong>@member</strong></span><span>Stars <strong>${esc(settings.threshold)}</strong></span></div>
      <small>${esc(channelName)} · Jump to message</small>
    </div>
    <div class="dash-info-list">
      ${infoRow("Status", settings.enabled ? 'Enabled' : 'Disabled')}
      ${infoRow("Reaction", settings.emoji)}
      ${infoRow("Threshold", `${settings.threshold} reaction${settings.threshold === 1 ? '' : 's'}`)}
    </div>
  </article>`;
}

function pageMarkup(guildId, data, state) {
  const settings = state.current;
  return `<section class="dash-designer starboard-layout" data-starboard-page data-guild-id="${esc(guildId)}">
    ${isDemo() ? '<div class="dash-note demo-note"><strong>Demo Mode</strong><span>Preview Starboard safely. Real settings cannot be changed here.</span></div>' : ''}
    <form class="dash-card dash-form-card" data-starboard-form>
      ${cardHeader("Starboard", "Highlight the best messages", "Repost messages that reach a reaction threshold into a dedicated channel.", statusBadge(settings.enabled, 'disabled'))}
      ${switchField('enabled', settings.enabled, 'Enable Starboard', 'Watch reactions and repost qualifying messages.')}
      <hr>
      <label class="dash-field"><span>Starboard Channel</span><select name="channelId">${renderChannelOptions(textChannels({ channels: data.channels }, { sort: false }), settings.channelId, { placeholder: 'Choose a channel' })}</select><small>Only Discord text channels can be used.</small></label>
      <label class="dash-field"><span>Reaction Emoji</span><input name="emoji" value="${esc(settings.emoji)}" maxlength="64" autocomplete="off" inputmode="text"><small>Unicode or a Discord custom emoji can be used.</small></label>
      <label class="dash-field"><span>Reaction Threshold</span><input name="threshold" type="number" min="1" max="50" step="1" value="${esc(settings.threshold)}"><small>How many matching reactions a message needs before Meowz posts it.</small></label>
      <div class="dash-note"><strong>No duplicate posts</strong><span>Each source message can only be added to Starboard once.</span></div>
    </form>
    <div class="dash-section-stack dash-sticky-column" data-starboard-preview>${previewMarkup(settings, data.channels)}</div>
  </section>`;
}

function readForm(form) {
  return normalizeSettings({
    enabled: form.elements.enabled.checked,
    channelId: form.elements.channelId.value,
    emoji: form.elements.emoji.value,
    threshold: form.elements.threshold.value,
  });
}

function bindPage(guildId, data) {
  const form = document.querySelector('[data-starboard-form]');
  if (!form) return;
  const refresh = () => {
    const state = drafts.update(guildId, readForm(form));
    const status = form.querySelector('.status');
    if (status) {
      status.textContent = state.current.enabled ? 'Enabled' : 'Disabled';
      status.classList.toggle('enabled', state.current.enabled);
      status.classList.toggle('disabled', !state.current.enabled);
    }
    const preview = document.querySelector('[data-starboard-preview]');
    if (preview) preview.innerHTML = previewMarkup(state.current, data.channels);
  };
  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
}

async function saveStarboard(guildId, submitted = drafts.snapshot(guildId)) {
  if (!submitted) return true;
  if (isDemo()) return false;
  const payload = normalizeSettings(submitted);
  if (payload.enabled && !payload.channelId) throw new Error('Choose a Starboard channel before enabling it.');
  const data = await getJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/starboard`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  const saved = normalizeSettings(data?.settings || payload);
  loadedByGuild.set(guildId, { ...(loadedByGuild.get(guildId) || {}), settings: saved });
  drafts.commit(guildId, saved, submitted);
  if (isStarboardHash() && guildId === guildIdFromPath()) void renderStarboard();
  return true;
}

function discardStarboard(guildId) {
  if (drafts.discard(guildId) && isStarboardHash() && guildId === guildIdFromPath()) void renderStarboard();
}

featureDrafts.register(STARBOARD_SECTION, {
  label: 'Starboard',
  store: drafts,
  save: saveStarboard,
  discard: discardStarboard,
});

async function renderStarboard() {
  if (!isStarboardHash() || renderInFlight) return;
  const guildId = guildIdFromPath();
  const host = document.querySelector('[data-server-tab-content]');
  if (!guildId || !host) return;
  const token = ++renderToken;
  renderInFlight = true;

  ensureNavigation();
  syncServerNavigation();
  document.querySelectorAll('[data-dashboard-active-crumb]').forEach((crumb) => { crumb.textContent = 'Starboard'; crumb.hidden = false; });
  document.querySelectorAll('[data-dashboard-active-separator]').forEach((separator) => { separator.hidden = false; });
  host.dataset.activeSection = STARBOARD_SECTION;
  host.innerHTML = '<article class="dash-card"><span>Starboard</span><h2>Loading Starboard…</h2><p>Fetching the saved reaction settings.</p></article>';

  try {
    const data = await loadStarboard(guildId);
    if (token !== renderToken || !isStarboardHash() || guildId !== guildIdFromPath() || !host.isConnected) return;
    const state = drafts.ensure(guildId, data.settings);
    host.innerHTML = pageMarkup(guildId, data, state);
    document.title = 'Starboard — Meowz';
    autoRetryBlocked = false;
    bindPage(guildId, data);
  } catch (error) {
    if (token !== renderToken || !isStarboardHash() || guildId !== guildIdFromPath() || !host.isConnected) return;
    autoRetryBlocked = true;
    host.innerHTML = `<article class="dash-card"><span>Starboard</span><h2>Could not load Starboard</h2><p>${esc(error.message || 'Try again later.')}</p><button type="button" class="dash-save-btn" data-starboard-retry>Try Again</button></article>`;
  } finally {
    renderInFlight = false;
    scheduleRender();
  }
}

function scheduleRender(event) {
  ensureNavigation();
  if (event?.type === 'hashchange' || event?.type === 'popstate') autoRetryBlocked = false;
  if (isStarboardHash()) {
    const host = document.querySelector('[data-server-tab-content]');
    const alreadyRendered = host?.dataset.activeSection === STARBOARD_SECTION && host.querySelector('[data-starboard-page]');
    if (host && !alreadyRendered && !renderInFlight && !autoRetryBlocked) setTimeout(renderStarboard, 0);
  }
}

document.addEventListener('click', async (event) => {
  const starboardLink = event.target.closest('[data-starboard-tab]');
  if (starboardLink) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!isStarboardHash()) history.pushState(null, '', '#starboard');
    autoRetryBlocked = false;
    await renderStarboard();
    return;
  }

  if (event.target.closest('[data-starboard-retry]')) {
    const guildId = guildIdFromPath();
    if (guildId) loadedByGuild.delete(guildId);
    autoRetryBlocked = false;
    await renderStarboard();
    return;
  }
}, true);

window.addEventListener('hashchange', scheduleRender);
window.addEventListener('popstate', scheduleRender);

const observer = new MutationObserver(() => scheduleRender());
observer.observe(document.documentElement, { childList: true, subtree: true });
scheduleRender();