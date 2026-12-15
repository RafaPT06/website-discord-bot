import assert from 'node:assert/strict';
import { createRestorePreviewLoader } from '../public/js/dashboard-server-layout-restore-preview.js';

const requests = [], results = [], errors = [];
let attached = true;
const select = createRestorePreviewLoader({
  load: mode => new Promise((resolve, reject) => requests.push({ mode, resolve, reject })),
  isCurrent: () => attached,
  onResult: plan => results.push(plan),
  onError: error => errors.push(error.message),
});

const first = select('merge');
const second = select('replace');
requests[1].resolve({ mode: 'replace' });
await second;
requests[0].resolve({ mode: 'merge' });
await first;
assert.deepEqual(results, [{ mode: 'replace' }]);
await select('replace');
assert.equal(requests.length, 2);
assert.deepEqual(results, [{ mode: 'replace' }, { mode: 'replace' }]);

const staleError = select('merge');
await select('replace');
requests[2].reject(new Error('Outdated merge failure'));
await staleError;
assert.deepEqual(errors, []);

const failure = select('merge');
requests[3].reject(new Error('Current failure'));
await failure;
assert.deepEqual(errors, ['Current failure']);
const retry = select('merge');
requests[4].resolve({ mode: 'merge' });
await retry;
assert.equal(results.at(-1).mode, 'merge');

const detachedResults = [];
const detached = createRestorePreviewLoader({
  load: () => new Promise(resolve => requests.push({ resolve })),
  isCurrent: () => attached,
  onResult: value => detachedResults.push(value),
  onError: error => errors.push(error.message),
});
const pending = detached('replace');
attached = false;
requests[5].resolve({ mode: 'replace' });
await pending;
assert.deepEqual(detachedResults, []);
console.log('Restore preview selection tests passed.');
