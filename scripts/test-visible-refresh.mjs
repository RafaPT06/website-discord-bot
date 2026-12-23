import assert from 'node:assert/strict';
import { startVisibleRefresh } from '../public/js/components/visibleRefresh.js';

let time = 0, calls = 0, tick, visibilityHandler, cancelled = false, finish;
let doc = {
  visibilityState: 'visible',
  addEventListener(name, fn) { assert.equal(name, 'visibilitychange'); visibilityHandler = fn; },
  removeEventListener(name, fn) { assert.equal(name, 'visibilitychange'); assert.equal(fn, visibilityHandler); visibilityHandler = null; },
};
const settle = () => new Promise(resolve => setImmediate(resolve));
const stop = startVisibleRefresh(() => { calls++; return new Promise(resolve => { finish = resolve; }); }, 30000, {
  doc, now: () => time, schedule(fn, interval) { assert.equal(interval, 30000); tick = fn; return 'timer'; },
  cancel(timer) { assert.equal(timer, 'timer'); cancelled = true; },
});
assert.equal(calls, 1);
time = 30000;
tick();
assert.equal(calls, 1, 'No overlapping refresh while the first request is pending');
finish(); await settle();
doc.visibilityState = 'hidden';
tick(); time = 90000; tick();
assert.equal(calls, 1, 'No hidden tab requests');
doc.visibilityState = 'visible';
visibilityHandler();
assert.equal(calls, 2, 'Refresh when a stale tab becomes visible');
finish(); await settle();
visibilityHandler(); time = 119999; tick();
assert.equal(calls, 2, 'Recent data is reused');
time = 120000;
tick();
assert.equal(calls, 3);
finish(); await settle();
stop();
assert.equal(cancelled, true);
assert.equal(visibilityHandler, null);
time = 150000; tick();
assert.equal(calls, 3, 'Stopped refresh does not run');
console.log('Visible-page refresh scheduling tests passed.');
