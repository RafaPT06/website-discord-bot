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
let session, guilds = [], installed = [guildId], userCalls = 0, botCalls = 0;
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../server/middleware/access.js'), 'utf8'), {
  module: mod, process: { env: { OWNER_ID: 'owner' } },
  require(name) {
    if (name === '../authSession') return { readSession: () => session };
    if (name === '../api/botApi') return { requestBotApi: async () => { botCalls++; return { guilds: installed.map(id => ({ id })) }; } };
    if (name === '../services/discordGuilds') return { getUserGuilds: async () => { userCalls++; return guilds; } };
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
  assert.equal((await invoke(access.requireBotOwner)).status, 401);
  assert.equal((await invoke(access.requireBotOwner, { sessionData: { user: { id: 'manager' } } })).status, 403);
  assert.equal((await invoke(access.requireBotOwner, { sessionData: { user: { id: 'owner' } } })).next, true);
  assert.equal((await invoke(access.requirePreviewAccess, { body: { demo: true } })).next, true);
  assert.equal((await invoke(access.requirePreviewAccess, { body: { demo: 'true' } })).status, 401);
  session = { user: { id: 'manager' }, accessToken: 'token' };
  const req = { params: { guildId } };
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
  assert.equal(access.hasManageGuild('invalid'), false);
  assert.equal(access.hasManageGuild('0'), false);
  // Every full-backup endpoint must enforce the strict owner guard before proxying.
  const routes = [];
  const backupModule = { exports: {} };
  const router = Object.fromEntries(['get', 'put', 'post'].map(method => [method, (url, ...handlers) => routes.push({ method, url, handlers })]));
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../server/routes/dashboardBackups.js'), 'utf8'), {
    module: backupModule,
    require(name) {
      if (name === 'express') return { Router: () => router };
      if (name === '../api/botApi') return { requestBotApi: async () => { throw new Error('Unexpected bot API call'); }, getBotApiDiagnostics: () => ({}) };
      if (name === '../middleware/access') return access;
      throw new Error('Unexpected dependency: ' + name);
    },
  });
  assert.equal(routes.length, 3);
  for (const route of routes) {
    assert.equal(route.handlers[0], access.requireAuth);
    assert.equal(route.handlers[1], access.requireBotOwner);
    assert.equal(route.handlers[2], access.requireServerAccess);
  }
  console.log('Website access-control regression tests passed');
})().catch(err => { console.error(err); process.exitCode = 1; });
