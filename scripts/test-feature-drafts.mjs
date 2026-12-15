import assert from 'node:assert/strict';
import { createFeatureDraftRegistry, createFeatureDraftStore } from '../public/js/components/featureDrafts.js';

const registry = createFeatureDraftRegistry();
const changes = [];
const unsubscribe = registry.subscribe(guildId => changes.push(guildId));
const normalize = (value = {}) => ({ enabled: Boolean(value.enabled), channelId: String(value.channelId || ''), timestamp: value.timestamp || null });
const editable = value => ({ enabled: Boolean(value.enabled), channelId: String(value.channelId || '') });
const makeStore = () => createFeatureDraftStore({ normalize, editable, onChange: guildId => registry.changed(guildId) });
const starboard = makeStore(), backups = makeStore();
const calls = [];
registry.register('starboard', {
  label: 'Starboard',
  store: starboard,
  async save(guildId, submitted) {
    calls.push(['starboard', guildId, submitted.channelId]);
    starboard.commit(guildId, submitted, submitted);
    return true;
  },
  discard: guildId => starboard.discard(guildId),
});
registry.register('backups', {
  label: 'Backups',
  store: backups,
  async save(guildId, submitted) {
    calls.push(['backups', guildId, submitted.channelId]);
    throw new Error('Temporary API failure');
  },
  discard: guildId => backups.discard(guildId),
});
const original = { enabled: true, channelId: 'original', timestamp: 'first' };
starboard.ensure('A', original);
backups.ensure('A', original);
starboard.ensure('B', original);
starboard.update('A', { enabled: true, channelId: 'new-starboard' });
backups.update('A', { enabled: false, channelId: 'new-backups' });
assert.deepEqual(registry.dirty('A').map(f => f.label), ['Starboard', 'Backups']);
assert.equal(registry.dirty('B').length, 0);
assert.equal(starboard.ensure('A', { enabled: false }).current.channelId, 'new-starboard');
assert.equal(backups.get('A').current.timestamp, 'first');
assert.deepEqual(changes, ['A', 'A']);
const batch = registry.capture('A');
starboard.update('A', { enabled: true, channelId: 'newer-edit' });
assert.equal(batch[0].submitted.channelId, 'new-starboard');
assert.equal(registry.begin('A'), true);
assert.equal(registry.begin('A'), false);
assert.equal(registry.begin('B'), true);
assert.equal(registry.isBusy('A'), true);
const failed = await registry.saveBatch('A', batch);
registry.end('A');
registry.end('B');
assert.equal(registry.isBusy('A'), false);
assert.deepEqual(calls, [['starboard', 'A', 'new-starboard'], ['backups', 'A', 'new-backups']]);
assert.equal(failed.length, 1);
assert.equal(failed[0].label, 'Backups');
assert.match(failed[0].error.message, /Temporary/);
assert.equal(starboard.get('A').original.channelId, 'new-starboard');
assert.equal(starboard.get('A').current.channelId, 'newer-edit');
assert.equal(starboard.get('A').dirty, true);
assert.equal(backups.get('A').dirty, true);
backups.commit('A', { enabled: false, channelId: 'new-backups', timestamp: 'second' }, batch[1].submitted);
assert.equal(backups.get('A').dirty, false);
assert.equal(backups.get('A').current.timestamp, 'second');
starboard.discard('A');
assert.equal(starboard.get('A').current.channelId, 'new-starboard');
assert.equal(registry.dirty('A').length, 0);
starboard.update('A', { enabled: true, channelId: 'new-starboard' });
assert.equal(starboard.get('A').dirty, false);
unsubscribe();
const count = changes.length;
starboard.update('A', { enabled: false, channelId: 'new-starboard' });
assert.equal(changes.length, count);
console.log('Shared feature draft tests passed');
