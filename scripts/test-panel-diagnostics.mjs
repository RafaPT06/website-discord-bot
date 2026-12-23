import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { normalizePanelDiagnostics, renderPanelDiagnosticsCard, renderPanelDiagnosticsResults, mountPanelDiagnostics } from '../public/js/components/panelDiagnostics.js';
import { getPanelDiagnostics } from '../public/js/api.js';
import { demoServerById } from '../public/js/demoData.js';

const server = demoServerById('demo-souless');
globalThis.window = { location: { pathname: '/demo/server/demo-souless' } };
let fetches = 0;
globalThis.fetch = () => { fetches++; throw new Error('Demo must not contact live API'); };
const demo = await getPanelDiagnostics(server.id);
assert.equal(fetches, 0);
const model = normalizePanelDiagnostics(server, demo);
assert.equal(model.permissions.length, 5);
assert.equal(model.permissions.find(row => row.key === 'ManageChannels').status, 'review');
assert.equal(model.destinations.find(row => row.key === 'roblox').status, 'not_configured');
assert.match(model.destinations.find(row => row.key === 'feed').detail, /#general · Level 2/);
assert.match(renderPanelDiagnosticsCard(server), /Demo data/);
assert.match(renderPanelDiagnosticsResults(model), /Commands loaded: 84/);
assert.doesNotMatch(renderPanelDiagnosticsResults(model), /backup|simulation|environment/i);
assert.throws(() => normalizePanelDiagnostics(server, { ...demo, guildId: 'other' }));
assert.throws(() => normalizePanelDiagnostics(server, { ...demo, demo: false }));
const partial = normalizePanelDiagnostics(server, { ...demo, permissions: [], destinations: [], commandCount: undefined });
assert.ok([...partial.permissions, ...partial.destinations].every(row => row.status === 'unavailable'));
assert.equal(partial.commandCount, null);
const escaped = normalizePanelDiagnostics({ ...server, channels: [{ id: 'demo-ch-logs', name: '<img src=x>' }] }, demo);
assert.doesNotMatch(renderPanelDiagnosticsResults(escaped), /<img/);

function fakeCard() {
  let click;
  const button = { addEventListener(event, fn) { assert.equal(event, 'click'); click = fn; } };
  const summary = {}, results = { setAttribute(key, value) { this[key] = value; } };
  const root = { dataset: {}, isConnected: true, querySelector(selector) {
    return { '[data-run-panel-diagnostics]': button, '[data-panel-summary]': summary, '[data-panel-results]': results }[selector];
  } };
  return { root, button, summary, results, click: () => click() };
}
let release, calls = 0;
let card = fakeCard();
mountPanelDiagnostics(card.root, server, () => { calls++; return new Promise(resolve => { release = resolve; }); });
const pending = card.click();
await card.click();
assert.equal(calls, 1);
assert.equal(card.results['aria-busy'], 'true');
release(demo);
await pending;
assert.equal(card.button.disabled, false);
assert.equal(card.results['aria-busy'], 'false');
assert.match(card.summary.textContent, /Demo results/);
assert.match(card.results.innerHTML, /Saved system destinations/);
card = fakeCard();
mountPanelDiagnostics(card.root, server, async () => ({ ...demo, guildId: 'other' }));
await card.click();
assert.equal(card.results.innerHTML, '');
assert.match(card.summary.textContent, /unavailable/);
assert.equal(card.button.disabled, false);

// Exercise the actual website proxy, verify it is registered behind both
// existing access middleware functions, and exclude owner-only fields.
const guildId = '123456789012345678';
let route, requestPath, upstream;
const requireAuth = () => {}, requireDashboardServerAccess = () => {};
const router = new Proxy({}, { get: (_target, method) => (path, ...handlers) => {
  if (path === '/dashboard/servers/:guildId/panel-diagnostics') {
    assert.equal(method, 'get');
    assert.equal(handlers[0], requireAuth);
    assert.equal(handlers[1], requireDashboardServerAccess);
    route = handlers[2];
  }
} });
const mod = { exports: {} };
vm.runInNewContext(readFileSync(new URL('../server/routes/dashboardReliability.js', import.meta.url), 'utf8'), {
  module: mod,
  require(name) {
    if (name === 'express') return { Router: () => router };
    if (name === '../middleware/access') return { requireAuth, requireDashboardServerAccess };
    if (name === '../api/botApi') return { requestBotApi: async path => { requestPath = path; return upstream; } };
    if (name === '../services/discordProfile') return {};
    throw new Error('Unexpected dependency ' + name);
  },
});
assert.equal(typeof route, 'function');
let status = 200, body, cache;
const res = { set(key, value) { if (key === 'Cache-Control') cache = value; }, status(code) { status = code; return this; }, json(value) { body = JSON.parse(JSON.stringify(value)); } };
upstream = {
  ok: true, guildId, commandCount: 90, backupTarget: 'private', runtime: 'private',
  permissions: [{ key: 'ViewChannel', granted: true }, { key: 'secret', granted: true }],
  destinations: [
    { key: 'feed', state: 'enabled', channelId: '222222222222222222', level: 2, extra: 'private' },
    { key: 'backups', state: 'enabled', channelId: '111111111111111111' },
  ],
};
await route({ guildId }, res);
assert.equal(requestPath, '/api/guilds/' + guildId + '/panel-diagnostics');
assert.equal(cache, 'no-store');
assert.equal(status, 200);
assert.deepEqual(body.destinations, [{ key: 'feed', state: 'enabled', channelId: '222222222222222222', level: 2 }]);
assert.deepEqual(body.permissions, [{ key: 'ViewChannel', granted: true }]);
assert.doesNotMatch(JSON.stringify(body), /private|backup|secret|runtime/i);
upstream = { ...upstream, guildId: 'other' };
await route({ guildId }, res);
assert.equal(status, 503);
assert.equal(body.ok, false);
console.log('Website panel diagnostics regression tests passed');
