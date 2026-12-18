const { createHash } = require('node:crypto');

const cache = new Map();
const pending = new Map();
const PROFILE_TTL = 120_000;
const FAILURE_TTL = 15_000;
const MAX_ENTRIES = 512;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const validId = id => /^\d{15,25}$/.test(String(id || ''));
const validHash = hash => /^(?:a_)?[a-f0-9]{32}$/i.test(String(hash || ''));

function formatDiscordUser(user) {
  return {
    id: user.id,
    username: user.username,
    globalName: user.global_name || null,
    avatar: user.avatar || null,
    accentColor: user.accent_color || null,
  };
}

function remember(key, profile, ttl) {
  const now = Date.now();
  for (const [k, item] of cache) if (item.expires <= now) cache.delete(k);
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value);
  cache.set(key, { profile, expires: now + ttl });
}

/** Refresh only display identity; never alter the signed session or its access. */
async function getCurrentDiscordUser(session, { fetchImpl = fetch } = {}) {
  const stored = session?.user;
  const token = session?.accessToken;
  if (!stored || !token || (session.expiresAt && session.expiresAt <= Date.now())) return stored || null;
  const key = createHash('sha256').update(String(stored.id) + ':' + token).digest('hex');
  const cached = cache.get(key);
  if (cached?.expires > Date.now()) return cached.profile || stored;
  if (!pending.has(key)) {
    const request = (async () => {
      try {
        const response = await fetchImpl('https://discord.com/api/v10/users/@me', {
          headers: { authorization: 'Bearer ' + token },
          signal: AbortSignal.timeout(2500),
        });
        if (!response.ok) throw new Error('Discord profile unavailable');
        const user = await response.json();
        if (String(user?.id) !== String(stored.id)) throw new Error('Discord identity mismatch');
        const profile = formatDiscordUser(user);
        remember(key, profile, PROFILE_TTL);
        return profile;
      } catch {
        remember(key, null, FAILURE_TTL);
        return null;
      }
    })();
    pending.set(key, request);
    request.finally(() => pending.delete(key));
  }
  return (await pending.get(key)) || stored;
}

function discordAvatarUrl(user, size = 128) {
  if (!validId(user?.id) || !validHash(user?.avatar)) return null;
  const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
  const dimension = [64, 128, 256].includes(size) ? size : 128;
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=${dimension}`;
}

/** Bounded, fixed-host image fallback for the signed-in account only. */
async function fetchDiscordAvatar(user, { fetchImpl = fetch } = {}) {
  const url = discordAvatarUrl(user);
  if (!url) return null;
  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(4500),
    redirect: 'error',
  });
  const type = (response.headers.get('content-type') || '').split(';')[0].trim();
  const length = Number(response.headers.get('content-length'));
  if (!response.ok || !/^image\/(png|gif|webp|jpeg)$/i.test(type) || length > MAX_AVATAR_BYTES || !response.body) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_AVATAR_BYTES) return null;
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return size ? { type, body: Buffer.concat(chunks, size) } : null;
}

module.exports = { formatDiscordUser, getCurrentDiscordUser, discordAvatarUrl, fetchDiscordAvatar };
