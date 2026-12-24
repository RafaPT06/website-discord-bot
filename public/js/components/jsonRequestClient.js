const DASHBOARD_TTL_MS = 2500;
const RATE_LIMIT_MS = 15000;
const CACHE_LIMIT = 128;

function dashboardGuildRoot(path) {
  return path.match(/^\/api\/dashboard\/servers\/[^/]+(?=\/|$)/)?.[0] || '';
}
function sharedDashboardRead(path) {
  const root = dashboardGuildRoot(path);
  if (!root) return false;
  const section = path.slice(root.length);
  return !section || /^\/(?:channels|welcome|leveling|level-rewards|roles|ai-image-access|image-access|logs|moderation|moderation-access|starboard|backups)$/.test(section) ||
    /^\/layout(?:\/snapshots(?:\/[^/]+(?:\/(?:diff|restore-plan))?)?)?$/.test(section);
}

function remember(cache, key, value) {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
}

/** Shared JSON transport, cache and mutation invalidation. No global fetch override. */
export function createJsonRequestClient({
  request = (...args) => globalThis.fetch(...args),
  origin = () => globalThis.location?.origin || 'http://localhost',
  now = () => Date.now(),
} = {}) {
  const cached = new Map(), pending = new Map(), cooldowns = new Map();
  let sequence = 0;
  const resolveUrl = url => new URL(url, origin());

  function invalidateWhere(matches) {
    for (const [key, entry] of cached) if (matches(entry.url)) cached.delete(key);
    for (const [key, entry] of pending) {
      if (!matches(entry.url)) continue;
      entry.invalidated = true;
      pending.delete(key);
    }
    // A user-triggered refresh must not bypass a server's rate limit.
  }

  function invalidateGuild(guildId) {
    const root = '/api/dashboard/servers/' + encodeURIComponent(guildId);
    const base = origin();
    invalidateWhere(url => url.origin === base && (url.pathname === root || url.pathname.startsWith(root + '/')));
  }

  async function transport(url, { timeoutMs, timeoutMessage, headers, signal, acceptPartial, ...options }) {
    const controller = new AbortController();
    const timeout = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
      ? setTimeout(() => controller.abort(), Number(timeoutMs)) : null;
    const abort = () => controller.abort(signal.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    let response, data;
    try {
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      response = await request(url, { cache: 'no-store', ...options, headers, signal: controller.signal });
      data = await response.json().catch(error => {
        if (controller.signal.aborted || error?.name === 'AbortError') throw error;
        return null;
      });
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    } catch (error) {
      if (controller.signal.aborted || error?.name === 'AbortError') throw new Error(timeoutMessage || 'Request timed out or was cancelled. Try again in a few seconds.');
      throw error;
    } finally {
      if (timeout) clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
    if (!response.ok || (!acceptPartial && data?.ok === false) || data === null) {
      const error = new Error(data?.error || (response.ok ? 'The API returned an unsuccessful or invalid response.' : `Request failed with ${response.status}`));
      error.statusCode = response.ok ? 502 : response.status;
      error.errors = Array.isArray(data?.errors) ? data.errors : [];
      error.diagnostics = data?.diagnostics || null;
      throw error;
    }
    return data;
  }

  async function fetchJson(url, options = {}) {
    const { cacheMs, cacheKey: _legacyCacheKey, force = false, timeoutMs = 15000,
      timeoutMessage, headers, signal, acceptPartial = false, ...fetchOptions } = options;
    const method = String(fetchOptions.method || 'GET').toUpperCase();
    const address = resolveUrl(url);
    const sameOrigin = address.origin === origin();
    const dashboardRead = sameOrigin && sharedDashboardRead(address.pathname);
    const ttl = cacheMs ?? (dashboardRead ? DASHBOARD_TTL_MS : 0);
    const requestHeaders = new Headers(headers);
    if (!requestHeaders.has('content-type')) requestHeaders.set('content-type', 'application/json');
    const transportOptions = { ...fetchOptions, timeoutMs, timeoutMessage, headers: requestHeaders, signal, acceptPartial };
    const guildRoot = sameOrigin && dashboardGuildRoot(address.pathname);
    const mutation = guildRoot && !['GET', 'HEAD', 'OPTIONS'].includes(method);
    if (mutation) {
      const matches = candidate => candidate.origin === address.origin &&
        (candidate.pathname === guildRoot || candidate.pathname.startsWith(guildRoot + '/') ||
          (address.pathname === guildRoot + '/bot' && candidate.pathname === '/api/dashboard/guilds'));
      invalidateWhere(matches);
      // Reads started during a write can be old too, including when a timeout
      // leaves the actual outcome uncertain. Invalidate once more on settlement.
      try { return await transport(url, transportOptions); }
      finally { invalidateWhere(matches); }
    }

    // Only share ordinary GETs; explicit caller cancellation and custom fetch
    // options must not be coupled to another caller's request.
    const share = method === 'GET' && !signal && !acceptPartial && !timeoutMessage && ttl > 0 &&
      Object.keys(fetchOptions).every(key => key === 'method');
    if (!share) return transport(url, transportOptions);
    const key = JSON.stringify([address.href, [...requestHeaders.entries()]]);
    const inFlightKey = JSON.stringify([key, Number(timeoutMs)]);
    if (force) invalidateWhere(candidate => candidate.href === address.href);
    const limited = cooldowns.get(key);
    if (limited && limited.until > now()) throw limited.error;
    if (limited) cooldowns.delete(key);
    const saved = cached.get(key);
    const age = saved ? now() - saved.at : Infinity;
    if (age >= 0 && age < ttl) return saved.data;
    if (pending.has(inFlightKey)) return pending.get(inFlightKey).promise;

    const entry = { url: address, invalidated: false, sequence: ++sequence };
    entry.promise = transport(url, transportOptions).then(data => {
      // Fallback responses are intentionally retryable, never a successful
      // snapshot. An invalidated read cannot replace a newer snapshot.
      if (!entry.invalidated && !data?.fallback && (cached.get(key)?.sequence ?? 0) <= entry.sequence) {
        remember(cached, key, { url: address, at: now(), data, sequence: entry.sequence });
      }
      return data;
    }).catch(error => {
      if (!entry.invalidated && dashboardRead && error.statusCode === 429) {
        remember(cooldowns, key, { until: now() + RATE_LIMIT_MS, error });
      }
      throw error;
    }).finally(() => {
      if (pending.get(inFlightKey) === entry) pending.delete(inFlightKey);
    });
    pending.set(inFlightKey, entry);
    return entry.promise;
  }

  return { fetchJson, invalidateGuild };
}

export const jsonRequestClient = createJsonRequestClient();
