import assert from 'node:assert/strict';
import { fetchJson, getImageAccess, getModerationAccess, getAvatarTrackerData, addAvatarTracker, updateAvatarTracker, removeAvatarTracker, requestDashboardPreview } from '../public/js/api.js';

const originalFetch = globalThis.fetch;
let calls = 0;
try {
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.get('content-type'), 'application/json');
    assert.equal(options.headers.get('x-test'), 'yes');
    return { ok: true, status: 200, json: async () => ({ ok: true, url }) };
  };
  const options = { cacheKey: 'test-client-cache', cacheMs: 10000, headers: { 'x-test': 'yes' } };
  assert.deepEqual(await fetchJson('/test', options), { ok: true, url: '/test' });
  assert.deepEqual(await fetchJson('/test', options), { ok: true, url: '/test' });
  assert.equal(calls, 1);
  globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: 'Forbidden', diagnostics: { source: 'test' } }) });
  await assert.rejects(fetchJson('/test-error'), err => err.message === 'Forbidden' && err.statusCode === 403 && err.diagnostics.source === 'test');
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: false, error: 'Rejected' }) });
  await assert.rejects(fetchJson('/test-rejected'), err => err.message === 'Rejected' && err.statusCode === 502);
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('invalid JSON'); } });
  await assert.rejects(fetchJson('/test-invalid'), err => err.statusCode === 502);
  globalThis.fetch = async (url, { signal }) => ({
    ok: true, status: 200,
    json: () => new Promise((resolve, reject) => {
      if (signal.aborted) reject(new DOMException('Aborted', 'AbortError'));
      else signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    }),
  });
  await assert.rejects(fetchJson('/test-slow-body', { timeoutMs: 10 }), /timed out/);
  const external = new AbortController();
  const pending = fetchJson('/test-cancel', { signal: external.signal, timeoutMs: 1000 });
  external.abort();
  await assert.rejects(pending, /cancelled/);
  // The standalone and in-dashboard avatar trackers use the same API.
  const originalWindow = globalThis.window;
  try {
    globalThis.window = { location: { pathname: '/dashboard/server/test' } };
    const seen = [];
    globalThis.fetch = async (url, options) => {
      seen.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : undefined });
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };
    await getAvatarTrackerData('guild/id');
    await getAvatarTrackerData('guild/id');
    await addAvatarTracker('guild/id', 'Roblox user', 'channel');
    await updateAvatarTracker('guild/id', 'user/id', 'channel', false);
    await removeAvatarTracker('guild/id', 'user/id');
    assert.deepEqual(seen.map(call => [call.method, call.url]), [
      ['GET', '/api/dashboard/servers/guild%2Fid/avatar-trackers'],
      ['GET', '/api/dashboard/servers/guild%2Fid'],
      ['GET', '/api/dashboard/servers/guild%2Fid/avatar-trackers'],
      ['POST', '/api/dashboard/servers/guild%2Fid/avatar-trackers'],
      ['PATCH', '/api/dashboard/servers/guild%2Fid/avatar-trackers/user%2Fid'],
      ['DELETE', '/api/dashboard/servers/guild%2Fid/avatar-trackers/user%2Fid'],
    ]);
    assert.deepEqual(seen[3].body, { user: 'Roblox user', channelId: 'channel' });
    assert.deepEqual(seen[4].body, { channelId: 'channel', enabled: false });
    for (const load of [getImageAccess, getModerationAccess]) {
      const initialCalls = seen.length;
      await load('access-test');
      await load('access-test');
      assert.equal(seen.length, initialCalls + 1);
      await load('access-test', { force: true });
      assert.equal(seen.length, initialCalls + 2);
    }
    globalThis.window.location.pathname = '/demo/server/demo-souless';
    const fixture = await getAvatarTrackerData('demo-souless');
    assert.equal(fixture.trackers.trackers[0].username, 'DemoRobloxUser');
    assert.equal(fixture.server.server.channels[0].id, fixture.trackers.trackers[0].channelId);
    await assert.rejects(addAvatarTracker('demo-souless', 'user', 'channel'), /read-only/);
    await assert.rejects(updateAvatarTracker('demo-souless', 'user', 'channel', true), /read-only/);
    await assert.rejects(removeAvatarTracker('demo-souless', 'user'), /read-only/);
    assert.equal(seen.length, 10);
    let previewCalls = 0;
    globalThis.fetch = async (url, options) => {
      previewCalls++;
      assert.ok(url.endsWith('/welcome'));
      assert.equal(JSON.parse(options.body).demo, true);
      return { ok: true, blob: async () => new Blob(['image'], { type: 'image/png' }) };
    };
    assert.equal((await requestDashboardPreview('welcome', { demo: false })).type, 'image/png');
    const alreadyCancelled = new AbortController();
    alreadyCancelled.abort();
    await assert.rejects(requestDashboardPreview('welcome', {}, { signal: alreadyCancelled.signal }), /cancelled/);
    assert.equal(previewCalls, 1);
    globalThis.fetch = async () => ({ ok: true, blob: async () => new Blob(['not an image'], { type: 'text/html' }) });
    await assert.rejects(requestDashboardPreview('welcome', {}), /did not return an image/);
    let reading;
    const bodyStarted = new Promise(resolve => { reading = resolve; });
    globalThis.fetch = async (url, { signal }) => ({
      ok: true,
      blob: () => new Promise((resolve, reject) => {
        reading();
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      }),
    });
    const abortBody = new AbortController();
    const pendingPreview = requestDashboardPreview('welcome', {}, { signal: abortBody.signal });
    await bodyStarted;
    abortBody.abort();
    await assert.rejects(pendingPreview, /cancelled/);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
  console.log('Shared API client tests passed');
} finally {
  globalThis.fetch = originalFetch;
}

import { createJsonRequestClient } from '../public/js/components/jsonRequestClient.js';
import { deleteGuildRole } from '../public/js/components/roleApi.js';

const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const jsonResponse = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
const rolesUrl = '/api/dashboard/servers/123/roles';
const otherUrl = '/api/dashboard/servers/1234/roles';
let now = 100;
const requests = [];
const client = createJsonRequestClient({
  now: () => now,
  request: async (url, options) => {
    const gate = deferred();
    requests.push({ url, method: options.method || 'GET', gate, signal: options.signal, headers: options.headers });
    return gate.promise;
  },
});
const firstRead = client.fetchJson(rolesUrl);
const duplicate = client.fetchJson(rolesUrl);
assert.equal(requests.length, 1);
const otherRead = client.fetchJson(otherUrl);
requests[1].gate.resolve(jsonResponse({ roles: ['other'] }));
await otherRead;

// Both reads before a mutation and reads made while it is in flight must be
// detached, even when they complete after the new post-mutation response.
const write = client.fetchJson(rolesUrl + '/role', { method: 'DELETE' });
const duringWrite = client.fetchJson(rolesUrl);
assert.equal(requests.length, 4);
requests[2].gate.resolve(jsonResponse({ ok: true }));
await write;
const afterWrite = client.fetchJson(rolesUrl);
assert.equal(requests.length, 5);
requests[4].gate.resolve(jsonResponse({ roles: ['new'] }));
assert.deepEqual(await afterWrite, { roles: ['new'] });
requests[0].gate.resolve(jsonResponse({ roles: ['old'] }));
requests[3].gate.resolve(jsonResponse({ roles: ['during'] }));
await Promise.all([firstRead, duplicate, duringWrite]);
assert.deepEqual(await client.fetchJson(rolesUrl), { roles: ['new'] });
assert.deepEqual(await client.fetchJson(otherUrl), { roles: ['other'] });
assert.equal(requests.length, 5, 'Guild 123 invalidation must not match guild 1234');

// Force bypasses a success cache, including old in-flight responses.
const forced = client.fetchJson(rolesUrl, { force: true });
assert.equal(requests.length, 6);
requests[5].gate.resolve(jsonResponse({ fallback: true }));
assert.equal((await forced).fallback, true);
const retry = client.fetchJson(rolesUrl);
assert.equal(requests.length, 7, 'Fallbacks must not be cached');
requests[6].gate.resolve(jsonResponse({ error: 'Slow down' }, 429));
await assert.rejects(retry, error => error.statusCode === 429);
await assert.rejects(client.fetchJson(rolesUrl, { force: true }), error => error.statusCode === 429);
assert.equal(requests.length, 7, 'Forced retry must still respect the rate-limit cooldown');
now += 15001;
const postCooldown = client.fetchJson(rolesUrl);
requests[7].gate.resolve(jsonResponse({ roles: ['recovered'] }));
assert.deepEqual(await postCooldown, { roles: ['recovered'] });

// Different headers or signals must not share a pending response.
const headerA = client.fetchJson(rolesUrl, { headers: { 'x-fixture': 'a' } });
const headerB = client.fetchJson(rolesUrl, { headers: { 'x-fixture': 'b' } });
assert.equal(requests.length, 10);
requests[8].gate.resolve(jsonResponse({ roles: ['a'] }));
requests[9].gate.resolve(jsonResponse({ roles: ['b'] }));
assert.deepEqual(await headerA, { roles: ['a'] });
assert.deepEqual(await headerB, { roles: ['b'] });
const caller = new AbortController();
const independent = client.fetchJson(rolesUrl, { signal: caller.signal });
assert.equal(requests.length, 11);
caller.abort();
requests[10].gate.resolve(jsonResponse({ roles: ['cancelled'] }));
await assert.rejects(independent, /cancelled/);
assert.deepEqual(await client.fetchJson(rolesUrl), { roles: ['recovered'] });

// Failed writes still invalidate ambiguous reads. Unsuccessful HTTP responses
// cannot be accepted as partial success, but a role deletion warning can.
const failedWrite = client.fetchJson(rolesUrl, { method: 'POST' });
requests[11].gate.resolve(jsonResponse({ error: 'Write failed' }, 500));
await assert.rejects(failedWrite, /Write failed/);
const afterFailure = client.fetchJson(rolesUrl);
assert.equal(requests.length, 13);
requests[12].gate.resolve(jsonResponse({ roles: ['fresh'] }));
await afterFailure;
const partial = client.fetchJson(rolesUrl + '/role', { method: 'DELETE', acceptPartial: true });
requests[13].gate.resolve(jsonResponse({ ok: false, message: 'Role deleted but cleanup failed' }));
assert.equal((await partial).ok, false);
const oldWindow = globalThis.window;
try {
  globalThis.window = { location: { pathname: '/dashboard/server/123' } };
  globalThis.fetch = async () => jsonResponse({ ok: false, message: 'Role deleted with warning' });
  assert.equal((await deleteGuildRole('123', 'role', 'Name')).message, 'Role deleted with warning');
} finally {
  if (oldWindow === undefined) delete globalThis.window;
  else globalThis.window = oldWindow;
  globalThis.fetch = originalFetch;
}
console.log('Shared request cache, mutation invalidation and cooldown tests passed');

const dynamicClockOriginal = Date.now;
let dynamicReads = 0;
const dynamicClockClient = createJsonRequestClient({
  request: async () => jsonResponse({ read: ++dynamicReads }),
});
try {
  let clock = dynamicClockOriginal();
  Date.now = () => clock;
  assert.equal((await dynamicClockClient.fetchJson('/clock-test', { cacheMs: 100 })).read, 1);
  clock += 101;
  assert.equal((await dynamicClockClient.fetchJson('/clock-test', { cacheMs: 100 })).read, 2);
  clock -= 1000;
  assert.equal((await dynamicClockClient.fetchJson('/clock-test', { cacheMs: 100 })).read, 3);
} finally { Date.now = dynamicClockOriginal; }
