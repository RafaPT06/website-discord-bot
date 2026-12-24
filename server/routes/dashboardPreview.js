const express = require('express');
const { discordAvatarUrl } = require('../services/discordProfile');
const { requestBotApi, requestBotApiBuffer } = require('../api/botApi');
const { requirePreviewAccess, requireDashboardPreviewServerAccess } = require('../middleware/access');

const router = express.Router();


function guildIdFromRequest(req, payload = {}) {
  const direct = String(payload.guildId || payload.serverId || '').trim();
  if (/^\d{15,25}$/.test(direct)) return direct;

  const referer = String(req.get('referer') || '');
  const match = referer.match(/\/(?:dashboard|demo)\/server\/(\d{15,25})(?:[/?#]|$)/i);
  return match?.[1] || null;
}



async function resolveDashboardMember(guildId, userId) {
  if (!guildId || !userId) return null;
  try {
    const data = await requestBotApi(`/api/guilds/${encodeURIComponent(guildId)}/users/search?q=${encodeURIComponent(userId)}&limit=1`, {
      timeoutMs: 4500,
    });
    const users = Array.isArray(data?.users) ? data.users : [];
    return users.find((user) => String(user.userId || user.id || '') === String(userId)) || null;
  } catch {
    return null;
  }
}

router.post('/api/dashboard/preview/:kind', requirePreviewAccess, async (req, res) => {
  try {
    const kind = String(req.params.kind || '').trim().toLowerCase();
    if (!['welcome', 'goodbye', 'level-up'].includes(kind)) {
      return res.status(400).json({ ok: false, error: 'Unsupported preview type.' });
    }

    const payload = req.body && typeof req.body === 'object' ? req.body : {};
    const demo = payload.demo === true;
    const sessionUser = demo ? null : req.sessionData?.user || null;
    const requestedGuild = demo ? null : guildIdFromRequest(req, payload);
    if (requestedGuild) {
      req.params.guildId = requestedGuild;
      let allowed = false;
      await requireDashboardPreviewServerAccess(req, res, () => { allowed = true; });
      if (!allowed) return;
    }
    const guildId = demo ? null : req.guildId || null;
    const member = await resolveDashboardMember(guildId, sessionUser?.id);

    const sessionName = sessionUser?.globalName || sessionUser?.global_name || sessionUser?.username || null;
    const resolvedName = member?.displayName || member?.globalName || member?.username || sessionName
      || payload.displayName || payload.userName || payload.username || 'Member';
    const resolvedAvatar = member?.avatarUrl || discordAvatarUrl(sessionUser, 256) || payload.avatarUrl || null;

    const result = await requestBotApiBuffer(`/api/previews/${encodeURIComponent(kind)}`, {
      method: 'POST',
      timeoutMs: 12_000,
      body: JSON.stringify({
        ...payload,
        guildId,
        serverId: guildId,
        userId: sessionUser?.id || null,
        userName: resolvedName,
        displayName: resolvedName,
        avatarUrl: resolvedAvatar,
      }),
    });

    res.setHeader('Content-Type', result.contentType.startsWith('image/') ? result.contentType : 'image/png');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.send(result.buffer);
  } catch (err) {
    return res.status(err.statusCode || 502).json({ ok: false, error: err.message || 'Could not generate preview.' });
  }
});

module.exports = { router };
