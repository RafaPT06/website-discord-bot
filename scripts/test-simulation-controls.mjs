import assert from 'node:assert/strict';
import { createDashboardSimulationControls } from '../public/js/components/dashboardSimulationControls.js';

const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture({ demo = false, pending = false, busy = false } = {}) {
  const calls = [], notices = [];
  const status = { pending, busy };
  let release, active = true;
  const result = { hidden: true, className: '', textContent: '' };
  const button = { dataset: { simulationEvent: 'log-member' }, textContent: 'Member Join', disabled: false, isConnected: true };
  const sibling = { dataset: { simulationEvent: 'log-message' }, textContent: 'Message Delete', disabled: true, isConnected: true };
  const panel = {
    querySelector: () => result,
    querySelectorAll: () => [button, sibling],
  };
  button.closest = sibling.closest = selector => selector === '[data-simulation-panel]' ? panel : null;
  let listener, listeners = 0;
  const host = {
    dataset: { serverRender: '1', activeSection: 'logs' }, isConnected: true,
    contains: node => [button, sibling, panel].includes(node),
    querySelectorAll: () => [button, sibling],
    addEventListener(_name, fn) { listener = fn; listeners++; },
  };
  const control = createDashboardSimulationControls({
    isDemo: () => demo,
    getDraftStatus: () => ({ ...status }),
    save: async guildId => {
      calls.push(['save', guildId]);
      status.busy = true;
      const outcome = await new Promise(resolve => { release = resolve; });
      status.pending = outcome.pending;
      status.busy = false;
      return outcome;
    },
    simulate: async (guildId, event) => {
      calls.push(['simulate', guildId, event]);
      return { ok: true, message: 'Fixture sent' };
    },
    isActiveTarget: () => active,
    notify: (...args) => notices.push(args),
  });
  control.mount(host, 'A'); control.mount(host, 'A');
  assert.equal(listeners, 1, 'Persistent host gets exactly one delegated handler');
  return {
    button, sibling, host, status, result, calls, notices, control,
    click() { listener({ target: { closest: () => button } }); },
    finish(outcome) { release(outcome); },
    leave() { active = false; host.dataset.serverRender = '2'; },
  };
}

let f = fixture();
f.click(); await settle();
assert.deepEqual(f.calls, [['simulate', 'A', 'log-member']]);
assert.equal(f.result.textContent, 'Fixture sent');
assert.equal(f.button.textContent, 'Member Join');
assert.equal(f.sibling.disabled, true, 'An already-disabled button remains disabled');

f = fixture({ pending: true });
assert.equal(f.button.textContent, 'Save & Member Join');
f.click(); f.click();
assert.deepEqual(f.calls, [['save', 'A']]);
assert.equal(f.button.textContent, 'Saving settings…');
assert.equal(f.button.disabled, true);
f.finish({ ok: true, pending: false }); await settle();
assert.deepEqual(f.calls, [['save', 'A'], ['simulate', 'A', 'log-member']]);
assert.equal(f.button.textContent, 'Member Join');
assert.equal(f.button.disabled, false);

for (const [outcome, message] of [
  [{ ok: false, pending: true }, /could not be saved/i],
  [{ ok: true, pending: true }, /newer changes/i],
]) {
  f = fixture({ pending: true });
  f.click(); f.finish(outcome); await settle();
  assert.deepEqual(f.calls, [['save', 'A']]);
  assert.match(f.result.textContent, message);
  assert.match(f.result.className, /is-error/);
  assert.equal(f.button.textContent, 'Save & Member Join');
}

f = fixture({ pending: true });
f.click(); f.leave(); f.finish({ ok: true, pending: false }); await settle();
assert.deepEqual(f.calls, [['save', 'A']], 'A changed render cannot send a delayed simulation');
assert.equal(f.result.hidden, true);

f = fixture({ busy: true });
f.click(); await settle();
assert.deepEqual(f.calls, []);
assert.match(f.notices[0][1], /another action/i);

f = fixture({ demo: true, pending: true });
assert.equal(f.button.textContent, 'Member Join');
f.click(); await settle();
assert.deepEqual(f.calls, []);
assert.match(f.notices[0][1], /read-only/);

console.log('Dashboard simulation lifecycle, save outcomes and navigation isolation tests passed');
