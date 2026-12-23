const express = require('express');
const { discordAvatarUrl } = require('../services/discordProfile');
const { requestBotApi, getBotApiDiagnostics } = require('../api/botApi');
const { requireAuth, requireDashboardServerAccess, getOwnerId, isBotOwner } = require('../middleware/access');

const router = express.Router();
function mergeDefaultAccessUsers(req, data = {}) {
  const defaults = Array.isArray(data.defaultUsers) ? [...data.defaultUsers] : [];
  const seen = new Set(defaults.map((user) => String(user.userId || user.id || '')).filter(Boolean));
  const ownerId = getOwnerId();
  if (ownerId && !seen.has(ownerId)) {
    defaults.unshift({ userId: ownerId, displayName: 'Bot Owner', username: null, avatarUrl: null, source: 'bot_owner', removable: false });
    seen.add(ownerId);
  }
  const sessionUser = req.sessionData?.user;
  if (sessionUser?.id && !seen.has(String(sessionUser.id))) {
    defaults.push({
      userId: String(sessionUser.id),
      displayName: sessionUser.globalName || sessionUser.username || 'Current Manager',
      username: sessionUser.username ? `@${sessionUser.username}` : null,
      avatarUrl: discordAvatarUrl(sessionUser),
      source: isBotOwner(req.sessionData) ? 'bot_owner' : 'manage_server',
      removable: false,
    });
  }
  return { ...data, defaultUsers: defaults };
}

function normalizeSnowflake(value, label, { nullable = false } = {}) {
  if ((value === null || value === '' || value === undefined) && nullable) return null;
  const clean = String(value || '').trim();
  if (!/^\d{15,25}$/.test(clean)) {
    const error = new Error(`Invalid ${label}.`);
    error.statusCode = 400;
    throw error;
  }
  return clean;
}

function normalizeLevel(value) {
  const level = Number(value);
  if (!Number.isInteger(level) || level < 1 || level > 1000) {
    const error = new Error('Reward level must be a whole number between 1 and 1000.');
    error.statusCode = 400;
    throw error;
  }
  return level;
}

function normalizeLevelingPayload(body = {}) {
  const xp = Number(body.xpPerMessage);
  const cooldown = Number(body.cooldownSeconds);
  if (!Number.isFinite(xp) || xp < 1 || xp > 500) {
    const error = new Error('XP per message must be between 1 and 500.');
    error.statusCode = 400;
    throw error;
  }
  if (!Number.isFinite(cooldown) || cooldown < 5 || cooldown > 3600) {
    const error = new Error('Cooldown must be between 5 and 3600 seconds.');
    error.statusCode = 400;
    throw error;
  }
  return {
    enabled: Boolean(body.enabled),
    channelId: normalizeSnowflake(body.channelId, 'level-up channel ID', { nullable: true }),
    xpPerMessage: Math.round(xp),
    cooldownSeconds: Math.round(cooldown),
    stackRoles: Boolean(body.stackRoles),
  };
}

function normalizeModerationPayload(body = {}) {
  return {
    enabled: Boolean(body.enabled),
    warningsEnabled: Boolean(body.warningsEnabled),
    automodEnabled: Boolean(body.automodEnabled),
    antiSpam: Boolean(body.antiSpam),
    linkFilter: Boolean(body.linkFilter),
    inviteFilter: Boolean(body.inviteFilter),
    modLogChannelId: normalizeSnowflake(body.modLogChannelId, 'moderation log channel ID', { nullable: true }),
    blockedWords: String(body.blockedWords || '').trim().slice(0, 2000),
  };
}

function apiError(res, err, fallback) {
  return res.status(err.statusCode || 502).json({
    ok: false,
    error: err.message || fallback,
    errors: Array.isArray(err.errors) ? err.errors : [],
    diagnostics: getBotApiDiagnostics(),
  });
}

// Keep the web dashboard read-only and scoped to the current installed guild.
// This intentionally does not forward owner-only panel data or upstream errors.
router.get('/dashboard/servers/:guildId/panel-diagnostics', requireAuth, requireDashboardServerAccess, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/panel-diagnostics`, { timeoutMs: 6500 });
    if (data?.ok !== true || String(data.guildId) !== String(req.guildId)) throw new Error('Invalid diagnostics response.');
    const permissions = (Array.isArray(data.permissions) ? data.permissions : [])
      .filter(item => ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ManageChannels'].includes(item?.key))
      .map(item => ({ key: item.key, granted: typeof item.granted === 'boolean' ? item.granted : null }));
    const destinations = (Array.isArray(data.destinations) ? data.destinations : [])
      .filter(item => ['deploy', 'roblox', 'errors', 'feed'].includes(item?.key))
      .map(item => ({
        key: item.key,
        state: ['enabled', 'disabled', 'not_configured', 'unavailable'].includes(item.state) ? item.state : 'unavailable',
        channelId: /^\d{15,25}$/.test(String(item.channelId || '')) ? String(item.channelId) : null,
        ...(item.key === 'feed' && [1, 2, 3].includes(item.level) ? { level: item.level } : {}),
      }));
    return res.json({
      ok: true, guildId: req.guildId, permissions, destinations,
      commandCount: Number.isInteger(data.commandCount) && data.commandCount >= 0 ? data.commandCount : null,
      checkedAt: typeof data.checkedAt === 'string' && Number.isFinite(Date.parse(data.checkedAt)) ? data.checkedAt : null,
    });
  } catch {
    return res.status(503).json({ ok: false, error: 'Bot diagnostics unavailable. Try again later.' });
  }
});

// Manager-only activity: return only bounded aggregate metrics and known
// panel event categories. Never forward user rankings, messages or errors.
router.get('/dashboard/servers/:guildId/panel-activity', requireAuth, requireDashboardServerAccess, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/panel-activity`, { timeoutMs: 6500 });
    if (data?.ok !== true || String(data.guildId) !== String(req.guildId)) throw new Error('Invalid activity response.');
    const command = value => typeof value === 'string' && /^[a-z0-9_-]{1,32}$/.test(value);
    const count = value => Number.isSafeInteger(value) && value >= 0;
    const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
    const select = (rows, max, convert) => Array.isArray(rows) ? rows.slice(0, max).map(convert).filter(Boolean) : null;
    const topCommands = select(data.topCommands, 10, row => command(row?.command) && count(row.uses) && count(row.failures) && row.failures <= row.uses
      ? { command: row.command, uses: row.uses, failures: row.failures } : null);
    const slowCommands = select(data.slowCommands, 8, row => command(row?.command) && count(row.avgMs) && count(row.maxMs) && count(row.samples) && row.avgMs <= row.maxMs
      ? { command: row.command, avgMs: row.avgMs, maxMs: row.maxMs, samples: row.samples } : null);
    const recentErrors = select(data.recentErrors, 5, row => command(row?.command) && validTime(row.createdAt)
      ? { command: row.command, createdAt: row.createdAt } : null);
    const events = select(data.events, 12, row => ['setup', 'setup_wizard', 'deploy_test', 'feed_test', 'logs_clear', 'error'].includes(row?.kind) && validTime(row.createdAt)
      ? { kind: row.kind, createdAt: row.createdAt } : null);
    return res.json({ ok: true, guildId: req.guildId, topCommands, slowCommands, recentErrors, events,
      checkedAt: validTime(data.checkedAt) ? data.checkedAt : null });
  } catch {
    return res.status(503).json({ ok: false, error: 'Bot activity unavailable. Try again later.' });
  }
});

router.get('/dashboard/servers/:guildId/leveling', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    return res.json(await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/leveling`, { timeoutMs: 6500 }));
  } catch (err) {
    return apiError(res, err, 'Could not load leveling settings.');
  }
});

router.put('/dashboard/servers/:guildId/leveling', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const payload = normalizeLevelingPayload(req.body || {});
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/leveling`, {
      method: 'PUT',
      timeoutMs: 6500,
      body: JSON.stringify(payload),
    });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not save leveling settings.');
  }
});

router.get('/dashboard/servers/:guildId/level-rewards', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/level-rewards`, { timeoutMs: 6500 });
    const rewards = Array.isArray(data?.rewards) ? data.rewards : [];
    return res.json({ ...data, ok: data?.ok !== false, rewards, available: true, sourcePath: `/api/guilds/${req.guildId}/level-rewards` });
  } catch (err) {
    return apiError(res, err, 'Could not load level rewards.');
  }
});

router.post('/dashboard/servers/:guildId/level-rewards', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const level = normalizeLevel(req.body?.level);
    const roleId = normalizeSnowflake(req.body?.roleId, 'role ID');
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/level-rewards`, {
      method: 'POST',
      timeoutMs: 6500,
      body: JSON.stringify({ level, roleId }),
    });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not save level reward.');
  }
});

router.delete('/dashboard/servers/:guildId/level-rewards/:level', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const level = normalizeLevel(req.params.level);
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/level-rewards/${encodeURIComponent(level)}`, {
      method: 'DELETE',
      timeoutMs: 6500,
    });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not remove level reward.');
  }
});

router.get('/dashboard/servers/:guildId/moderation', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    return res.json(await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/moderation`, { timeoutMs: 6500 }));
  } catch (err) {
    return apiError(res, err, 'Could not load moderation settings.');
  }
});

router.put('/dashboard/servers/:guildId/moderation', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const payload = normalizeModerationPayload(req.body || {});
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/moderation`, {
      method: 'PUT',
      timeoutMs: 6500,
      body: JSON.stringify(payload),
    });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not save moderation settings.');
  }
});

router.get('/dashboard/servers/:guildId/moderation-access', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/moderation-access`, { timeoutMs: 4500 });
    return res.json({ ...mergeDefaultAccessUsers(req, data), ok: data?.ok !== false, available: true, sourcePath: `/api/guilds/${req.guildId}/moderation-access` });
  } catch (err) {
    return res.json({
      ...mergeDefaultAccessUsers(req, { users: [] }),
      ok: true,
      available: false,
      fallback: true,
      retryable: true,
      errors: [err.message || 'Moderation access API unavailable.'],
      updatedAt: new Date().toISOString(),
    });
  }
});

router.post('/dashboard/servers/:guildId/moderation-access', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const userId = normalizeSnowflake(req.body?.userId, 'Discord user ID');
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/moderation-access`, {
      method: 'POST',
      timeoutMs: 6500,
      body: JSON.stringify({ userId, addedBy: req.sessionData?.user?.id || null }),
    });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not add moderation bypass user.');
  }
});

router.delete('/dashboard/servers/:guildId/moderation-access/:userId', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const userId = normalizeSnowflake(req.params.userId, 'Discord user ID');
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/moderation-access/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      timeoutMs: 6500,
    });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not remove moderation bypass user.');
  }
});

module.exports = { router };
