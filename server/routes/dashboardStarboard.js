const express = require('express');
const { requestBotApi, getBotApiDiagnostics } = require('../api/botApi');
const { requireAuth, requireServerAccess } = require('../middleware/access');

const router = express.Router();
function normalizeThreshold(value) {
  const threshold = Number(value ?? 3);
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 50) {
    const error = new Error('Starboard threshold must be a whole number between 1 and 50.');
    error.statusCode = 400;
    throw error;
  }
  return threshold;
}

function normalizeEmoji(value) {
  const emoji = String(value || '⭐').trim();
  if (!emoji || emoji.length > 64) {
    const error = new Error('Starboard emoji must be between 1 and 64 characters.');
    error.statusCode = 400;
    throw error;
  }
  return emoji;
}

function normalizeChannelId(value, enabled) {
  if (!enabled && (value === null || value === undefined || value === '')) return null;
  const channelId = String(value || '').trim();
  if (!/^\d{15,25}$/.test(channelId)) {
    const error = new Error('Choose a valid starboard channel.');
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

router.get('/dashboard/servers/:guildId/starboard', requireAuth, requireServerAccess, async (req, res) => {
  try {
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/starboard`, { timeoutMs: 6500 });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not load starboard settings.');
  }
});

router.put('/dashboard/servers/:guildId/starboard', requireAuth, requireServerAccess, async (req, res) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    const payload = {
      enabled,
      channelId: normalizeChannelId(req.body?.channelId, enabled),
      threshold: normalizeThreshold(req.body?.threshold),
      emoji: normalizeEmoji(req.body?.emoji),
    };

    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(req.guildId)}/starboard`, {
      method: 'PUT',
      timeoutMs: 6500,
      body: JSON.stringify(payload),
    });
    return res.json(data);
  } catch (err) {
    return apiError(res, err, 'Could not save starboard settings.');
  }
});

module.exports = { router };
