import assert from 'node:assert/strict';
import { createFeatureDraftRegistry, createFeatureDraftStore } from '../public/js/components/featureDrafts.js';
import { createDashboardDrafts } from '../public/js/components/dashboardDrafts.js';
import { payloadForSection, readStoredSettings, writeStoredSettings } from '../public/js/components/dashboardSettings.js';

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
// The global coordinator must save core and registered features as one batch,
// keep newer input, and release the lock even after partial failures.
const coreRegistry = createFeatureDraftRegistry();
const feature = createFeatureDraftStore({ normalize, editable });
feature.ensure('A', original);
feature.update('A', { enabled: false, channelId: 'feature-channel' });
const saves = [], outcomes = [], cacheWrites = [];
coreRegistry.register('starboard', {
  label: 'Starboard',
  store: feature,
  async save(guildId, submitted) {
    saves.push(['starboard', guildId, submitted.channelId]);
    feature.commit(guildId, submitted, submitted);
    return true;
  },
  discard: guildId => feature.discard(guildId),
});
let demo = true, release, failModeration = true;
const waitForSave = new Promise(resolve => { release = resolve; });
const core = createDashboardDrafts({
  featureRegistry: coreRegistry,
  sectionTitle: section => section,
  isDemo: () => demo,
  notify: (...args) => outcomes.push(args),
  async saveSettings(guildId, section, payload) {
    saves.push([section, guildId, payload]);
    if (section === 'logs') await waitForSave;
    if (section === 'moderation' && failModeration) return { ok: false, error: 'API rejected settings' };
    return { ok: true };
  },
  onSaved: (...args) => cacheWrites.push(args),
});
const logs = payloadForSection('logs', { enabled: true, channelId: 'logs', messageEvents: true, memberEvents: true });
const queuedLogs = { ...logs, messageEvents: false };
const moderation = payloadForSection('moderation', { enabled: false });
core.rememberOriginal('A', 'logs', logs);
core.rememberOriginal('B', 'logs', logs);
core.rememberOriginal('A', 'moderation', moderation);
core.setDraft('A', 'logs', queuedLogs);
core.setDraft('A', 'moderation', { ...moderation, enabled: true });
assert.match(core.renderBar('A'), /3 sections changed: logs, moderation, Starboard/);
assert.equal(core.renderBar('B'), '');
assert.deepEqual(await core.save('A'), { ok: false, reason: 'demo', pending: true });
assert.equal(saves.length, 0);
assert.match(outcomes.at(-1)[1], /read-only/);
demo = false;
assert.equal(coreRegistry.begin('A'), true);
assert.deepEqual(await core.save('A'), { ok: false, reason: 'busy', pending: true });
assert.equal(saves.length, 0);
assert.equal(core.discard('A'), false);
coreRegistry.end('A');
const pending = core.save('A');
assert.equal(core.state('A').saving, true);
assert.match(core.renderBar('A'), /data-save-drafts disabled/);
assert.equal(coreRegistry.isBusy('A'), true);
await core.save('A');
assert.equal(saves.length, 1);
// Reverting to the original while the first save is in flight must remain
// pending once the submitted (different) value becomes the new baseline.
core.setDraft('A', 'logs', logs);
assert.equal(core.state('A').dirty.has('logs'), false);
assert.equal(core.discard('A'), false);
release();
assert.deepEqual(await pending, { ok: false, reason: 'failed', pending: true });
assert.equal(core.state('A').saving, false);
assert.equal(coreRegistry.isBusy('A'), false);
assert.deepEqual(saves.map(entry => entry[0]), ['logs', 'moderation', 'starboard']);
assert.equal(core.state('A').originals.get('logs').messageEvents, false);
assert.equal(core.currentDraft('A', 'logs').messageEvents, true);
assert.equal(core.state('A').dirty.has('logs'), true);
assert.equal(core.state('A').dirty.has('moderation'), true);
assert.match(core.state('A').errors.get('moderation').message, /API rejected/);
assert.equal(coreRegistry.dirty('A').length, 0);
assert.equal(cacheWrites.length, 1);
assert.match(outcomes.at(-1)[1], /failed to save/);
failModeration = false;
assert.deepEqual(await core.save('A'), { ok: true, reason: 'saved', pending: false });
assert.deepEqual(core.status('A'), { busy: false, pending: false });
assert.equal(core.renderBar('A'), '');
assert.equal(core.state('A').errors.size, 0);
assert.equal(cacheWrites.length, 3);
assert.match(outcomes.at(-1)[1], /Server settings saved/);
core.setDraft('B', 'logs', queuedLogs);
assert.equal(core.renderBar('A'), '');
assert.equal(core.discard('B'), true);
assert.equal(core.renderBar('B'), '');

let stored = '{"A":{"logs":{"enabled":true}}}';
const storage = { getItem: () => stored, setItem: (key, value) => { stored = value; } };
assert.deepEqual(readStoredSettings(storage, 'A', 'logs'), { enabled: true });
assert.equal(writeStoredSettings(storage, 'A', 'logs', { channelId: 'id' }), true);
assert.deepEqual(readStoredSettings(storage, 'A', 'logs'), { enabled: true, channelId: 'id' });
stored = '<invalid JSON>';
assert.deepEqual(readStoredSettings(storage, 'A', 'logs'), {});
assert.equal(writeStoredSettings(storage, 'A', 'logs', { enabled: false }), true);
assert.deepEqual(readStoredSettings(storage, 'A', 'logs'), { enabled: false });
assert.equal(writeStoredSettings({ getItem: () => stored, setItem: () => { throw new Error('Quota exceeded'); } }, 'A', 'logs', logs), false);
console.log('Shared feature and dashboard draft tests passed');
