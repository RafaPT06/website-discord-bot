import { getDashboardGuilds } from '../api.js';

const SNAPSHOT_PREFIX = 'meowzDashboardDirectory:v2:';
const FRESH_MS = 10_000;
const SNAPSHOT_MS = 300_000;

export function dashboardDirectoryScope(user, mode, demo = false) {
  const view = mode === 'owner' ? 'owner' : 'user';
  if (!demo && !user?.id) return null;
  return { key: demo ? `demo:${view}` : `user:${user.id}:${view}`, mode: view, persist: !demo };
}

function snapshotServer(server) {
  // The early shell and switcher only need directory metadata, not settings,
  // member lists, channel lists or other full server-detail data.
  return {
    id: String(server.id), name: server.name, iconUrl: server.iconUrl,
    memberCount: server.memberCount, accessLabel: server.accessLabel,
    manageable: server.manageable, ownerView: server.ownerView,
  };
}

export function createDashboardDirectory({
  load, storage = () => globalThis.sessionStorage, now = Date.now,
} = {}) {
  const pending = new Map();
  const fresh = new Map();

  function readServers(scope) {
    if (!scope) return [];
    const current = fresh.get(scope.key);
    if (current && now() - current.at < SNAPSHOT_MS) return current.data.installed.map(snapshotServer);
    if (!scope.persist) return [];
    try {
      const parsed = JSON.parse(storage()?.getItem(SNAPSHOT_PREFIX + scope.key) || 'null');
      if (!parsed || !Number.isFinite(parsed.at) || now() - parsed.at >= SNAPSHOT_MS || now() < parsed.at || !Array.isArray(parsed.servers)) return [];
      return parsed.servers;
    } catch { return []; }
  }

  function loadDirectory(scope) {
    if (!scope) return Promise.reject(new Error('Sign in to load available servers.'));
    const cached = fresh.get(scope.key);
    if (cached && now() - cached.at < FRESH_MS) return Promise.resolve(cached.data);
    if (pending.has(scope.key)) return pending.get(scope.key);
    const request = Promise.resolve().then(() => load(scope.mode)).then(data => {
      if (data?.ok === false || !Array.isArray(data?.installed)) throw new Error('Invalid server directory response.');
      const at = now();
      fresh.set(scope.key, { at, data });
      // An authoritative empty directory replaces old entries as well.
      if (scope.persist) {
        try {
          storage()?.setItem(SNAPSHOT_PREFIX + scope.key, JSON.stringify({ at, servers: data.installed.map(snapshotServer) }));
        } catch { /* Optional, including blocked or full browser storage. */ }
      }
      return data;
    }).finally(() => pending.delete(scope.key));
    pending.set(scope.key, request);
    return request;
  }

  return { readServers, loadDirectory };
}

export const dashboardDirectory = createDashboardDirectory({ load: getDashboardGuilds });
