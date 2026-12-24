const { readSession } = require('../authSession');
const { requestBotApi } = require('../api/botApi');
const { getUserGuilds } = require('../services/discordGuilds');

const MANAGE_GUILD = 0x20n;
const ADMINISTRATOR = 0x8n;
const LEGACY_OWNER_ID = '861228909851705366';
const INSTALLED_TTL = 10_000;
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function requiresFreshGuildPermissions(req) {
  return !READ_METHODS.has(String(req.method || '').toUpperCase());
}
let installedCache;
let installedPending;

function getOwnerId({ legacyFallback = false, trim = true } = {}) {
  const value = String(process.env.OWNER_ID || process.env.BOT_OWNER_ID || process.env.DASHBOARD_OWNER_ID || (legacyFallback ? LEGACY_OWNER_ID : ''));
  return trim ? value.trim() : value;
}

function isBotOwner(session, options) {
  const ownerId = getOwnerId(options);
  return Boolean(ownerId && String(session?.user?.id || '') === ownerId);
}

function hasManageGuild(permissions) {
  try {
    const value = BigInt(permissions || '0');
    return Boolean((value & ADMINISTRATOR) || (value & MANAGE_GUILD));
  } catch {
    return false;
  }
}

function createRequireAuth({ message = 'Login required.' } = {}) {
  return (req, res, next) => {
    const session = readSession(req);
    if (!session?.user) return res.status(401).json({ ok: false, error: message });
    req.sessionData = session;
    return next();
  };
}

const requireAuth = createRequireAuth();
function requirePreviewAccess(req, res, next) {
  if (req.body?.demo === true) return next();
  return requireAuth(req, res, next);
}

async function getInstalledGuildIds() {
  if (installedCache && installedCache.expires > Date.now()) return installedCache.ids;
  if (installedPending) return installedPending;
  installedPending = (async () => {
    const data = await requestBotApi('/api/guilds', { timeoutMs: 5500 });
    const ids = new Set((Array.isArray(data?.guilds) ? data.guilds : []).map(guild => String(guild.id)));
    installedCache = { ids, expires: Date.now() + INSTALLED_TTL };
    return ids;
  })();
  try { return await installedPending; } finally { installedPending = null; }
}

function createRequireServerAccess({
  installed = false,
  readOnly = false,
  idPattern = /^\d{15,25}$/,
  trimId = true,
  ownerOptions,
  invalidIdMessage = 'Invalid Discord server ID.',
  missingTokenMessage = 'Discord session is missing guild access. Log out and log in again.',
  fallbackMessage = 'Could not verify Discord server access.',
} = {}) {
  return async (req, res, next) => {
    const session = req.sessionData;
    if (!session?.user) return res.status(401).json({ ok: false, error: 'Login required.' });
    const raw = String(req.params.guildId || '');
    const guildId = trimId ? raw.trim() : raw;
    if (!idPattern.test(guildId)) return res.status(400).json({ ok: false, error: invalidIdMessage });
    try {
      if (installed && !(await getInstalledGuildIds()).has(guildId)) {
        return res.status(404).json({ ok: false, error: 'Meowz is not installed in this server.' });
      }
      if (!isBotOwner(session, ownerOptions)) {
        if (!session.accessToken) return res.status(401).json({ ok: false, error: missingTokenMessage });
        const guilds = await getUserGuilds(session, { fresh: !readOnly && requiresFreshGuildPermissions(req) });
        const guild = (Array.isArray(guilds) ? guilds : []).find(item => String(item.id) === guildId);
        if (!guild || !hasManageGuild(guild.permissions)) {
          return res.status(403).json({ ok: false, error: 'Manage Server permission is required.' });
        }
      }
      req.guildId = guildId;
      return next();
    } catch (err) {
      return res.status(err.statusCode || 502).json({ ok: false, error: err.message || fallbackMessage });
    }
  };
}

const requireServerAccess = createRequireServerAccess();
const requireDashboardServerAccess = createRequireServerAccess({ installed: true, fallbackMessage: 'Could not verify server access.' });
// Image previews are POSTs for their render payload but do not change Discord
// or persisted settings. Keep the normal read cache for this one route.
const requireDashboardPreviewServerAccess = createRequireServerAccess({ installed: true, readOnly: true, fallbackMessage: 'Could not verify server access.' });
const requireGuildManager = createRequireServerAccess({
  idPattern: /^\d{16,22}$/, trimId: false, ownerOptions: { trim: false },
  invalidIdMessage: 'Invalid server ID.', missingTokenMessage: 'Please log in again.',
  fallbackMessage: 'Could not verify Discord permissions.',
});

module.exports = {
  getOwnerId, isBotOwner, hasManageGuild, createRequireAuth, requireAuth,
  requirePreviewAccess, requireServerAccess, requireDashboardServerAccess, requireDashboardPreviewServerAccess,
  requiresFreshGuildPermissions,
  requireGuildManager, createRequireServerAccess,
};
