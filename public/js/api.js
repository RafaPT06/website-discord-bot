import { DEMO_BOT_STATS, DEMO_DASHBOARD, DEMO_IMAGE_ACCESS, DEMO_MODERATION_ACCESS, DEMO_SERVER_SETTINGS, DEMO_ROLES, demoServerById, isDemoRoute } from './demoData.js';

import { jsonRequestClient } from './components/jsonRequestClient.js';

export const { fetchJson } = jsonRequestClient;

// Both Avatar Tracker interfaces use the same endpoints and fresh reads.
const avatarTrackerPath = guildId => '/api/dashboard/servers/' + encodeURIComponent(guildId) + '/avatar-trackers';
const avatarRequest = (url, options = {}) => fetchJson(url, { timeoutMs: 40000, ...options });

export async function getAvatarTrackerData(guildId) {
  if (isDemoRoute()) return {
    trackers: { trackers: [{ userId: '123456789', username: 'DemoRobloxUser', channelId: 'demo-channel', enabled: true }] },
    server: { server: { channels: [{ id: 'demo-channel', name: 'avatar-updates', type: 0 }] } },
  };
  const [trackers, server] = await Promise.all([
    avatarRequest(avatarTrackerPath(guildId)),
    avatarRequest('/api/dashboard/servers/' + encodeURIComponent(guildId)),
  ]);
  return { trackers, server };
}

function mutateAvatarTracker(guildId, userId, method, body) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real changes are disabled in preview mode.');
  const url = avatarTrackerPath(guildId) + (userId == null ? '' : '/' + encodeURIComponent(userId));
  return avatarRequest(url, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}

export async function addAvatarTracker(guildId, user, channelId) {
  return mutateAvatarTracker(guildId, null, 'POST', { user, channelId });
}

export async function updateAvatarTracker(guildId, userId, channelId, enabled) {
  return mutateAvatarTracker(guildId, userId, 'PATCH', { channelId, enabled });
}

export async function removeAvatarTracker(guildId, userId) {
  return mutateAvatarTracker(guildId, userId, 'DELETE');
}

export function getBotStats() {
  if (isDemoRoute()) return Promise.resolve({ ...DEMO_BOT_STATS, updatedAt: new Date().toISOString() });
  return fetchJson('/api/bot-stats', { cacheMs: 15000 });
}

export function getBotCommands() {
  return fetchJson('/api/bot-commands', { cacheMs: 30000 });
}

export function getChangelog() {
  return fetchJson('/data/changelog.json', { cacheMs: 30000 });
}

export function getDashboardGuilds(mode = 'user') {
  const normalized = mode === 'owner' ? 'owner' : 'user';
  if (isDemoRoute()) {
    const data = { ...DEMO_DASHBOARD, ownerMode: normalized === 'owner' };
    if (normalized !== 'owner') data.installed = DEMO_DASHBOARD.installed.filter((server) => server.manageable);
    return Promise.resolve(data);
  }
  return fetchJson(`/api/dashboard/guilds?mode=${encodeURIComponent(normalized)}`, { cacheMs: 10000 });
}

export function getDashboardServer(guildId) {
  if (isDemoRoute()) return Promise.resolve({ ok: true, server: demoServerById(guildId), updatedAt: new Date().toISOString(), demo: true });
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}`, { cacheMs: 10000, timeoutMs: 9000 });
}

// An explicit refresh reads only channel data, not saved settings or the whole dashboard.
export function getDashboardChannels(guildId) {
  if (isDemoRoute()) return Promise.reject(new Error('Demo channel data is read-only.'));
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/channels`, {
    cacheMs: 2500, force: true, timeoutMs: 16000,
  });
}

// Always read fresh saved diagnostics. Demo mode never contacts the bot API.
export function getPanelDiagnostics(guildId) {
  if (isDemoRoute()) return Promise.resolve({
    ok: true, guildId, demo: true, commandCount: DEMO_BOT_STATS.commands, checkedAt: new Date().toISOString(),
    permissions: ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ManageChannels'].map(key => ({
      key, granted: key !== 'ManageChannels',
    })),
    destinations: [
      { key: 'deploy', state: 'enabled', channelId: 'demo-ch-logs' },
      { key: 'roblox', state: 'not_configured', channelId: null },
      { key: 'errors', state: 'disabled', channelId: 'demo-ch-mod-logs' },
      { key: 'feed', state: 'enabled', channelId: 'demo-ch-general', level: 2 },
    ],
  });
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/panel-diagnostics`, { cacheMs: 0, timeoutMs: 10000 });
}

// A single destination is changed at a time; the session identity is
// attached by the website server, never taken from caller-supplied data.
export function updateSystemDestination(guildId, key, payload) {
  if (isDemoRoute()) return Promise.reject(new Error('Demo mode is read-only.'));
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/system-destinations/${encodeURIComponent(key)}`, {
    method: 'PUT', body: JSON.stringify(payload), timeoutMs: 16000,
  });
}

// Activity is fetched only on demand. The demo remains entirely local.
export function getPanelActivity(guildId) {
  if (isDemoRoute()) {
    const now = Date.now();
    const ago = minutes => new Date(now - minutes * 60_000).toISOString();
    return Promise.resolve({
      ok: true, guildId, demo: true, checkedAt: ago(0),
      topCommands: [
        { command: 'help', uses: 128, failures: 0 },
        { command: 'cat', uses: 84, failures: 2 },
        { command: 'level', uses: 36, failures: 0 },
      ],
      slowCommands: [
        { command: 'roblox_profile', avgMs: 240, maxMs: 520, samples: 14 },
        { command: 'cat', avgMs: 82, maxMs: 140, samples: 84 },
      ],
      recentErrors: [{ command: 'cat', createdAt: ago(35) }],
      events: [
        { kind: 'feed_test', createdAt: ago(12) },
        { kind: 'deploy_test', createdAt: ago(48) },
        { kind: 'setup_wizard', createdAt: ago(150) },
      ],
    });
  }
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/panel-activity`, { cacheMs: 0, timeoutMs: 10000 });
}

export function searchGuildUsers(guildId, query, limit = 8) {
  const q = String(query || '').trim();
  if (isDemoRoute()) {
    const haystack = [...(DEMO_MODERATION_ACCESS.defaultUsers || []), ...(DEMO_MODERATION_ACCESS.users || []), ...(DEMO_IMAGE_ACCESS.defaultUsers || []), ...(DEMO_IMAGE_ACCESS.users || [])];
    const users = haystack
      .filter((user, index, arr) => arr.findIndex((item) => (item.userId || item.id) === (user.userId || user.id)) === index)
      .filter((user) => !q || String(user.displayName || user.username || user.userId || user.id || '').toLowerCase().includes(q.toLowerCase()) || String(user.userId || user.id || '').includes(q))
      .slice(0, limit)
      .map((user) => ({ userId: user.userId || user.id, username: user.username || null, displayName: user.displayName || user.label || user.username || user.id, avatarUrl: user.avatarUrl || null }));
    return Promise.resolve({ ok: true, users, demo: true });
  }
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/users/search?q=${encodeURIComponent(q)}&limit=${encodeURIComponent(limit)}`);
}

export function getImageAccess(guildId, { force = false } = {}) {
  if (isDemoRoute()) return Promise.resolve({ ...DEMO_IMAGE_ACCESS });
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/image-access`, { force, cacheMs: 15000 });
}

export async function addImageAccessUser(guildId, userId) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real changes are disabled in preview mode.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/image-access`, {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
  return data;
}

export async function removeImageAccessUser(guildId, userId) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real changes are disabled in preview mode.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/image-access/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
  return data;
}

export function getModerationAccess(guildId, { force = false } = {}) {
  if (isDemoRoute()) return Promise.resolve({ ...DEMO_MODERATION_ACCESS });
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/moderation-access`, {
    force,
    cacheMs: 15000,
    timeoutMs: 9000,
  });
}

export async function addModerationAccessUser(guildId, userId) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real changes are disabled in preview mode.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/moderation-access`, {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
  return data;
}

export async function removeModerationAccessUser(guildId, userId) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real changes are disabled in preview mode.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/moderation-access/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
  return data;
}

function demoSettings(section) {
  const settings = DEMO_SERVER_SETTINGS[section] || {};
  return Promise.resolve({ ok: true, settings: structuredClone(settings), demo: true, updatedAt: new Date().toISOString() });
}

export const invalidateDashboardReads = jsonRequestClient.invalidateGuild;

export function getServerSettings(guildId, section, { force = false } = {}) {
  if (isDemoRoute()) return demoSettings(section);
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/${encodeURIComponent(section)}`, { cacheMs: 8000, force });
}

export async function saveServerSettings(guildId, section, payload) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Log in to make changes.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/${encodeURIComponent(section)}`, {
    method: 'PUT',
    body: JSON.stringify(payload || {}),
  });
  return data;
}

export function getGuildRoles(guildId) {
  if (isDemoRoute()) return Promise.resolve({ ok: true, roles: DEMO_ROLES.map((role) => ({ ...role })), demo: true });
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/roles`, { cacheMs: 15000, timeoutMs: 9000 });
}

export async function getLevelRewards(guildId) {
  if (isDemoRoute()) return { ok: true, rewards: DEMO_SERVER_SETTINGS.levelRewards.map((reward) => ({ ...reward })), demo: true };
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/level-rewards`, { cacheMs: 8000, timeoutMs: 9000 });
  if (data?.fallback) {
    const errors = Array.isArray(data.errors) ? data.errors.filter(Boolean) : [];
    const error = new Error(errors[0] || 'Level reward API is unavailable.');
    error.errors = errors;
    throw error;
  }
  return data;
}

export async function saveLevelReward(guildId, level, roleId) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Log in to make changes.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/level-rewards`, {
    method: 'POST',
    timeoutMs: 9000,
    body: JSON.stringify({ level, roleId }),
  });
  return data;
}

export async function deleteLevelReward(guildId, level) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Log in to make changes.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/level-rewards/${encodeURIComponent(level)}`, { method: 'DELETE', timeoutMs: 9000 });
  return data;
}

export async function simulateDashboardEvent(guildId, event, payload = {}) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real Discord events are disabled.');
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/simulations/${encodeURIComponent(event)}`, {
    method: 'POST',
    timeoutMs: 20000,
    body: JSON.stringify(payload || {}),
  });
}

export async function requestDashboardPreview(kind, payload, { signal } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  const abortFromCaller = () => controller.abort(signal.reason);
  if (signal?.aborted) abortFromCaller();
  else signal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
    if (controller.signal.aborted) throw new Error('Preview request was cancelled.');
    const response = await fetch(`/api/dashboard/preview/${encodeURIComponent(kind)}`, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ ...(payload || {}), demo: isDemoRoute() }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.error || `Preview request failed with ${response.status}`);
    }

    const blob = await response.blob();
    if (controller.signal.aborted) throw new Error('Preview request was cancelled.');
    if (!blob.size || !blob.type.startsWith('image/')) throw new Error('The preview API did not return an image.');
    return blob;
  } catch (err) {
    if (signal?.aborted) throw new Error('Preview request was cancelled.');
    if (controller.signal.aborted || err?.name === 'AbortError') throw new Error('Preview request timed out.');
    throw err;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}
