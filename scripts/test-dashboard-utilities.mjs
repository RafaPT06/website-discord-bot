import assert from 'node:assert/strict';
import { escapeHtml, getServerGuildId } from '../public/js/utils.js';
import { isDemoRoute } from '../public/js/demoData.js';
import { createLivePreviewController } from '../public/js/components/livePreviewController.js';
import { buildWelcomePreviewPayload, buildLevelPreviewPayload, levelPreviewStats, livePreviewShell, renderLevelPreviewMeta } from '../public/js/components/dashboardPreviews.js';

assert.equal(escapeHtml(`<a title="O'Reilly">&</a>`), '&lt;a title=&quot;O&#39;Reilly&quot;&gt;&amp;&lt;/a&gt;');
assert.equal(escapeHtml('&lt;'), '&amp;lt;');
assert.equal(escapeHtml(null), '');
assert.equal(escapeHtml(undefined), '');
assert.equal(escapeHtml(0), '0');
assert.equal(escapeHtml(false), 'false');
for (const path of ['/dashboard/server/123', '/dashboard/server/123/', '/dashboard/server/123/starboard', '/demo/server/123', '/demo/dashboard/server/123', '/demo/server/123/backups/']) {
  assert.equal(getServerGuildId(path), '123', path);
}
assert.equal(getServerGuildId('/demo/server/demo%2Dserver'), 'demo-server');
for (const path of ['/dashboard', '/dashboard/settings', '/demo', '/demo/settings', '/dashboard/avatar-tracker/123', '/other/dashboard/server/123', '/dashboard/server/123/a/b', '/dashboard/server/%ZZ']) {
  assert.equal(getServerGuildId(path), null, path);
}
assert.equal(isDemoRoute('/demo'), true);
assert.equal(isDemoRoute('/demo/server/demo-id'), true);
assert.equal(isDemoRoute('/demolition'), false);
assert.equal(isDemoRoute('/dashboard/server/123'), false);
const timers = new Map(), requests = [], revoked = [];
let timerId = 0, urlId = 0;
const controller = createLivePreviewController({
  maxCache: 2,
  setTimer: callback => { timers.set(++timerId, callback); return timerId; },
  clearTimer: id => timers.delete(id),
  request: (kind, payload, { signal }) => new Promise((resolve, reject) => requests.push({ kind, payload, signal, resolve, reject })),
  createUrl: blob => 'blob:' + blob.name + ':' + (++urlId),
  revokeUrl: url => revoked.push(url),
});
const fire = () => {
  const [id, callback] = timers.entries().next().value;
  timers.delete(id);
  return callback();
};
function fixtureHost() {
  const classes = new Set();
  const img = { src: '', hidden: true, removeAttribute: () => { img.src = ''; } };
  const box = { innerHTML: '' };
  return {
    isConnected: true, img, box, classes,
    classList: { toggle(name, force) { if (force) classes.add(name); else classes.delete(name); } },
    querySelector(selector) { return selector === 'img' ? img : box; },
  };
}
const identity = { userName: 'Demo User', userId: 'user', demo: true };
const server = { id: 'guild', name: 'Same name', memberCount: 0 };
const a = buildWelcomePreviewPayload(server, { showMember: true }, 'welcome', identity);
const b = { ...a, showMember: false };
assert.equal(a.memberCount, 0);
assert.equal(a.guildId, 'guild');
assert.notDeepEqual(a, buildWelcomePreviewPayload({ ...server, id: 'other' }, { showMember: true }, 'welcome', identity));
assert.notDeepEqual(a, buildWelcomePreviewPayload(server, { showMember: true }, 'welcome', { ...identity, demo: false }));
assert.equal(buildWelcomePreviewPayload(server, {}, 'goodbye', identity).message, 'GOODBYE\n{user}');
assert.ok(livePreviewShell('welcome', '<bad>').includes('&lt;bad&gt;'));
assert.ok(livePreviewShell('welcome', 'Preview').includes('role="status"'));
const stats = levelPreviewStats({ xpPerMessage: 'invalid' });
assert.equal(stats.currentXp, 480);
assert.ok(renderLevelPreviewMeta(stats).includes('480 / 999 XP'));
assert.equal(buildLevelPreviewPayload(server, stats, identity).neededXp, stats.requiredXp);
const host = fixtureHost();
controller.schedule(host, 'welcome', a);
controller.schedule(host, 'welcome', { ...a });
assert.equal(timers.size, 1);
const first = fire();
assert.equal(requests.length, 1);
controller.schedule(host, 'welcome', a);
assert.equal(timers.size, 0);
assert.equal(requests[0].signal.aborted, false);
requests[0].resolve({ name: 'first' });
await first;
const firstUrl = host.img.src;
assert.equal(host.img.hidden, false);
assert.equal(host.classes.has('is-loading'), false);
assert.match(firstUrl, /^blob:first:/);

// Cache hit while a different request is in flight: even a transport that
// ignores abort must not overwrite the cached image.
controller.schedule(host, 'welcome', b);
const stale = fire();
controller.schedule(host, 'welcome', a);
assert.equal(requests[1].signal.aborted, true);
assert.equal(timers.size, 0);
assert.equal(host.img.src, firstUrl);
requests[1].resolve({ name: 'stale' });
await stale;
assert.equal(host.img.src, firstUrl);
assert.deepEqual(revoked, []);

// New input invalidates the running result before the next timer fires.
controller.schedule(host, 'welcome', b);
const older = fire();
const c = { ...b, showAvatar: false };
controller.schedule(host, 'welcome', c);
requests[2].reject(new Error('Old failure'));
await older;
assert.equal(host.classes.has('is-error'), false);
assert.equal(requests[2].signal.aborted, true);
const current = fire();
requests[3].reject(new Error('<unavailable>'));
await current;
assert.equal(host.classes.has('is-error'), true);
assert.match(host.box.innerHTML, /&lt;unavailable&gt;/);
controller.schedule(host, 'welcome', c);
const retry = fire();
requests[4].resolve({ name: 'retry' });
await retry;
assert.equal(host.classes.has('is-error'), false);
assert.deepEqual(revoked, [firstUrl]);

// An evicted cache entry does not revoke the URL displayed in another kind.
const welcomeUrl = host.img.src;
const other = fixtureHost();
controller.schedule(other, 'goodbye', a);
const otherRequest = fire();
requests[5].resolve({ name: 'other' });
await otherRequest;
const level = fixtureHost();
controller.schedule(level, 'level-up', stats);
const levelRequest = fire();
requests[6].resolve({ name: 'level' });
await levelRequest;
const otherUrl = other.img.src;
controller.schedule(host, 'welcome', { ...c, guildId: 'another-guild' });
const anotherRequest = fire();
requests[7].resolve({ name: 'another' });
await anotherRequest;
assert.ok(revoked.includes(welcomeUrl));
assert.ok(!revoked.includes(otherUrl));
assert.equal(other.img.src, otherUrl);
controller.schedule(other, 'goodbye', { ...a, showAvatar: false });
const leaving = fire();
controller.cancelAll();
assert.equal(requests[8].signal.aborted, true);
requests[8].resolve({ name: 'late' });
await leaving;
assert.equal(host.img.hidden, true);
assert.equal(other.img.hidden, true);
assert.equal(level.img.hidden, true);
assert.ok(revoked.includes(otherUrl));
assert.equal(timers.size, 0);
console.log('Shared dashboard utilities and live preview tests passed');

import { createDashboardDirectory, dashboardDirectoryScope } from '../public/js/components/dashboardDirectory.js';
import { createDashboardServerData } from '../public/js/components/dashboardServerData.js';
const directoryStorage = new Map();
const directoryStore = { getItem: key => directoryStorage.get(key) || null, setItem: (key, value) => directoryStorage.set(key, value) };
const userScope = dashboardDirectoryScope({ id: 'a' }, 'user');
const ownerScope = dashboardDirectoryScope({ id: 'a' }, 'owner');
const otherScope = dashboardDirectoryScope({ id: 'b' }, 'user');
const demoScope = dashboardDirectoryScope(null, 'user', true);
let directoryTime = 100, directoryCalls = 0;
let releaseDirectory;
let directoryResponse = { installed: [{ id: 'one', name: 'One', settings: { private: true } }, { id: 'two', name: 'Two' }] };
const directory = createDashboardDirectory({
  load: async () => { directoryCalls++; if (releaseDirectory) await releaseDirectory.promise; return directoryResponse; },
  storage: () => directoryStore, now: () => directoryTime,
});
releaseDirectory = {};
releaseDirectory.promise = new Promise(resolve => { releaseDirectory.resolve = resolve; });
const listOne = directory.loadDirectory(userScope);
const listTwo = directory.loadDirectory(userScope);
assert.equal(listOne, listTwo);
await Promise.resolve();
assert.equal(directoryCalls, 1);
releaseDirectory.resolve();
await listOne;
releaseDirectory = null;
assert.deepEqual(directory.readServers(userScope).map(server => server.id), ['one', 'two']);
assert.equal(directory.readServers(userScope)[0].settings, undefined);
assert.deepEqual(directory.readServers(ownerScope), []);
assert.deepEqual(directory.readServers(otherScope), []);
assert.deepEqual(directory.readServers(null), []);
assert.equal(dashboardDirectoryScope(null, 'owner'), null);
const restoredDirectory = createDashboardDirectory({ load: async () => directoryResponse, storage: () => directoryStore, now: () => directoryTime });
assert.equal(restoredDirectory.readServers(userScope).length, 2);
directoryTime += 10_001;
directoryResponse = { installed: [] };
await directory.loadDirectory(userScope);
assert.deepEqual(directory.readServers(userScope), []);
assert.deepEqual(restoredDirectory.readServers(userScope), []);
await directory.loadDirectory(demoScope);
assert.equal(directoryStorage.size, 1);
directoryTime += 300_001;
assert.deepEqual(directory.readServers(userScope), []);
const restrictedDirectory = createDashboardDirectory({ load: async () => ({ installed: [] }), storage: () => { throw new Error('Storage disabled'); } });
assert.deepEqual(await restrictedDirectory.loadDirectory(userScope), { installed: [] });

let serverReads = 0, settingReads = 0;
let settingsReply = { ok: true, settings: { enabled: true, xpPerMessage: 15 } };
let resourcesReply = { roles: [], rewards: [], rolesError: '', rewardsError: '' };
let releaseSettings;
const serverSource = { id: 'one', settings: { logs: { enabled: true }, leveling: { stale: true } } };
const dataCache = createDashboardServerData({
  getServer: async id => { serverReads++; return { ok: true, server: { ...serverSource, id } }; },
  getSettings: async () => { settingReads++; const reply = settingsReply; if (releaseSettings) await releaseSettings.promise; return reply; },
  getLevelingResources: async () => resourcesReply,
});
const firstServer = dataCache.loadServer('one');
assert.equal(firstServer, dataCache.loadServer('one'));
await firstServer;
assert.equal(serverReads, 1);
assert.equal(dataCache.readServer('one').id, 'one');
const firstSection = dataCache.loadSection(serverSource, 'leveling');
const secondSection = dataCache.loadSection(serverSource, 'leveling');
assert.equal((await firstSection).settings.leveling.xpPerMessage, 15);
assert.equal((await secondSection).settings.leveling.xpPerMessage, 15);
assert.equal(settingReads, 1);
dataCache.updateSettings('one', 'leveling', { xpPerMessage: 25 });
assert.equal((await dataCache.loadSection(serverSource, 'leveling')).settings.leveling.xpPerMessage, 25);
const roleResources = { roles: [{ id: 'role' }], rewards: [{ level: 5 }], rolesError: '', rewardsError: '' };
dataCache.updateLevelingResources('one', roleResources);
assert.equal((await dataCache.loadSection(serverSource, 'leveling')).levelingResources, roleResources);
assert.equal(settingReads, 1);
// Failed hydration is shared but retryable, and does not erase another tab.
settingsReply = { ok: false };
const failed = await Promise.all([dataCache.loadSection(serverSource, 'logs'), dataCache.loadSection(serverSource, 'logs')]);
assert.ok(failed.every(result => result.settingsLoadError));
assert.equal(settingReads, 2);
settingsReply = { ok: true, settings: { enabled: false } };
assert.equal((await dataCache.loadSection(serverSource, 'logs')).settings.logs.enabled, false);
assert.equal(settingReads, 3);
assert.equal((await dataCache.loadSection(serverSource, 'leveling')).settings.leveling.xpPerMessage, 25);
// A response started before a successful mutation cannot repopulate the cache.
releaseSettings = {};
releaseSettings.promise = new Promise(resolve => { releaseSettings.resolve = resolve; });
const staleSection = dataCache.loadSection(serverSource, 'welcome');
const releaseOld = releaseSettings.resolve;
releaseSettings = null;
dataCache.updateSettings('one', 'welcome', { enabled: true });
settingsReply = { ok: true, settings: { enabled: true } };
releaseOld();
assert.equal((await staleSection).settings.welcome.enabled, true);
assert.equal(settingReads, 5);
dataCache.updateLevelingResources('one', { ...roleResources, rewardsError: 'offline' });
resourcesReply = { ...roleResources, rewardsError: 'offline' };
assert.equal((await dataCache.loadSection(serverSource, 'leveling')).levelingResources.rewardsError, 'offline');
resourcesReply = roleResources;
assert.equal((await dataCache.loadSection(serverSource, 'leveling')).levelingResources.rewardsError, '');
console.log('Shared server directory and section cache tests passed');
