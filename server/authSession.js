const crypto = require('crypto');

const SESSION_COOKIE = 'meowz_session';
const STATE_COOKIE = 'meowz_oauth_state';
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const STATE_MAX_AGE_SECONDS = 10 * 60;
const SESSION_VERSION = 'v2';
const SESSION_AAD = Buffer.from('meowz_session:v2', 'utf8');

function getSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('Missing SESSION_SECRET.');
  return secret;
}

function base64url(input) {
  return Buffer.from(input).toString('base64url');
}

function sign(value) {
  return crypto.createHmac('sha256', getSecret()).update(value).digest('base64url');
}

// Separate the encryption key from the legacy cookie/state signing key.
// An authenticated, random-nonce envelope protects the OAuth token at rest.
function sessionKey() {
  return crypto.createHmac('sha256', getSecret()).update('meowz-session-encryption-v2').digest();
}

function parseCookies(req) {
  const header = typeof req.headers?.cookie === 'string' ? req.headers.cookie : '';
  return Object.fromEntries(
    header.split(';').map(part => part.trim()).filter(Boolean).map(part => {
      const index = part.indexOf('=');
      if (index === -1) return [part, ''];
      try {
        return [decodeURIComponent(part.slice(0, index)), decodeURIComponent(part.slice(index + 1))];
      } catch {
        return null;
      }
    }).filter(Boolean)
  );
}

function cookieOptions(maxAgeSeconds) {
  const parts = ['HttpOnly', 'Path=/', 'SameSite=Lax', `Max-Age=${maxAgeSeconds}`];
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  return parts.join('; ');
}

function setCookie(res, name, value, maxAgeSeconds) {
  res.append('Set-Cookie', `${encodeURIComponent(name)}=${encodeURIComponent(value)}; ${cookieOptions(maxAgeSeconds)}`);
}

function clearCookie(res, name) {
  setCookie(res, name, '', 0);
}

function createSignedValue(payload) {
  const encoded = base64url(JSON.stringify(payload));
  return `${encoded}.${sign(encoded)}`;
}

function validExpiry(payload, now = Date.now()) {
  return Boolean(payload && typeof payload === 'object' && !Array.isArray(payload)
    && Number.isFinite(payload.exp) && payload.exp > now);
}

function readSignedValue(value) {
  if (typeof value !== 'string' || value.length > 8192 || !process.env.SESSION_SECRET) return null;
  const parts = value.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [encoded, signature] = parts;
  const a = Buffer.from(signature);
  const b = Buffer.from(sign(encoded));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    return validExpiry(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function sealSession(payload) {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', sessionKey(), nonce, { authTagLength: 16 });
  cipher.setAAD(SESSION_AAD);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return [SESSION_VERSION, base64url(nonce), base64url(ciphertext), base64url(cipher.getAuthTag())].join('.');
}

function unsealSession(value) {
  if (typeof value !== 'string' || value.length > 8192 || !process.env.SESSION_SECRET) return null;
  const [version, nonce, encrypted, tag, ...rest] = value.split('.');
  if (version !== SESSION_VERSION || rest.length || ![nonce, encrypted, tag].every(part => typeof part === 'string' && /^[A-Za-z0-9_-]+$/.test(part))) return null;
  try {
    const iv = Buffer.from(nonce, 'base64url');
    const authTag = Buffer.from(tag, 'base64url');
    const ciphertext = Buffer.from(encrypted, 'base64url');
    // Reject non-canonical or shortened encodings as well as invalid tags.
    if (iv.length !== 12 || authTag.length !== 16 || base64url(iv) !== nonce
        || base64url(authTag) !== tag || base64url(ciphertext) !== encrypted) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', sessionKey(), iv, { authTagLength: 16 });
    decipher.setAAD(SESSION_AAD);
    decipher.setAuthTag(authTag);
    const parsed = JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8'));
    return validExpiry(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function effectiveExpiry(payload) {
  // A Discord token expiry can shorten, but never extend, the session.
  if (!validExpiry(payload)) return null;
  if (payload.expiresAt !== undefined && payload.expiresAt !== null) {
    if (!Number.isFinite(payload.expiresAt)) return null;
    return Math.min(payload.exp, payload.expiresAt);
  }
  return payload.exp;
}

function validSession(payload) {
  const expires = effectiveExpiry(payload);
  return Boolean(payload?.user && typeof payload.user === 'object'
    && typeof payload.user.id === 'string' && payload.user.id.trim()
    && expires && expires > Date.now());
}

function readSessionValue(value) {
  const payload = typeof value === 'string' && value.startsWith(SESSION_VERSION + '.')
    ? unsealSession(value)
    : readSignedValue(value); // Existing signed sessions survive deployment until their original expiry.
  return validSession(payload) ? payload : null;
}

function writeSession(res, payload) {
  const expires = effectiveExpiry(payload);
  if (!validSession(payload)) throw new Error('Invalid or expired Discord session.');
  const exp = Math.min(expires, Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  setCookie(res, SESSION_COOKIE, sealSession({ ...payload, exp }), Math.max(0, Math.ceil((exp - Date.now()) / 1000)));
}

function setOAuthState(res, state) {
  setCookie(res, STATE_COOKIE, createSignedValue({ state, exp: Date.now() + STATE_MAX_AGE_SECONDS * 1000 }), STATE_MAX_AGE_SECONDS);
}

function readOAuthState(req) {
  const payload = readSignedValue(parseCookies(req)[STATE_COOKIE]);
  return typeof payload?.state === 'string' && payload.state && !payload.user ? payload : null;
}

function clearOAuthState(res) { clearCookie(res, STATE_COOKIE); }

function setSession(res, sessionData) {
  const payload = sessionData?.user ? sessionData : { user: sessionData };
  writeSession(res, { ...payload, exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000 });
}

function readSession(req) {
  return readSessionValue(parseCookies(req)[SESSION_COOKIE]);
}

// Upgrade an existing signed cookie when the dashboard checks login status.
// Preserve the original remaining lifetime; do not renew it silently.
function upgradeLegacySession(req, res, next) {
  if (req.method === 'GET' && ['/api/me', '/auth/me'].includes(req.path?.toLowerCase())) {
    const value = parseCookies(req)[SESSION_COOKIE];
    if (value && !value.startsWith(SESSION_VERSION + '.')) {
      const session = readSessionValue(value);
      if (session) {
        try { writeSession(res, session); } catch { clearCookie(res, SESSION_COOKIE); }
      } else clearCookie(res, SESSION_COOKIE);
    }
  }
  return next();
}

function clearSession(res) { clearCookie(res, SESSION_COOKIE); }

module.exports = { setOAuthState, readOAuthState, clearOAuthState, setSession, readSession, clearSession, upgradeLegacySession };
