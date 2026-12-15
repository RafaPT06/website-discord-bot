const { createHash } = require('node:crypto');
const cache = new Map();
const pending = new Map();
const TTL = 30_000;
async function getUserGuilds(session) {
  const token = session?.accessToken;
  if (!token) throw Object.assign(new Error('Discord session is missing guild access. Log out and log in again.'), { statusCode: 401 });
  const key = createHash('sha256').update(String(session.user?.id || '') + ':' + token).digest('hex');
  const now = Date.now();
  for (const [k, entry] of cache) if (entry.expires <= now) cache.delete(k);
  if (cache.has(key)) return cache.get(key).guilds;
  if (pending.has(key)) return pending.get(key);
  const request = (async () => {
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
      throw error;
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error(response.status === 429 ? 'Discord is rate limiting server permission checks. Wait a few seconds and try again.' : data?.message || 'Could not verify Discord server access.'), { statusCode: response.status });
    if (!Array.isArray(data)) throw Object.assign(new Error('Invalid Discord guild response.'), { statusCode: 502 });
    cache.set(key, { guilds: data, expires: Date.now() + TTL });
    return data;
  })();
  pending.set(key, request);
  try { return await request; } finally { pending.delete(key); }
}
module.exports = { getUserGuilds };
