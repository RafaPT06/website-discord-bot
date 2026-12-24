const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const sessionApi = require('../server/authSession');
const { protectBrowserRequests, apiErrorHandler } = require('../server/middleware/requestProtection');
const { requestBotApi, requestBotApiBuffer, getBotApiDiagnostics } = require('../server/api/botApi');

process.env.SESSION_SECRET = 'fixture-secret';
process.env.NODE_ENV = 'production';
process.env.DISCORD_REDIRECT_URI = 'https://meowz.example/auth/discord/callback';
const cookies = [];
const cookieRes = { append(_name, value) { cookies.push(value); } };
const session = { user: { id: '123456789012345678', username: 'test' }, accessToken: 'secret-discord-token', expiresAt: Date.now() + 60000 };
const cookieReq = cookie => ({ method: 'GET', path: '/api/me', headers: { cookie } });
sessionApi.setSession(cookieRes, session);
const original = cookies.at(-1);
assert.match(original, /^meowz_session=v2\./);
assert.match(original, /HttpOnly; Path=\/; SameSite=Lax; Max-Age=60; Secure/);
assert(!original.includes(session.accessToken));
const wire = original.split(';')[0];
assert.equal(sessionApi.readSession(cookieReq(wire)).accessToken, session.accessToken);
sessionApi.setSession(cookieRes, session);
assert.notEqual(cookies.at(-1).split(';')[0], wire, 'Session encryption uses random nonces');
const parts = wire.split('.');
parts[3] = (parts[3][0] === 'A' ? 'B' : 'A') + parts[3].slice(1);
assert.equal(sessionApi.readSession(cookieReq(parts.join('.'))), null);
const sign = obj => {
  const data = Buffer.from(JSON.stringify(obj)).toString('base64url');
  return data + '.' + crypto.createHmac('sha256', process.env.SESSION_SECRET).update(data).digest('base64url');
};
const exp = Date.now() + 30000;
const legacy = 'meowz_session=' + sign({ ...session, exp });
assert.equal(sessionApi.readSession(cookieReq(legacy)).exp, exp);
sessionApi.upgradeLegacySession(cookieReq(legacy), cookieRes, () => {});
assert.match(cookies.at(-1), /^meowz_session=v2\./);
assert.equal(sessionApi.readSession(cookieReq(cookies.at(-1).split(';')[0])).exp, exp);
assert.equal(sessionApi.readSession(cookieReq('meowz_session=' + sign({ ...session, exp: Date.now() - 10 }))), null);
assert.equal(sessionApi.readSession(cookieReq('meowz_session=' + sign({ ...session, exp, expiresAt: Date.now() - 10 }))), null);
sessionApi.setOAuthState(cookieRes, 'state-fixture');
const state = cookies.at(-1).split(';')[0];
assert.equal(sessionApi.readOAuthState(cookieReq(state)).state, 'state-fixture');
assert.equal(sessionApi.readSession(cookieReq(state.replace('meowz_oauth_state', 'meowz_session'))), null);
assert.equal(sessionApi.readOAuthState(cookieReq(legacy.replace('meowz_session', 'meowz_oauth_state'))), null);

function protect(headers, pathname = '/api/dashboard/settings', method = 'POST') {
  const req = { path: pathname, method, get: name => ({ host: 'meowz.example', ...headers })[name] };
  const res = { code: 200, headers: {}, set(key, val) { this.headers[key] = val; }, status(code) { this.code = code; return this; }, json(value) { this.body = value; } };
  protectBrowserRequests(req, res, () => { res.allowed = true; });
  return res;
}
const cookie = 'meowz_session=test';
assert.equal(protect({ cookie, 'sec-fetch-site': 'same-origin' }).allowed, true);
assert.equal(protect({ cookie, origin: 'https://meowz.example' }).allowed, true);
assert.equal(protect({ cookie, referer: 'https://meowz.example/dashboard' }).allowed, true);
for (const headers of [{ cookie }, { cookie, origin: 'null' }, { cookie, origin: 'https://meowz.example.evil.test' }, { cookie, origin: 'http://meowz.example' }, { cookie, 'sec-fetch-site': 'same-site' }, { cookie, 'sec-fetch-site': 'cross-site' }, { cookie, origin: 'https://evil.example' }]) {
  const response = protect(headers, '/API/Dashboard/settings');
  assert.equal(response.code, 403);
  assert.equal(response.headers['Cache-Control'], 'no-store');
}
assert.equal(protect({ cookie, 'sec-fetch-site':'cross-site' }, '/AUTH/LOGOUT/', 'GET').code, 403);
assert.equal(protect({ cookie, 'sec-fetch-site':'none' }, '/auth/logout', 'GET').allowed, true);
assert.equal(protect({}, '/api/account-manager/report').allowed, true);
assert.equal(protect({}, '/api/dashboard/settings').allowed, true, 'Cookie-less callers still reach access middleware');
const errorRes = { status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
for (const [type, status] of [['entity.too.large',413],['entity.parse.failed',400],['unexpected',500]]) {
  apiErrorHandler({ type, message: 'secret text' }, { path: '/API/test' }, errorRes, () => assert.fail());
  assert.equal(errorRes.code, status);
  assert(!errorRes.data.error.includes('secret text'));
}

async function testApi() {
  const originalFetch = global.fetch;
  process.env.BOT_API_URL = 'https://bot.internal';
  process.env.BOT_API_TOKEN = 'fixture-bot-secret';
  try {
    global.fetch = async (url, opts) => {
      assert.equal(url, 'https://bot.internal/api/stats');
      assert.equal(opts.headers.get('authorization'), 'Bearer fixture-bot-secret');
      assert.equal(opts.redirect, 'error');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    assert.deepEqual(await requestBotApi('/api/stats', { headers: { Authorization: 'spoof' } }), { ok: true });
    const slowBody = async (_url, opts) => {
      const stalled = () => new Promise((_resolve, reject) => opts.signal.addEventListener('abort', () => reject(new Error('abort')), { once: true }));
      return { ok: true, status: 200, json: stalled, arrayBuffer: stalled, headers: new Headers() };
    };
    global.fetch = slowBody;
    for (const request of [requestBotApi, requestBotApiBuffer]) {
      await assert.rejects(request('/api/stats', { timeoutMs: 20 }), e => e.statusCode === 504);
    }
    global.fetch = async () => new Response('not json', { status: 200 });
    await assert.rejects(requestBotApi('/api/stats'), e => e.statusCode === 502);
    global.fetch = async () => { throw new Error('secret upstream network address'); };
    await assert.rejects(requestBotApi('/api/stats'), e => e.statusCode === 502 && !e.message.includes('secret'));
    global.fetch = async () => new Response(JSON.stringify({ error: 'secret internal details' }), { status: 500 });
    await assert.rejects(requestBotApi('/api/stats'), e => e.statusCode === 502 && !e.message.includes('secret'));
    global.fetch = async () => new Response(JSON.stringify({ error: 'Role changed. Refresh first.' }), { status: 409 });
    await assert.rejects(requestBotApi('/api/stats'), e => e.statusCode === 409 && e.message === 'Role changed. Refresh first.');
    global.fetch = async () => new Response('{}', { status: 401 });
    await assert.rejects(requestBotApi('/api/stats'), e => e.statusCode === 502);
    delete process.env.BOT_API_TOKEN;
    global.fetch = () => assert.fail('Missing token must fail before network');
    await assert.rejects(requestBotApi('/api/stats'), e => e.statusCode === 503);
    assert.deepEqual(getBotApiDiagnostics(), { service: 'bot' });
  } finally { global.fetch = originalFetch; }
}

async function testPreview() {
  let handler, scopeCalls = 0, lookupCalls = 0, renderCalls = 0, allow = false, rendered;
  const guildId = '123456789012345678';
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../server/routes/dashboardPreview.js'), 'utf8'), {
    module, Buffer,
    require(name) {
      if (name === 'express') return { Router: () => ({ post(_route, _auth, fn) { handler = fn; } }) };
      if (name === '../services/discordProfile') return { discordAvatarUrl: () => null };
      if (name === '../middleware/access') return {
        requirePreviewAccess() {},
        async requireDashboardPreviewServerAccess(req, res, next) {
          scopeCalls++;
          if (!allow) return res.status(403).json({ ok: false });
          req.guildId = req.params.guildId; next();
        }
      };
      if (name === '../api/botApi') return {
        async requestBotApi() { lookupCalls++; return { users: [{ id: 'wrong', displayName: 'Wrong user' }] }; },
        async requestBotApiBuffer(_path, opts) {
          renderCalls++; rendered = JSON.parse(opts.body);
          return { buffer: Buffer.from('image'), contentType: 'image/png' };
        }
      };
      assert.fail(name);
    }
  });
  const req = { params: { kind: 'welcome' }, get() {}, sessionData: session, body: { guildId, userId: 'other' } };
  const res = { status(code) { this.code = code; return this; }, json(data) { this.data = data; }, setHeader() {}, send() {} };
  await handler(req, res);
  assert.equal(res.code, 403);
  assert.equal(lookupCalls, 0);
  assert.equal(renderCalls, 0);
  allow = true;
  await handler(req, res);
  assert.equal(scopeCalls, 2);
  assert.equal(lookupCalls, 1);
  assert.equal(rendered.displayName, session.user.username);
  assert.equal(rendered.userId, session.user.id);
  assert.equal(rendered.guildId, guildId);
  await handler({ ...req, body: { ...req.body, demo: true, displayName: 'Demo member' } }, res);
  assert.equal(scopeCalls, 2);
  assert.equal(lookupCalls, 1);
  assert.equal(rendered.guildId, null);
  assert.equal(rendered.serverId, null);
  assert.equal(rendered.userId, null);
  assert.equal(rendered.displayName, 'Demo member');
}

(async () => {
  await testApi();
  await testPreview();
  console.log('Website request, session, preview and bot API security tests passed');
})().catch(err => { console.error(err); process.exitCode = 1; });
