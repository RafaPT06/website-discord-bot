const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sessionApi = require('../server/authSession');
const previousSecret = process.env.SESSION_SECRET;
process.env.SESSION_SECRET = 'test-secret-not-for-production';
let cookie;
sessionApi.setSession({ append(name, value) { cookie = value.split(';')[0]; } }, { user: { id: 'manager' }, accessToken: 'token' });
assert.equal(sessionApi.readSession({ headers: { cookie: 'bad=%ZZ; ' + cookie } }).user.id, 'manager');
assert.equal(sessionApi.readSession({ headers: { cookie: cookie + '.extra' } }), null);
delete process.env.SESSION_SECRET;
assert.equal(sessionApi.readSession({ headers: { cookie } }), null);
if (previousSecret === undefined) delete process.env.SESSION_SECRET;
else process.env.SESSION_SECRET = previousSecret;

const guildId = '123456789012345678';
let session, guilds = [], installed = [guildId], userCalls = 0, botCalls = 0, guildError;
const permissionLookups = [];
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../server/middleware/access.js'), 'utf8'), {
  module: mod, process: { env: { OWNER_ID: 'owner' } },
  require(name) {
    if (name === '../authSession') return { readSession: () => session };
    if (name === '../api/botApi') return { requestBotApi: async () => { botCalls++; return { guilds: installed.map(id => ({ id })) }; } };
    if (name === '../services/discordGuilds') return { getUserGuilds: async (_session, options) => { userCalls++; permissionLookups.push(options?.fresh); if (guildError) throw guildError; return guilds; } };
    throw new Error('Unexpected dependency: ' + name);
  },
});
const access = mod.exports;
function invoke(fn, req = {}) {
  const result = { status: 200, next: false };
  const res = { status(code) { result.status = code; return this; }, json(body) { result.body = body; } };
  return Promise.resolve(fn(req, res, () => { result.next = true; })).then(() => result);
}
(async () => {
  assert.equal((await invoke(access.requireAuth)).status, 401);
  assert.equal((await invoke(access.requirePreviewAccess, { body: { demo: true } })).next, true);
  assert.equal((await invoke(access.requirePreviewAccess, { body: { demo: 'true' } })).status, 401);
  session = { user: { id: 'manager' }, accessToken: 'token' };
  const req = { params: { guildId }, method: 'GET' };
  assert.equal((await invoke(access.requireAuth, req)).next, true);
  assert.equal(req.sessionData, session);
  assert.equal((await invoke(access.requireServerAccess, { params: { guildId } })).status, 401);
  assert.equal((await invoke(access.requireServerAccess, { ...req, params: { guildId: 'invalid' } })).status, 400);
  assert.equal((await invoke(access.requireServerAccess, req)).status, 403);
  guilds = [{ id: guildId, permissions: '32' }];
  assert.equal((await invoke(access.requireServerAccess, req)).next, true);
  assert.equal(req.guildId, guildId);
  guilds = [{ id: guildId, permissions: '8' }];
  assert.equal((await invoke(access.requireDashboardServerAccess, req)).next, true);
  assert.equal((await invoke(access.requireDashboardServerAccess, req)).next, true);
  assert.equal(botCalls, 1);
  assert.equal((await invoke(access.requireDashboardServerAccess, { ...req, params: { guildId: '987654321098765432' } })).status, 404);
  assert.equal((await invoke(access.requireServerAccess, { ...req, sessionData: { user: { id: 'manager' } } })).status, 401);
  const calls = userCalls;
  assert.equal((await invoke(access.requireServerAccess, { ...req, sessionData: { user: { id: 'owner' } } })).next, true);
  assert.equal(userCalls, calls);
  guilds = [{ id: guildId, permissions: '32' }];
  for (const middleware of [access.requireServerAccess, access.requireDashboardServerAccess, access.requireGuildManager]) {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      assert.equal((await invoke(middleware, { ...req, method })).next, true);
      assert.equal(permissionLookups.at(-1), false, method + ' should use read cache');
    }
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal((await invoke(middleware, { ...req, method })).next, true);
      assert.equal(permissionLookups.at(-1), true, method + ' must check current permissions');
    }
    guilds = [{ id: guildId, permissions: '0' }];
    assert.equal((await invoke(middleware, { ...req, method: 'PUT' })).status, 403);
    guilds = [{ id: guildId, permissions: '32' }];
    guildError = Object.assign(new Error('Permission lookup unavailable'), { statusCode: 429 });
    const blocked = await invoke(middleware, { ...req, method: 'DELETE' });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.next, false);
    guildError = null;
  }
  assert.equal((await invoke(access.requireDashboardPreviewServerAccess, { ...req, method: 'POST' })).next, true);
  assert.equal(permissionLookups.at(-1), false, 'read-only preview should use read cache');
  const ownerLookups = userCalls;
  assert.equal((await invoke(access.requireDashboardServerAccess, { ...req, method: 'PUT', sessionData: { user: { id: 'owner' } } })).next, true);
  assert.equal(userCalls, ownerLookups, 'bot owner retains the configured owner exception');

  // Welcome, logs and other endpoints in the older public API router use
  // separate server-list authorization. Assert that they also request fresh
  // permissions for writes (old cached permission alone cannot authorize).
  const routes = new Map(), legacyLookups = [];
  const router = Object.fromEntries(['get', 'post', 'put', 'patch', 'delete'].map(method =>
    [method, (route, ...handlers) => routes.set(method.toUpperCase() + ' ' + route, handlers)]));
  const legacyModule = { exports: {} };
  let forceError = false, channelLookupFails = false;
  const validSnapshot = { ViewChannel: true, SendMessages: true, EmbedLinks: false, AttachFiles: true };
  const botChannels = [
    { id: 'a', name: 'allowed', type: 0, botPermissions: { ...validSnapshot, extra: 'private' } },
    { id: 'b', name: 'incomplete', type: 0, botPermissions: { ViewChannel: true } },
    { id: 'c', name: 'legacy', type: 0 },
  ];
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../server/routes/publicApi.js'), 'utf8'), {
    module: legacyModule, process: { env: { DISCORD_BOT_TOKEN: 'fixture-only' } },
    AbortController, setTimeout, clearTimeout,
    fetch: async () => ({ ok: true, json: async () => [{ id: 'fallback', name: 'fallback', type: 0, botPermissions: validSnapshot }] }),
    require(name) {
      if (name === 'express') return { Router: () => router };
      if (name === '../authSession') return { readSession: () => session };
      if (name === '../services/discordProfile') return {};
      if (name === '../middleware/access') return access;
      if (name === '../api/botApi') return { requestBotApi: async path => {
        if (path.endsWith('/channels')) {
          if (channelLookupFails) throw new Error('Bot API unavailable');
          return { channels: botChannels };
        }
        return { guilds: [{ id: guildId, name: 'Test' }] };
      } };
      if (name === '../services/discordGuilds') return {
        async getUserGuilds(_session, { fresh }) {
          legacyLookups.push(fresh);
          if (forceError && fresh) throw Object.assign(new Error('Permission lookup unavailable'), { statusCode: 503 });
          return [{ id: guildId, name: 'Test', permissions: fresh ? '0' : '32' }];
        }
      };
      throw new Error('Unexpected public API dependency: ' + name);
    },
  });
  const welcomeRoute = '/dashboard/servers/:guildId/welcome';
  assert.equal((await invoke(routes.get('GET ' + welcomeRoute)[1], req)).next, true);
  assert.equal(legacyLookups.at(-1), false);
  for (const route of [
    'PUT ' + welcomeRoute,
    'PUT /dashboard/servers/:guildId/logs',
    'POST /dashboard/servers/:guildId/simulations/:event',
    'POST /dashboard/servers/:guildId/image-access',
    'DELETE /dashboard/servers/:guildId/image-access/:userId',
  ]) {
    const method = route.split(' ')[0];
    const blocked = await invoke(routes.get(route)[1], { ...req, method });
    assert.equal(blocked.status, 403, route);
    assert.equal(blocked.next, false);
    assert.equal(legacyLookups.at(-1), true);
  }
  forceError = true;
  assert.equal((await invoke(routes.get('PUT ' + welcomeRoute)[1], { ...req, method: 'PUT' })).status, 503);
  assert.equal((await invoke(routes.get('PUT ' + welcomeRoute)[1], { ...req, method: 'PUT', sessionData: { user: { id: 'owner' }, accessToken: 'token' } })).next, true);
  assert.equal(legacyLookups.at(-1), false);

  const channelRoute = routes.get('GET /dashboard/servers/:guildId/channels');
  const botResult = await invoke(channelRoute.at(-1), req);
  assert.equal(botResult.status, 200);
  assert.equal(botResult.body.source, 'bot-api');
  assert.deepEqual(JSON.parse(JSON.stringify(botResult.body.channels.map(channel => channel.botPermissions))), [validSnapshot, null, null]);
  channelLookupFails = true;
  const fallbackResult = await invoke(channelRoute.at(-1), req);
  assert.equal(fallbackResult.status, 200);
  assert.equal(fallbackResult.body.source, 'discord-api');
  assert.equal(fallbackResult.body.channels[0].botPermissions, null, 'raw Discord fallback cannot manufacture a bot permission snapshot');

  assert.equal(access.hasManageGuild('invalid'), false);
  assert.equal(access.hasManageGuild('0'), false);
  console.log('Website access-control regression tests passed');
})().catch(err => { console.error(err); process.exitCode = 1; });
