const express = require('express');
const { requestBotApi, getBotApiDiagnostics } = require('../api/botApi');
const { requireAuth, requireBotOwner, requireServerAccess } = require('../middleware/access');

const router = express.Router();
function normalizeChannelId(value, enabled) {
  if (!enabled && (value === null || value === undefined || value === '')) return null;
  const channelId = String(value || '').trim();
  if (!/^\d{15,25}$/.test(channelId)) {
    const error = new Error('Choose a valid backup channel.');
    error.statusCode = 400;
    throw error;
  }
  return channelId;
}

function apiError(res, err, fallback) {
  return res.status(err.statusCode || 502).json({
    ok: false,
    error: err.message || fallback,
    diagnostics: getBotApiDiagnostics(),
  });
}

router.get('/dashboard/servers/:guildId/backups', requireAuth, requireBotOwner, requireServerAccess, async (req, res) => {
  try {
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/backups`, { timeoutMs: 6500 });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not load backup settings.');
  }
});

router.put('/dashboard/servers/:guildId/backups', requireAuth, requireBotOwner, requireServerAccess, async (req, res) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    const payload = {
      enabled,
      channelId: normalizeChannelId(req.body?.channelId, enabled),
    };

    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/backups`, {
      method: 'PUT',
      timeoutMs: 6500,
      body: JSON.stringify(payload),
    });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not save backup settings.');
  }
});

router.post('/dashboard/servers/:guildId/backups/run', requireAuth, requireBotOwner, requireServerAccess, async (req, res) => {
  try {
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/backups/run`, {
      method: 'POST',
      timeoutMs: 30_000,
      body: JSON.stringify({}),
    });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not run backup.');
  }
});

module.exports = { router };
