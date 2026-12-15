const express = require('express');
const { requestBotApi, getBotApiDiagnostics } = require('../api/botApi');
const { requireAuth, requireDashboardServerAccess } = require('../middleware/access');

const router = express.Router();
function normalizeRoleName(value) {
  const name = String(value || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!name || name.length > 100) {
    const error = new Error('Role name must be between 1 and 100 characters.');
    error.statusCode = 400;
    throw error;
  }
  if (name.toLowerCase() === '@everyone') {
    const error = new Error('The @everyone role cannot be created, replaced or deleted.');
    error.statusCode = 400;
    throw error;
  }
  return name;
}

function normalizeRoleId(value) {
  const roleId = String(value || '').trim();
  if (!/^\d{15,25}$/.test(roleId)) {
    const error = new Error('Invalid Discord role ID.');
    error.statusCode = 400;
    throw error;
  }
  return roleId;
}

async function listDashboardRoles(guildId) {
  try {
    return await requestBotApi(`/api/guilds/${encodeURIComponent(guildId)}/dashboard-roles`, {
      timeoutMs: 7500,
    });
  } catch (err) {
    const status = Number(err.statusCode || 0);
    if ([404, 405, 501].includes(status)) {
      const deploymentError = new Error('The deployed Meowz bot service is outdated and cannot filter dashboard-created roles yet. Redeploy the bot service from the latest main branch, then try again.');
      deploymentError.statusCode = 503;
      throw deploymentError;
    }
    throw err;
  }
}

async function createDashboardRole(guildId, name, createdBy) {
  try {
    return await requestBotApi(`/api/guilds/${encodeURIComponent(guildId)}/roles`, {
      method: 'POST',
      timeoutMs: 7000,
      body: JSON.stringify({ name, createdBy }),
    });
  } catch (err) {
    const status = Number(err.statusCode || 0);
    if ([404, 405, 501].includes(status)) {
      const deploymentError = new Error('The deployed Meowz bot service is outdated and does not support role creation yet. Redeploy the bot service from the latest main branch, then try again.');
      deploymentError.statusCode = 503;
      throw deploymentError;
    }
    throw err;
  }
}

async function deleteDashboardRole(guildId, roleId, expectedName, deletedBy) {
  try {
    return await requestBotApi(`/api/guilds/${encodeURIComponent(guildId)}/roles/${encodeURIComponent(roleId)}`, {
      method: 'DELETE',
      timeoutMs: 9000,
      body: JSON.stringify({ expectedName, deletedBy }),
    });
  } catch (err) {
    const status = Number(err.statusCode || 0);
    if ([404, 405, 501].includes(status)) {
      const deploymentError = new Error('The deployed Meowz bot service is outdated and does not support role deletion yet. Redeploy the bot service from the latest main branch, then try again.');
      deploymentError.statusCode = 503;
      throw deploymentError;
    }
    throw err;
  }
}

router.get('/dashboard/servers/:guildId/roles', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const data = await listDashboardRoles(req.guildId);
    const roles = (Array.isArray(data?.roles) ? data.roles : [])
      .filter((role) => role?.createdByMeowz === true && role?.editable !== false);
    return res.json({
      ...data,
      ok: true,
      roles,
      total: roles.length,
      filtered: 'meowz-created',
    });
  } catch (err) {
    return res.status(err.statusCode || 502).json({
      ok: false,
      roles: [],
      error: err.message || 'Could not load Meowz-created roles.',
      diagnostics: getBotApiDiagnostics(),
    });
  }
});

router.post('/dashboard/servers/:guildId/roles', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const name = normalizeRoleName(req.body?.name);
    const data = await createDashboardRole(req.guildId, name, req.sessionData?.user?.id || null);
    return res.status(data?.created ? 201 : 200).json(data);
  } catch (err) {
    return res.status(err.statusCode || 502).json({
      ok: false,
      error: err.message || 'Could not create the Discord role.',
      diagnostics: getBotApiDiagnostics(),
    });
  }
});

router.delete('/dashboard/servers/:guildId/roles/:roleId', requireAuth, requireDashboardServerAccess, async (req, res) => {
  try {
    const roleId = normalizeRoleId(req.params.roleId);
    const expectedName = normalizeRoleName(req.body?.expectedName);
    const data = await deleteDashboardRole(req.guildId, roleId, expectedName, req.sessionData?.user?.id || null);
    return res.json(data);
  } catch (err) {
    return res.status(err.statusCode || 502).json({
      ok: false,
      error: err.message || 'Could not delete the Discord role.',
      diagnostics: getBotApiDiagnostics(),
    });
  }
});

module.exports = { router };
