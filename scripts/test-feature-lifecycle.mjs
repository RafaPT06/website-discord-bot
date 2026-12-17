import assert from 'node:assert/strict';
import { createFeatureRenderController } from '../public/js/components/featureLifecycle.js';

const makeHost = () => ({ status: '', data: null });
let target = null;
const requests = [];
const errors = [];
const controller = createFeatureRenderController({
  getTarget: () => target,
  load(guildId) {
    return new Promise((resolve, reject) => requests.push({ guildId, resolve, reject }));
  },
  isRendered: ({ host }) => host.status === 'ready',
  isError: ({ host }) => host.status === 'error',
  renderLoading: ({ host }) => { host.status = 'loading'; },
  renderPage: ({ host }, data) => { host.status = 'ready'; host.data = data; },
  renderError: ({ host }, error) => { host.status = 'error'; errors.push(error.message); },
});
const tick = () => Promise.resolve();

// Repeated observer passes must share the same request.
const hostA = makeHost();
target = { guildId: 'A', host: hostA };
const first = controller.sync();
assert.equal(controller.sync(), first);
await tick();
assert.deepEqual(requests.map(r => r.guildId), ['A']);

// A new server need not wait for the old server's request.
const hostB = makeHost();
target = { guildId: 'B', host: hostB };
const second = controller.sync();
await tick();
assert.deepEqual(requests.map(r => r.guildId), ['A', 'B']);
requests[1].resolve('B settings');
await second;
requests[0].resolve('stale A settings');
await first;
assert.equal(hostB.data, 'B settings');
assert.notEqual(hostA.status, 'ready');
assert.equal(controller.sync(), undefined);

// A replaced shell for the same guild reuses the pending fetch but renders
// only into the replacement host.
target = null;
controller.sync();
target = { guildId: 'A', host: hostA };
const oldShell = controller.sync();
await tick();
const replacement = makeHost();
target = { guildId: 'A', host: replacement };
const newShell = controller.sync();
assert.notEqual(oldShell, newShell);
await tick();
assert.equal(requests.length, 3);
requests[2].resolve('replacement settings');
await Promise.all([oldShell, newShell]);
assert.equal(replacement.data, 'replacement settings');
assert.notEqual(hostA.status, 'ready');

// Failed loads remain blocked through observer passes and core shell updates.
replacement.status = 'core loading';
const failed = controller.sync();
await tick();
requests[3].reject(new Error('Temporary outage'));
await failed;
assert.equal(replacement.status, 'error');
controller.sync();
assert.deepEqual(errors, ['Temporary outage']);
replacement.status = 'core loading';
controller.sync();
assert.equal(replacement.status, 'error');
assert.equal(requests.length, 4);
const retry = controller.sync({ retry: true });
await tick();
assert.equal(requests.length, 5);
requests[4].resolve('recovered');
await retry;
assert.equal(replacement.data, 'recovered');

// Cached refresh after a save/discard is synchronous and invalidates an
// outstanding render. It must not refresh an unrelated server.
replacement.status = 'core loading';
const pending = controller.sync();
await tick();
assert.equal(controller.refresh('B', 'wrong server'), false);
assert.equal(controller.refresh('A', 'saved draft'), true);
assert.equal(replacement.data, 'saved draft');
requests[5].resolve('outdated result');
await pending;
assert.equal(replacement.data, 'saved draft');

// Leaving the feature before a rejected request resolves must not surface an
// error on another tab, and returning afterward must allow a new request.
replacement.status = 'core loading';
const leaving = controller.sync();
await tick();
target = null;
controller.sync();
requests[6].reject(new Error('Late failure'));
await leaving;
assert.deepEqual(errors, ['Temporary outage', 'Temporary outage']);
target = { guildId: 'A', host: replacement };
const returning = controller.sync();
await tick();
requests[7].resolve('returned');
await returning;
assert.equal(replacement.data, 'returned');
// Cache-enabled features retain data across navigation. Reloading a guild
// invalidates its old promise as well as its cached value, including when a
// mutation finishes while a different guild is on screen.
const cachedRequests = [];
const cached = createFeatureRenderController({
  getTarget: () => target,
  cacheData: true,
  load(guildId) {
    return new Promise(resolve => cachedRequests.push({ guildId, resolve }));
  },
  isRendered: ({ host }) => host.status === 'ready',
  isError: ({ host }) => host.status === 'error',
  renderLoading: ({ host }) => { host.status = 'loading'; },
  renderPage: ({ host }, data) => { host.status = 'ready'; host.data = data; },
  renderError: ({ host }) => { host.status = 'error'; },
});
const firstHost = makeHost();
target = { guildId: 'A', host: firstHost };
const initial = cached.sync();
await tick();
const reloaded = cached.reload('A');
await tick();
assert.deepEqual(cachedRequests.map(r => r.guildId), ['A', 'A']);
cachedRequests[1].resolve('new A');
await reloaded;
cachedRequests[0].resolve('old A');
await initial;
assert.equal(firstHost.data, 'new A');
target = null;
cached.sync();
const secondHost = makeHost();
target = { guildId: 'A', host: secondHost };
await cached.sync();
assert.equal(secondHost.data, 'new A');
assert.equal(cachedRequests.length, 2);

const otherHost = makeHost();
target = { guildId: 'B', host: otherHost };
const other = cached.sync();
await tick();
assert.equal(cached.reload('A'), undefined);
assert.equal(cachedRequests.length, 3);
cachedRequests[2].resolve('B data');
await other;
assert.equal(otherHost.data, 'B data');

target = { guildId: 'A', host: secondHost };
const afterMutation = cached.sync();
await tick();
assert.equal(cachedRequests.length, 4);
cachedRequests[3].resolve('updated A');
await afterMutation;
assert.equal(secondHost.data, 'updated A');
// A persistent host can be reused for a different visit before the queued
// observer runs. A response belonging to the former visit must not draw.
const reusedHost = makeHost();
target = { guildId: 'C', host: reusedHost, renderId: '1' };
const oldVisit = controller.sync();
await tick();
const previousRequest = requests.at(-1);
target = { guildId: 'C', host: reusedHost, renderId: '2' };
previousRequest.resolve('old visit');
await oldVisit;
assert.notEqual(reusedHost.status, 'ready');
const newVisit = controller.sync();
await tick();
requests.at(-1).resolve('current visit');
await newVisit;
assert.equal(reusedHost.data, 'current visit');
console.log('Feature render lifecycle tests passed.');
