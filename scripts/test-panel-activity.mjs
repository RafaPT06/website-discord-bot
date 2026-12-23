import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { normalizePanelActivity, renderPanelActivityCard, renderPanelActivityResults, mountPanelActivity } from '../public/js/components/panelActivity.js';
import { getPanelActivity } from '../public/js/api.js';
import { demoServerById } from '../public/js/demoData.js';

const server = demoServerById('demo-souless');
globalThis.window = { location: { pathname: '/demo/server/demo-souless' } };
let fetches = 0;
globalThis.fetch = () => { fetches++; throw new Error('Demo must not contact live API'); };
const demo = await getPanelActivity(server.id);
assert.equal(fetches, 0);
const model = normalizePanelActivity(server, demo);
assert.equal(model.topCommands.length, 3);
assert.equal(model.slowCommands.length, 2);
assert.equal(model.recentErrors.length, 1);
assert.equal(model.events.length, 3);
assert.match(renderPanelActivityCard(server), /Demo data/);
assert.match(renderPanelActivityResults(model), /128 uses/);
assert.match(renderPanelActivityResults(model), /Max 520 ms/);
assert.match(renderPanelActivityResults(model), /Feed test sent/);
assert.throws(() => normalizePanelActivity(server, { ...demo, guildId: 'other' }));
assert.throws(() => normalizePanelActivity(server, { ...demo, demo: false }));
const partial = normalizePanelActivity(server, { ...demo, topCommands: null, events: [] });
assert.equal(partial.topCommands, null);
assert.deepEqual(partial.events, []);
assert.match(renderPanelActivityResults(partial), /Unavailable. Try refreshing./);
assert.match(renderPanelActivityResults(partial), /No panel events recorded yet/);
const filtered = normalizePanelActivity(server, { ...demo, topCommands: [{ command: '<img src=x>', uses: 1, failures: 0 }, { command: 'help', uses: 1, failures: 2 }],
  recentErrors: [{ command: 'help', createdAt: 'invalid' }], events: [{ kind: 'backup', createdAt: demo.checkedAt, message: 'SECRET' }, { kind: 'error', createdAt: demo.checkedAt, message: 'SECRET', actorId: 'PRIVATE' }],
  topUsers: [{ userId: 'PRIVATE', uses: 20 }] });
assert.deepEqual(filtered.topCommands, []);
assert.deepEqual(filtered.recentErrors, []);
assert.equal(filtered.events.length, 1);
assert.doesNotMatch(renderPanelActivityResults(filtered), /SECRET|PRIVATE|<img|backup/);

function fakeCard() {
  let click;
  const button = { addEventListener(event, fn) { assert.equal(event, 'click'); click = fn; } };
  const summary = {}, results = { setAttribute(key, value) { this[key] = value; } };
  const root = { dataset: {}, isConnected: true, querySelector(selector) {
    return { '[data-load-panel-activity]': button, '[data-activity-summary]': summary, '[data-activity-results]': results }[selector];
  } };
  return { root, button, summary, results, click: () => click() };
}
let release, calls = 0;
let card = fakeCard();
mountPanelActivity(card.root, server, guildId => {
  assert.equal(guildId, server.id);
  calls++;
  return new Promise(resolve => { release = resolve; });
});
const pending = card.click();
await card.click();
assert.equal(calls, 1);
assert.equal(card.results['aria-busy'], 'true');
release(demo);
await pending;
assert.equal(card.button.disabled, false);
assert.equal(card.results['aria-busy'], 'false');
assert.match(card.summary.textContent, /Demo results/);
assert.match(card.results.innerHTML, /Most used commands/);
const refresh = card.click();
assert.equal(card.results.innerHTML, '');
release({ ...demo, guildId: 'other' });
await refresh;
assert.equal(card.results.innerHTML, '');
assert.match(card.summary.textContent, /unavailable/);
assert.equal(card.button.disabled, false);
const detached = card.click();
card.root.isConnected = false;
release(demo);
await detached;
assert.equal(card.results.innerHTML, '');

// Exercise the actual website proxy, verify it is registered behind both
// existing access middleware functions, and exclude owner-only fields.
const guildId = '123456789012345678';
let route, requestPath, upstream;
const requireAuth = () => {}, requireDashboardServerAccess = () => {};
const router = new Proxy({}, { get: (_target, method) => (path, ...handlers) => {
  if (path === '/dashboard/servers/:guildId/panel-activity') {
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
const date = new Date().toISOString();
upstream = {
  ok: true, guildId, checkedAt: date,
  topCommands: [{ command: 'help', uses: 4, failures: 1, userId: 'PRIVATE' }, { command: '<script>', uses: 2, failures: 0 }, { command: 'cat', uses: 2, failures: 3 }],
  slowCommands: [{ command: 'cat', avgMs: 42, maxMs: 50, samples: 3 }, { command: 'help', avgMs: 99, maxMs: 50, samples: 2 }],
  recentErrors: [{ command: 'help', createdAt: date, error: 'SECRET' }, { command: 'cat', createdAt: 'invalid' }],
  events: [{ kind: 'feed_test', createdAt: date, message: 'SECRET', actorId: 'PRIVATE' }, { kind: 'backup', createdAt: date }, { kind: 'deploy_channel_changed', createdAt: date, actorId: 'PRIVATE' }],
  topUsers: [{ userId: 'PRIVATE', uses: 20 }],
};
await route({ guildId }, res);
assert.equal(requestPath, '/api/guilds/' + guildId + '/panel-activity');
assert.equal(cache, 'no-store');
assert.equal(status, 200);
assert.deepEqual(body.topCommands, [{ command: 'help', uses: 4, failures: 1 }]);
assert.deepEqual(body.slowCommands, [{ command: 'cat', avgMs: 42, maxMs: 50, samples: 3 }]);
assert.deepEqual(body.recentErrors, [{ command: 'help', createdAt: date }]);
assert.deepEqual(body.events, [{ kind: 'feed_test', createdAt: date }, { kind: 'deploy_channel_changed', createdAt: date }]);
assert.doesNotMatch(JSON.stringify(body), /PRIVATE|SECRET|backup|topUsers/);
upstream = { ...upstream, topCommands: null, events: [] };
await route({ guildId }, res);
assert.equal(body.topCommands, null);
assert.deepEqual(body.events, []);
upstream = { ...upstream, guildId: 'other' };
await route({ guildId }, res);
assert.equal(status, 503);
assert.equal(body.ok, false);
console.log('Website panel activity privacy and regression tests passed');
