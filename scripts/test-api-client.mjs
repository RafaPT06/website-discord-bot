import assert from 'node:assert/strict';
import { fetchJson } from '../public/js/api.js';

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
  console.log('Shared API client tests passed');
} finally {
  globalThis.fetch = originalFetch;
}
