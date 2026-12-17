import { DEMO_BOT_STATS, DEMO_DASHBOARD, DEMO_IMAGE_ACCESS, DEMO_MODERATION_ACCESS, DEMO_SERVER_SETTINGS, DEMO_ROLES, demoServerById, isDemoRoute } from './demoData.js';

const memoryCache = new Map();

export async function fetchJson(url, options = {}) {
  const { cacheKey, cacheMs = 0, timeoutMs = 15000, headers, signal, ...fetchOptions } = options;
  if (cacheKey && cacheMs > 0) {
    const cached = memoryCache.get(cacheKey);
    if (cached && Date.now() - cached.at < cacheMs) return cached.data;
  }

  const controller = new AbortController();
  const timeout = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
    ? setTimeout(() => controller.abort(), Number(timeoutMs))
    : null;

  const requestHeaders = new Headers(headers);
  if (!requestHeaders.has('content-type')) requestHeaders.set('content-type', 'application/json');
  let response, data;
  const abort = () => controller.abort(signal.reason);
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  try {
    response = await fetch(url, {
      cache: 'no-store',
      ...fetchOptions,
      headers: requestHeaders,
      signal: controller.signal,
    });
    data = await response.json().catch(error => {
      if (controller.signal.aborted || error?.name === 'AbortError') throw error;
      return null;
    });
  } catch (err) {
    if (controller.signal.aborted || err?.name === 'AbortError') throw new Error('Request timed out or was cancelled. Try again in a few seconds.');
    throw err;
  } finally {
    if (timeout) clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }

  if (!response.ok || data?.ok === false || data === null) {
    const error = new Error(data?.error || (response.ok ? 'The API returned an unsuccessful or invalid response.' : `Request failed with ${response.status}`));
    error.statusCode = response.ok ? 502 : response.status;
    error.errors = Array.isArray(data?.errors) ? data.errors : [];
    error.diagnostics = data?.diagnostics || null;
    throw error;
  }

  if (cacheKey && cacheMs > 0) memoryCache.set(cacheKey, { at: Date.now(), data });
  return data;
}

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
  return fetchJson('/api/bot-stats', { cacheKey: 'bot-stats', cacheMs: 15000 });
}

export function getBotCommands() {
  return fetchJson('/api/bot-commands', { cacheKey: 'bot-commands', cacheMs: 30000 });
}

export function getChangelog() {
  return fetchJson('/data/changelog.json', { cacheKey: 'changelog', cacheMs: 30000 });
}

export function getDashboardGuilds(mode = 'user') {
  const normalized = mode === 'owner' ? 'owner' : 'user';
  if (isDemoRoute()) {
    const data = { ...DEMO_DASHBOARD, ownerMode: normalized === 'owner' };
    if (normalized !== 'owner') data.installed = DEMO_DASHBOARD.installed.filter((server) => server.manageable);
    return Promise.resolve(data);
  }
  return fetchJson(`/api/dashboard/guilds?mode=${encodeURIComponent(normalized)}`, { cacheKey: `dashboard-guilds:${normalized}`, cacheMs: 10000 });
}

export function getDashboardServer(guildId) {
  if (isDemoRoute()) return Promise.resolve({ ok: true, server: demoServerById(guildId), updatedAt: new Date().toISOString(), demo: true });
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}`, { cacheKey: `dashboard-server:${guildId}`, cacheMs: 10000, timeoutMs: 9000 });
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
  const cacheKey = `image-access:${guildId}`;
  if (force) memoryCache.delete(cacheKey);
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/image-access`, { cacheKey, cacheMs: 15000 });
}

export async function addImageAccessUser(guildId, userId) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real changes are disabled in preview mode.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/image-access`, {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
  memoryCache.delete(`image-access:${guildId}`);
  return data;
}

export async function removeImageAccessUser(guildId, userId) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real changes are disabled in preview mode.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/image-access/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
  memoryCache.delete(`image-access:${guildId}`);
  return data;
}

export function getModerationAccess(guildId, { force = false } = {}) {
  if (isDemoRoute()) return Promise.resolve({ ...DEMO_MODERATION_ACCESS });
  const cacheKey = `moderation-access:${guildId}`;
  if (force) memoryCache.delete(cacheKey);
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/moderation-access`, {
    cacheKey,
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
  memoryCache.delete(`moderation-access:${guildId}`);
  return data;
}

export async function removeModerationAccessUser(guildId, userId) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real changes are disabled in preview mode.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/moderation-access/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
  memoryCache.delete(`moderation-access:${guildId}`);
  return data;
}

function demoSettings(section) {
  const settings = DEMO_SERVER_SETTINGS[section] || {};
  return Promise.resolve({ ok: true, settings: structuredClone(settings), demo: true, updatedAt: new Date().toISOString() });
}

function clearServerCaches(guildId, section) {
  memoryCache.delete(`dashboard-server:${guildId}`);
  memoryCache.delete(`server-settings:${guildId}:${section}`);
  memoryCache.delete(`level-rewards:${guildId}`);
  memoryCache.delete(`roles:${guildId}`);
}

export function invalidateGuildRoles(guildId) {
  memoryCache.delete(`dashboard-server:${guildId}`);
  memoryCache.delete(`roles:${guildId}`);
}

export function invalidateLevelingResources(guildId) {
  invalidateGuildRoles(guildId);
  memoryCache.delete(`level-rewards:${guildId}`);
}

export function getServerSettings(guildId, section) {
  if (isDemoRoute()) return demoSettings(section);
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/${encodeURIComponent(section)}`, { cacheKey: `server-settings:${guildId}:${section}`, cacheMs: 8000 });
}

export async function saveServerSettings(guildId, section, payload) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Log in to make changes.');
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/${encodeURIComponent(section)}`, {
    method: 'PUT',
    body: JSON.stringify(payload || {}),
  });
  clearServerCaches(guildId, section);
  return data;
}

export function getGuildRoles(guildId) {
  if (isDemoRoute()) return Promise.resolve({ ok: true, roles: DEMO_ROLES.map((role) => ({ ...role })), demo: true });
  return fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/roles`, { cacheKey: `roles:${guildId}`, cacheMs: 15000, timeoutMs: 9000 });
}

export async function getLevelRewards(guildId) {
  if (isDemoRoute()) return { ok: true, rewards: DEMO_SERVER_SETTINGS.levelRewards.map((reward) => ({ ...reward })), demo: true };
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/level-rewards`, { cacheKey: `level-rewards:${guildId}`, cacheMs: 8000, timeoutMs: 9000 });
  if (data?.fallback) {
    const errors = Array.isArray(data.errors) ? data.errors.filter(Boolean) : [];
    const error = new Error(errors[0] || 'Level reward API is unavailable.');
    error.errors = errors;
    throw error;
  }
  return data;
}

function cachedLevelRewardsReference(guildId) {
  const rewards = memoryCache.get(`level-rewards:${guildId}`)?.data?.rewards;
  return Array.isArray(rewards) ? rewards : null;
}

function syncCachedLevelReward(rewards, level, roleId) {
  if (!Array.isArray(rewards)) return;
  const normalizedLevel = Number(level);
  const index = rewards.findIndex((reward) => Number(reward?.level) === normalizedLevel);
  const next = { ...(index >= 0 ? rewards[index] : {}), level: normalizedLevel, roleId: String(roleId) };
  if (index >= 0) rewards.splice(index, 1, next);
  else rewards.push(next);
  rewards.sort((a, b) => Number(a?.level || 0) - Number(b?.level || 0));
}

function removeCachedLevelReward(rewards, level) {
  if (!Array.isArray(rewards)) return;
  const normalizedLevel = Number(level);
  for (let index = rewards.length - 1; index >= 0; index -= 1) {
    if (Number(rewards[index]?.level) === normalizedLevel) rewards.splice(index, 1);
  }
}

export async function saveLevelReward(guildId, level, roleId) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Log in to make changes.');
  const visibleRewards = cachedLevelRewardsReference(guildId);
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/level-rewards`, {
    method: 'POST',
    timeoutMs: 9000,
    body: JSON.stringify({ level, roleId }),
  });
  syncCachedLevelReward(visibleRewards, level, roleId);
  clearServerCaches(guildId, 'leveling');
  return data;
}

export async function deleteLevelReward(guildId, level) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Log in to make changes.');
  const visibleRewards = cachedLevelRewardsReference(guildId);
  const data = await fetchJson(`/api/dashboard/servers/${encodeURIComponent(guildId)}/level-rewards/${encodeURIComponent(level)}`, { method: 'DELETE', timeoutMs: 9000 });
  removeCachedLevelReward(visibleRewards, level);
  clearServerCaches(guildId, 'leveling');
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
