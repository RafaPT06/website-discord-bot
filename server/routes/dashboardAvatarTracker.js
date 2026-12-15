const express = require('express');
const { requestBotApi, getBotApiDiagnostics } = require('../api/botApi');
const { requireAuth, requireServerAccess } = require('../middleware/access');

const router = express.Router();
function apiError(res, err) {
  return res.status(err.statusCode || 502).json({ ok: false, error: err.message || 'Avatar tracker API unavailable.' });
}
router.get('/dashboard/servers/:guildId/avatar-trackers', requireAuth, requireServerAccess, async (req,res) => {
  try { return res.json(await requestBotApi('/api/guilds/' + encodeURIComponent(req.guildId) + '/avatar-trackers')); }
  catch (err) { return apiError(res,err); }
});
router.post('/dashboard/servers/:guildId/avatar-trackers', requireAuth, requireServerAccess, async (req,res) => {
  try {
    const user = String(req.body?.user || '').trim().slice(0,150);
    const channelId = String(req.body?.channelId || '').trim();
    if (!user || !/^\d{15,25}$/.test(channelId)) return res.status(400).json({ok:false,error:'Enter a Roblox user and select a channel.'});
    return res.json(await requestBotApi('/api/guilds/' + encodeURIComponent(req.guildId) + '/avatar-trackers',{method:'POST',body:JSON.stringify({user,channelId})}));
  } catch(err) { return apiError(res,err); }
});
router.patch('/dashboard/servers/:guildId/avatar-trackers/:userId', requireAuth, requireServerAccess, async (req,res) => {
  try {
    const channelId = String(req.body?.channelId || '').trim();
    if (!/^\d{15,25}$/.test(channelId)) return res.status(400).json({ok:false,error:'Select a valid channel.'});
    return res.json(await requestBotApi('/api/guilds/' + encodeURIComponent(req.guildId) + '/avatar-trackers/' + encodeURIComponent(req.params.userId),{method:'PATCH',body:JSON.stringify({channelId,enabled:req.body?.enabled===true})}));
  } catch(err) { return apiError(res,err); }
});
router.delete('/dashboard/servers/:guildId/avatar-trackers/:userId', requireAuth, requireServerAccess, async (req,res) => {
  try { return res.json(await requestBotApi('/api/guilds/' + encodeURIComponent(req.guildId) + '/avatar-trackers/' + encodeURIComponent(req.params.userId),{method:'DELETE'})); }
  catch(err) { return apiError(res,err); }
});
module.exports = { router };
