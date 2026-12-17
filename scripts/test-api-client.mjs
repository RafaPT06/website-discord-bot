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
      ['GET', '/api/dashboard/servers/guild%2Fid'],
      ['POST', '/api/dashboard/servers/guild%2Fid/avatar-trackers'],
      ['PATCH', '/api/dashboard/servers/guild%2Fid/avatar-trackers/user%2Fid'],
      ['DELETE', '/api/dashboard/servers/guild%2Fid/avatar-trackers/user%2Fid'],
    ]);
    assert.deepEqual(seen[4].body, { user: 'Roblox user', channelId: 'channel' });
    assert.deepEqual(seen[5].body, { channelId: 'channel', enabled: false });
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
    assert.equal(seen.length, 11);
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
