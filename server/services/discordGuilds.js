const { createHash } = require('node:crypto');
const cache = new Map();
const pending = new Map();
const TTL = 30_000;

async function getUserGuilds(session, { fresh = false } = {}) {
  const token = session?.accessToken;
  if (!token) throw Object.assign(new Error('Discord session is missing guild access. Log out and log in again.'), { statusCode: 401 });
  const key = createHash('sha256').update(String(session.user?.id || '') + ':' + token).digest('hex');
  const now = Date.now();
  for (const [k, entry] of cache) if (entry.expires <= now) cache.delete(k);

  // A write must never authorize itself using a completed cached grant or
  // an older ordinary read. Concurrent fresh checks may share one request.
  const previous = pending.get(key);
  if (fresh) cache.delete(key);
  if (previous && (!fresh || previous.fresh)) return previous.promise;
  if (!fresh && cache.has(key)) return cache.get(key).guilds;

  const entry = { fresh, promise: null, replacement: null };
  if (previous) previous.replacement = entry;
  pending.set(key, entry);
  entry.promise = (async () => {
    let response;
    try {
      response = await fetch('https://discord.com/api/v10/users/@me/guilds', {
        headers: { authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(6500)
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw Object.assign(new Error('Discord permission check timed out.'), { statusCode: 504 });
      }
      throw Object.assign(new Error('Could not verify Discord server access.'), { statusCode: 502 });
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error(response.status === 429 ? 'Discord is rate limiting server permission checks. Wait a few seconds and try again.' : 'Could not verify Discord server access.'), { statusCode: response.status });
    if (!Array.isArray(data)) throw Object.assign(new Error('Invalid Discord guild response.'), { statusCode: 502 });
    return data;
  })().then(guilds => {
    // An older read finishing after a fresh check must not restore a
    // revoked permission in the cache or return that superseded snapshot.
    if (entry.replacement) return entry.replacement.promise;
    if (pending.get(key) === entry) cache.set(key, { guilds, expires: Date.now() + TTL });
    return guilds;
  }, error => {
    if (entry.replacement) return entry.replacement.promise;
    throw error;
  }).finally(() => {
    if (pending.get(key) === entry) pending.delete(key);
  });
  return entry.promise;
}
module.exports = { getUserGuilds };
