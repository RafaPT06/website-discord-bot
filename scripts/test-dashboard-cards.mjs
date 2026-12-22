import { accountAvatarUrl, renderAccountAvatar } from '../public/js/components/accountIdentity.js';
import { renderSettingsView, renderSettingsViewMode } from '../public/js/pages/dashboard/Settings.js';
import assert from 'node:assert/strict';
import { cardHeader, headingCopy, statusBadge, updateStatusBadge, countBadge, infoRow, serverIcon, editorPair } from '../public/js/components/dashboardCards.js';
import { welcomePreview } from '../public/js/components/dashboardPreviews.js';
import { renderDashboardHomePage, renderServerListRow } from '../public/js/pages/dashboard/Home.js';
import { renderDashboardShell, renderDashboardPageShell } from '../public/js/layouts/dashboardShell.js';
import { renderDashboardBreadcrumb, renderServerHeader, updateDashboardBreadcrumb, renderDashboardOwnerToggle } from '../public/js/components/dashboardHeader.js';
import { switchGroup, switchField } from '../public/js/components/forms.js';
import { serverNavigationItems } from '../public/js/components/serverNavigation.js';
import { MAIN_NAV_ITEMS, renderMainNavLink } from '../public/js/components/navConfig.js';
import { renderMobileNavDialog } from '../public/js/components/mobileDrawer.js';
import { renderLogsStatus } from '../public/js/pages/dashboard/Logs.js';
import { renderModerationStatus } from '../public/js/pages/dashboard/Moderation.js';
import { configuredChannelLabel } from '../public/js/components/configurationStatus.js';
import { renderAccessCard, renderAccessList } from '../public/js/components/accessList.js';

import { createTrackerDrafts, renderAvatarTrackerPage, trackerChannels, trackerValues, sameTrackerValues } from '../public/js/pages/dashboard/AvatarTracker.js';
import { createButtonLock } from '../public/js/components/actionLock.js';
import {
  renderMusicVoicePage, renderMusicVoiceError, renderVoiceOptions, renderPlayerOptions, renderPlayerQueue,
  renderSpotifyTracks, renderSpotifyPlaylists, renderSpotifyPlaylistTracks,
} from '../public/js/pages/dashboard/MusicVoice.js';
import { renderBackupsPage, renderBackupStatus } from '../public/js/pages/dashboard/Backups.js';
import { renderStarboardPreview, renderStarboardPage, starboardEmoji, starboardChannels, normalizeStarboardSettings } from '../public/js/pages/dashboard/Starboard.js';


assert.equal(statusBadge(true), '<b class="status enabled">Enabled</b>');
assert.equal(statusBadge(false), '<b class="status disabled">Disabled</b>');
assert.equal(headingCopy('Account', 'Settings', 'Preferences'), '<span>Account</span><h1>Settings</h1><p>Preferences</p>');
assert.equal(headingCopy('Feature', 'Music & Voice', 'Connect', { feature: true }), '<span>Feature</span><h2>Music &amp; Voice</h2><p>Connect</p>');
const classes = new Set(['status', 'enabled']);
const element = { textContent: 'Enabled', classList: { toggle(name, force) { if (force) classes.add(name); else classes.delete(name); } } };
updateStatusBadge(element, false);
assert.equal(element.textContent, 'Disabled');
assert.deepEqual([...classes], ['status', 'disabled']);
updateStatusBadge(element, true);
assert.equal(element.textContent, 'Enabled');
assert.deepEqual([...classes], ['status', 'enabled']);
assert.doesNotThrow(() => updateStatusBadge(null, false));
assert.equal(countBadge(3), '<b>3</b>');
assert.equal(infoRow('Members', 42), '<div class="dash-info-row"><span>Members</span><strong>42</strong></div>');
assert.equal(cardHeader('Welcome', 'Welcome messages', 'Configure messages.', statusBadge(true)), '<div class="dash-card-head"><div><span>Welcome</span><h2>Welcome messages</h2><p>Configure messages.</p></div><b class="status enabled">Enabled</b></div>');
import { groupLayoutChannels, renderServerLayoutPage, renderLayoutDiff, renderLayoutError, renderRolePermissionDetail } from '../public/js/pages/dashboard/ServerLayout.js';
const malicious = '<img src=x onerror="alert(1)">';
const safe = cardHeader(malicious, malicious, malicious, countBadge(malicious));
assert.ok(!safe.includes('<img'));
assert.ok(!headingCopy(malicious, malicious, malicious).includes('<img'));
assert.ok(safe.includes('&lt;img'));
assert.ok(!infoRow(malicious, malicious).includes('<img'));
const action = '<button type="button" data-refresh-layout>Refresh</button>';
assert.ok(cardHeader('Layout', 'Snapshots', 'Compare', action).includes(action));
const crumb = renderDashboardBreadcrumb({ dashboardHref: '/demo/dashboard', serverHref: '/demo/server/demo-id', serverName: malicious, active: 'Overview' });
assert.ok(crumb.startsWith('<nav class="dash-mobile-breadcrumb" aria-label="Dashboard breadcrumb">'));
assert.ok(!crumb.includes('<img'));
assert.ok(crumb.includes('data-dashboard-active-crumb hidden'));
const slots = { dashboardHref: '/demo/dashboard', serverCard: '', navigation: '', topbar: '', breadcrumb: crumb, content: '<section>Content</section>' };
const serverShell = renderDashboardShell({ ...slots, serverId: 'demo-id' });
assert.match(serverShell, /<div class="dash-mobile-context">\s*<nav[\s\S]*?<\/nav>\s*<div class="dash-compact-switcher">/);
assert.ok(serverShell.includes('data-compact-server-switcher aria-haspopup="dialog" aria-expanded="false"'));
assert.equal((serverShell.match(/data-compact-server-switcher/g) || []).length, 1);
assert.ok(!renderDashboardShell(slots).includes('data-compact-server-switcher'));
const shellServer = { id: 'demo-id', name: malicious, memberCount: 123 };
const shellMenu = serverNavigationItems({ guildId: shellServer.id, coreHref: key => '/demo/server/demo-id#' + key, path: '/demo/server/demo-id' });
const shellModel = {
  server: shellServer, serverHref: '/demo/server/demo-id#overview', serverSections: shellMenu,
  active: 'Logs', section: 'logs', dashboardHref: '/demo/dashboard', settingsHref: '/demo/settings',
  ownerToggleMarkup: renderDashboardOwnerToggle('owner'), avatarMarkup: '<span>U</span>',
  displayName: malicious, username: '@demo', content: '<section>Page content</section>',
};
const composedShell = renderDashboardPageShell(shellModel);
assert.ok(composedShell.includes('data-dashboard-server-shell="demo-id"'));
assert.equal((composedShell.match(/data-compact-server-switcher/g) || []).length, 1);
assert.equal((composedShell.match(/data-dashboard-active-crumb /g) || []).length, 2);
assert.equal((composedShell.match(/aria-current="page"/g) || []).length, 1);
assert.match(composedShell, /href="\/demo\/server\/demo-id#logs" aria-current="page"/);
assert.ok(composedShell.includes('<section>Page content</section>'));
assert.ok(!composedShell.includes('<img src=x'));
const heading = renderServerHeader({ server: shellServer, navigation: shellMenu, active: 'backups' });
assert.equal((heading.match(/aria-current="page"/g) || []).length, 1);
assert.match(heading, /data-backups-tab="true" aria-current="page"/);
assert.ok(heading.includes('123 members'));
assert.match(heading, /data-server-section="backups"/);
assert.match(heading, /<h1>Backups<\/h1>/);
assert.match(renderServerHeader({ server: shellServer, navigation: shellMenu, active: 'overview' }), /<h1>&lt;img/);
assert.match(renderServerHeader({ server: shellServer, navigation: shellMenu, active: 'music-voice' }), /Connect Meowz to a voice channel without joining it yourself/);
const grouped = switchGroup(malicious, [switchField('enabled', true, 'Enable', malicious)]);
assert.match(grouped, /<fieldset class="dash-option-list"><legend>&lt;img/);
assert.match(grouped, /name="enabled" checked/);
assert.ok(!grouped.includes('<img'));
assert.ok(!heading.includes('<img src=x'));
const crumbs = [{}, {}], separators = [{}, {}];
const crumbRoot = { querySelectorAll: selector => selector === '[data-dashboard-active-crumb]' ? crumbs : separators };
updateDashboardBreadcrumb(crumbRoot, 'Overview', true);
assert.ok([...crumbs, ...separators].every(node => node.hidden));
updateDashboardBreadcrumb(crumbRoot, 'Logs');
assert.ok([...crumbs, ...separators].every(node => !node.hidden));
assert.ok(crumbs.every(node => node.textContent === 'Logs'));
assert.match(renderDashboardOwnerToggle('owner'), /data-owner-mode="owner" class="is-active" aria-pressed="true"/);
assert.match(renderDashboardOwnerToggle('owner'), /data-owner-mode="user" class="" aria-pressed="false"/);
assert.match(renderDashboardOwnerToggle('user'), /data-owner-mode="user" class="is-active" aria-pressed="true"/);
const dashboardNavItem = MAIN_NAV_ITEMS.find(item => item.route === '/dashboard');
const settingsNavItem = MAIN_NAV_ITEMS.find(item => item.route === '/dashboard/settings');
assert.equal(renderMainNavLink(dashboardNavItem), '<a href="/dashboard" data-nav-link data-route="/dashboard" data-auth-only hidden>Dashboard</a>');
assert.equal(renderMainNavLink(dashboardNavItem, { demo: true, className: 'mobile-nav-link' }), '<a class="mobile-nav-link" href="/demo/dashboard" data-nav-link data-route="/dashboard">Dashboard</a>');
assert.match(renderMainNavLink(settingsNavItem, { demo: true }), /href="\/demo\/settings"/);
assert.ok(renderMobileNavDialog({ demo: true }).includes(renderMainNavLink(settingsNavItem, { demo: true, className: 'mobile-nav-link' })));
assert.ok(!renderMainNavLink({ href: '/', route: '/', label: malicious }).includes('<img'));

const guestSettings = renderSettingsView({ language: 'pt' }, { authenticated: false });
assert.match(guestSettings, /value="pt" selected/);
assert.match(guestSettings, /data-dashboard-settings/);
assert.doesNotMatch(guestSettings, /data-theme-choice|Future settings|data-owner-mode|data-settings-view-mode/);
const pendingSettings = renderSettingsView({ language: 'en' }, { authenticated: true, accessPending: true });
assert.match(pendingSettings, /Checking access/);
assert.doesNotMatch(pendingSettings, /data-owner-mode/);
assert.doesNotMatch(renderSettingsViewMode({ isOwner: false }), /data-owner-mode/);
assert.doesNotMatch(renderSettingsViewMode({ accessUnavailable: true }), /data-owner-mode/);
assert.match(renderSettingsViewMode({ isOwner: true, ownerToggle: () => renderDashboardOwnerToggle('owner') }), /data-owner-mode="owner" class="is-active" aria-pressed="true"/);


const account = { id: '123456789012345678', avatar: 'a_' + 'a'.repeat(32), username: 'test_user', globalName: '<img>' };
assert.match(accountAvatarUrl(account), /\.gif\?size=128$/);
assert.match(accountAvatarUrl(account, 96), /size=128$/);
assert.equal(accountAvatarUrl({ ...account, avatar: '../bad' }), null);
assert.match(renderAccountAvatar(account), /data-avatar-proxy="\/api\/me\/avatar/);
assert.match(renderAccountAvatar(account), /referrerpolicy="no-referrer"/);
assert.match(renderAccountAvatar(account), /&lt;/);
assert.doesNotMatch(renderAccountAvatar({ ...account, avatar: null }), /<img/);
const accountSettings = renderSettingsView({ language: 'en' }, { authenticated: true, user: account, accessPending: true });
assert.match(accountSettings, /data-settings-account/);
assert.match(accountSettings, /data-copy-account-id="123456789012345678"/);
assert.match(accountSettings, /href="\/auth\/logout"/);
assert.doesNotMatch(accountSettings, /<img>/);
assert.doesNotMatch(renderSettingsView({ language: 'en' }, { authenticated: true, user: account, demo: true }), /data-copy-account-id|\/auth\/logout/);

assert.equal(headingCopy('', 'Title', ''), '<h1>Title</h1>');
assert.ok(serverIcon({ name: '<img>' }, 'dash-list-icon').includes('&lt;'));
const installedRow = renderServerListRow({ id: 'a b', name: malicious, memberCount: 42, accessLabel: 'Manage Server' }, { type: 'installed', dashboardHref: '/demo/dashboard', demo: true });
assert.match(installedRow, /href="\/demo\/server\/a%20b"/);
assert.ok(installedRow.includes('42 members'));
assert.ok(!installedRow.includes('<img src=x'));
assert.ok(installedRow.includes('data-server-search-text='));
const demoInvite = renderServerListRow({ id: 'demo', name: 'Preview', inviteUrl: 'https://discord.com/oauth2/authorize?client_id=123' }, { type: 'available', dashboardHref: '/demo/dashboard', demo: true });
assert.ok(demoInvite.includes('aria-disabled="true"'));
assert.ok(demoInvite.includes('Preview only'));
assert.ok(!demoInvite.includes('href='));
const realInvite = renderServerListRow({ name: 'Actual', inviteUrl: 'https://discord.com/oauth2/authorize?client_id=123' }, { type: 'available', dashboardHref: '/dashboard' });
assert.ok(realInvite.includes('href="https://discord.com/oauth2/authorize?client_id=123"'));
assert.ok(realInvite.includes('rel="noopener noreferrer"'));
assert.ok(!renderServerListRow({ name: 'Invalid', inviteUrl: 'javascript:alert(1)' }, { type: 'available', dashboardHref: '/dashboard' }).includes('href='));
const emptyHome = renderDashboardHomePage({ installed: [], available: [] }, { name: malicious, viewMode: 'user', dashboardHref: '/dashboard', query: '"<script>' });
assert.ok(emptyHome.includes('No installed servers'));
assert.ok(emptyHome.includes('No available servers'));
assert.ok(!emptyHome.includes('<script>'));
assert.ok(!emptyHome.includes('<img src=x'));
assert.equal(editorPair('<article>A</article>', '<article>B</article>'), '<div class="dash-editor-pair"><article>A</article><article>B</article></div>');
const previewServer = { name: '<Meowz>', memberCount: 0, channels: [{id: 'welcome-id', name: 'welcome'}] };
const previewSettings = { welcomeMessage: 'Hello {user}\n{server}: {memberCount}', welcomeChannelId: 'welcome-id', welcomeStyle: 'Custom Card (Modern)', goodbyeMessage: 'Bye {user}', goodbyeStyle: 'Text only' };
const previewOptions = { previewName: '<Rafa>', livePreviewShell: kind => `<div data-live-preview="${kind}"></div>` };
const welcome = welcomePreview(previewServer, previewSettings, 'welcome', previewOptions);
const goodbye = welcomePreview(previewServer, previewSettings, 'goodbye', previewOptions);
assert.ok(welcome.includes('Hello &lt;Rafa&gt;\n&lt;Meowz&gt;: 0'));
assert.ok(welcome.includes('data-welcome-preview="welcome"'));
assert.ok(welcome.includes('data-live-preview="welcome"'));
assert.ok(!welcome.includes('<Rafa>'));
assert.ok(goodbye.includes('data-welcome-preview="goodbye"'));
assert.ok(!goodbye.includes('data-live-preview'));
const statusServer = { channels: [{ id: 'log-id', name: 'logs', type: 0 }] };
assert.equal(configuredChannelLabel(statusServer, 'log-id'), '#logs');
assert.equal(configuredChannelLabel(statusServer, ''), 'Not selected');
assert.equal(configuredChannelLabel(statusServer, 'missing-id'), 'Configured channel (missing-id)');
const logSettings = { enabled: true, channelId: 'log-id', messageEvents: true, voiceEvents: false };
assert.match(renderLogsStatus(statusServer, logSettings), /on" data-setting-status="messageEvents"/);
assert.match(renderLogsStatus(statusServer, { ...logSettings, enabled: false }), /off" data-setting-status="messageEvents"/);
assert.match(renderLogsStatus(statusServer, { ...logSettings, channelId: '' }), /Selected; no log channel/);
assert.match(renderLogsStatus(statusServer, logSettings), /off" data-setting-status="voiceEvents"/);
const modSettings = { enabled: true, automodEnabled: true, warningsEnabled: true, blockedWords: ' , ' };
assert.match(renderModerationStatus(statusServer, modSettings), /off" data-setting-status="automodEnabled"/);
assert.match(renderModerationStatus(statusServer, { ...modSettings, blockedWords: 'one,two' }), /on" data-setting-status="automodEnabled"/);
assert.match(renderModerationStatus(statusServer, { ...modSettings, enabled: false }), /off" data-setting-status="warningsEnabled"/);
const access = { defaultUsers: [{ userId: '111111111111111111', displayName: malicious, source: 'bot_owner' }], users: [{ userId: '222222222222222222', displayName: 'Manual user' }] };
const accessMarkup = renderAccessList(access);
assert.ok(!accessMarkup.includes('<img src=x'));
assert.ok(accessMarkup.includes('dash-access-tag">Default'));
assert.equal((accessMarkup.match(/data-remove-ai-user=/g) || []).length, 1);
const fallback = renderAccessList({ ...access, fallback: true });
assert.ok(fallback.includes('Access list unavailable'));
assert.ok(!fallback.includes('data-remove-ai-user='));
assert.ok(!renderAccessList({ fallback: true }).includes('No manually added users.'));
assert.ok(renderAccessCard('moderation', { title: 'Trusted users' }).includes('data-access-form="moderation"'));
const trackerState = createTrackerDrafts();
const trackerGuild = trackerState.forGuild('a');
trackerGuild.rows.set('1234', { enabled: false, channelId: 'text-channel' });
trackerGuild.add.user = malicious;
const trackerFixture = { trackers: { trackers: [{ userId: '1234', username: malicious, channelId: 'text-channel', enabled: true }] }, server: { server: { channels: [{id: 'text-channel', name: 'text', type: 0}, {id: 'announcement', name: 'news', type: 5}, {id: 'voice', name: 'voice', type: 2}] } } };
assert.equal(trackerChannels(trackerFixture).length, 1);
assert.ok(sameTrackerValues(trackerValues(trackerFixture.trackers.trackers[0]), { channelId: 'text-channel', enabled: true }));
assert.equal(trackerState.forGuild('b').rows.size, 0);
assert.equal(trackerState.forGuild('a').rows.get('1234').enabled, false);
const trackerMarkup = renderAvatarTrackerPage('a', trackerFixture, trackerGuild);
assert.ok(trackerMarkup.includes('Unsaved tracker changes'));
assert.ok(trackerMarkup.includes('https://www.roblox.com/users/1234/profile'));
assert.ok(!trackerMarkup.includes('<img src=x'));
assert.ok(!trackerMarkup.includes('value="announcement"'));
assert.equal(starboardEmoji('<a:party:123456789012345678>'), 'party');
assert.equal(starboardEmoji('⭐'), '⭐');
assert.equal(starboardChannels(trackerFixture.server.server.channels).length, 1);
const starFixture = normalizeStarboardSettings({ enabled: true, channelId: 'text-channel', emoji: '<:party:123456789012345678>', threshold: 5 });
const starMarkup = renderStarboardPreview(starFixture, trackerFixture.server.server.channels);
assert.ok(starMarkup.includes('party Starboard'));
assert.ok(starMarkup.includes('Jump to message'));
assert.match(starMarkup, /on" data-setting-status="starboardPosting"/);
assert.match(renderStarboardPreview({ ...starFixture, channelId: '' }, []), /off" data-setting-status="starboardPosting"/);
assert.match(renderStarboardPreview({ ...starFixture, enabled: false }, trackerFixture.server.server.channels), /off" data-setting-status="starboardPosting"/);
assert.match(trackerMarkup, /name="channelId" data-avatar-channel>/);
assert.match(trackerMarkup, /name="channelId" required>/);
const disabledStarboard = renderStarboardPage('a', { channels: trackerFixture.server.server.channels }, { ...starFixture, enabled: false });
assert.match(disabledStarboard, /name="channelId" disabled>/);
assert.match(disabledStarboard, /value="text-channel" selected/);
const backupChannels = [{ id: 'private', name: malicious, type: 0 }, { id: 'news', name: 'announcements', type: 5 }, { id: 'voice', name: 'voice', type: 2 }];
const backupSettings = { enabled: true, channelId: 'private', lastSentAt: null, nextDueAt: null, intervalDays: 7 };
const backupMarkup = renderBackupsPage('a', { channels: backupChannels }, backupSettings, { demo: true });
assert.ok(backupMarkup.includes('data-backups-form'));
assert.ok(backupMarkup.includes('data-backups-status'));
assert.ok(backupMarkup.includes('Demo Mode'));
assert.ok(backupMarkup.includes('Keep this channel private'));
assert.ok(backupMarkup.includes('Every 7 days'));
assert.ok(backupMarkup.includes('Scheduled backups active'));
assert.ok(!backupMarkup.includes('<img src=x'));
assert.ok(!backupMarkup.includes('value="news"'));
assert.ok(!backupMarkup.includes('value="voice"'));
assert.match(backupMarkup, /value="private" selected/);
assert.match(backupMarkup, /data-run-backup disabled/);
const dirtyBackup = renderBackupStatus(backupSettings, backupChannels, { dirty: true });
assert.match(dirtyBackup, /Save changes to update/);
assert.match(dirtyBackup, /Save & run backup/);
assert.doesNotMatch(dirtyBackup, /Due now/);
assert.match(renderBackupStatus({ ...backupSettings, channelId: 'missing' }, []), /Unavailable channel/);
const pausedBackup = renderBackupStatus({ ...backupSettings, enabled: false, channelId: '' }, backupChannels);
assert.ok(pausedBackup.includes('Scheduled backups paused'));
assert.match(pausedBackup, /data-run-backup disabled/);
assert.match(renderBackupsPage('b', { channels: [] }, { ...backupSettings, channelId: 'saved' }), /value="saved" selected>Unavailable channel/);
const voiceFixture = {
  channels: [
    { id: 'good', name: 'General', joinable: true, full: false },
    { id: 'full', name: 'Full Voice', joinable: true, full: true },
    { id: 'blocked', name: malicious, joinable: false, full: false },
  ],
  voice: { connected: false, channelId: null },
};
const voiceOptions = renderVoiceOptions(voiceFixture.channels, 'good');
assert.match(voiceOptions, /value="good" selected>General/);
assert.match(voiceOptions, /value="full" disabled>Full Voice \(Full\)/);
assert.match(voiceOptions, /value="blocked" disabled>/);
assert.ok(!voiceOptions.includes('<img src=x'));
const demoMusic = renderMusicVoicePage(voiceFixture, { demo: true });
assert.equal((demoMusic.match(/class="dash-card-head"/g) || []).length, 3);
assert.match(demoMusic, /data-player-queue disabled>/);
assert.match(demoMusic, /data-player-action="pause" disabled>/);
assert.match(demoMusic, /data-music-voice-join disabled>/);
assert.match(demoMusic, /data-music-voice-leave disabled>/);
assert.match(demoMusic, /data-music-voice-refresh>Refresh/);
assert.match(demoMusic, /data-spotify-query[^>]+ required disabled>/);
assert.match(demoMusic, /data-spotify-playlist-query[^>]+ required disabled>/);
const realMusic = renderMusicVoicePage({ ...voiceFixture, voice: { connected: true, channelId: 'good' } });
assert.match(realMusic, /data-music-voice-leave>Disconnect/);
assert.match(realMusic, /value="good" selected/);
assert.ok(!renderMusicVoiceError({ message: malicious }).includes('<img src=x'));
assert.match(renderPlayerOptions([]), /No tracks available/);
assert.match(renderPlayerOptions([{ id: malicious, title: malicious }]), /&lt;img/);
assert.equal(renderPlayerQueue([]), '<li>Queue is empty</li>');
assert.ok(!renderPlayerQueue([{ title: malicious }]).includes('<img src=x'));
const track = { title: malicious, artists: ['Artist'], album: 'Album', image: 'https://i.scdn.co/image/test', url: 'https://open.spotify.com/track/test' };
const trackResult = renderSpotifyTracks([track]);
assert.ok(trackResult.includes('Artist · Album'));
assert.ok(trackResult.includes('href="https://open.spotify.com/track/test"'));
assert.ok(!trackResult.includes('<img src=x'));
assert.ok(!renderSpotifyTracks([{ ...track, image: 'javascript:alert(1)', url: 'https://evil.example/track/test' }]).includes('href='));
assert.equal(renderSpotifyTracks([]), 'No tracks found.');
assert.equal(renderSpotifyPlaylists([]), 'No public playlists found.');
assert.match(renderSpotifyPlaylists([{ id: 'abc', name: 'Playlist', owner: 'Owner', totalTracks: 5 }]), /data-spotify-playlist-id="abc"/);
assert.match(renderSpotifyPlaylistTracks({ tracks: [track], total: 4 }), /Showing the first 1 of 4 tracks/);
assert.match(renderSpotifyPlaylistTracks({}), /No accessible tracks/);
const activeButton = { disabled: false }, unavailableButton = { disabled: true };
const acquire = createButtonLock([activeButton, unavailableButton]);
const release = acquire();
assert.ok(activeButton.disabled && unavailableButton.disabled);
assert.equal(acquire(), null);
release();
assert.equal(activeButton.disabled, false);
assert.equal(unavailableButton.disabled, true);
const nextRelease = acquire();
release(); // A stale release cannot unlock a later operation.
assert.equal(activeButton.disabled, true);
nextRelease();
assert.equal(activeButton.disabled, false);
const channelFixture = [
  { id: 'group', name: 'Group', type: 4, position: 0 },
  { id: 'orphan', parentId: 'missing', name: malicious, type: 0, position: 2 },
  { id: 'standalone', name: 'Standalone', type: 0, position: 1 },
  { id: 'child', parent_id: 'group', name: 'Child', type: 2, position: 0, permission_overwrites: [{ id: 'role', type: 0, allow: '0', deny: '1024' }] },
];
const groups = groupLayoutChannels(channelFixture);
assert.deepEqual(groups.map(group => group.channels.map(channel => channel.id)), [['standalone', 'orphan'], ['child']]);
assert.deepEqual(channelFixture.map(channel => channel.id), ['group', 'orphan', 'standalone', 'child']);
const layoutMarkup = renderServerLayoutPage('guild', { layout: { channels: channelFixture, roles: [{ id: 'role', name: malicious, permissions: 0 }] }, snapshots: [{ id: 's', name: malicious }] }, { demo: true });
assert.match(layoutMarkup, /data-create-layout-snapshot disabled/);
assert.match(layoutMarkup, /aria-label="Refresh server layout"/);
assert.equal((layoutMarkup.match(/data-layout-channel-permissions/g) || []).length, 1);
assert.match(layoutMarkup, /data-role-permissions="0"/);
assert.match(layoutMarkup, /<strong>Uncategorized<\/strong>/);
assert.ok(!layoutMarkup.includes('<img src=x'));
assert.ok(!layoutMarkup.includes('>Live</b>'));
assert.match(renderServerLayoutPage('guild', {}), /No snapshots yet/);
assert.match(renderServerLayoutPage('guild', {}), /data-create-layout-snapshot>/);
const diff = renderLayoutDiff({ changes: { changedRoles: [{ name: malicious }], addedChannels: [{ name: 'news' }] } }, { name: malicious });
assert.match(diff, /1 added/);
assert.match(diff, /1 changed/);
assert.match(diff, /0 removed/);
assert.match(diff, /<b>Role<\/b>/);
assert.match(diff, /Preview only/);
assert.ok(!diff.includes('<img src=x'));
assert.match(renderLayoutDiff({ summary: { total: 3 } }), /did not include individual change details/);
assert.match(renderLayoutDiff({}), /Structure matches this snapshot/);
assert.ok(!renderLayoutError({ message: malicious }).includes('<img src=x'));
assert.ok(!renderRolePermissionDetail(malicious, malicious).includes('<img src=x'));
console.log('Shared dashboard card component tests passed');

import { linkedRewardLevels, renderLevelingRewards } from '../public/js/components/levelingRewards.js';
const rewardRoles = [{ id: '1', name: 'Same' }, { id: '2', name: 'Same' }, { id: '3', name: 'Managed', managed: true }];
const duplicateNameRewards = [
  { level: 20, roleId: '2', roleName: 'Same' }, { level: 5, roleId: '1', roleName: 'Same' },
  { level: 10, roleId: '2', roleName: 'Same' }, { level: 30, roleId: '1', roleName: 'Same' },
  { level: 40, roleId: '1', roleName: '<test>' },
];
assert.deepEqual(linkedRewardLevels(duplicateNameRewards, '1'), [5, 30, 40]);
const rewardHtml = renderLevelingRewards({ roles: rewardRoles, rewards: duplicateNameRewards }, { roleId: '1' });
assert.match(rewardHtml, /5 configured/);
assert.match(rewardHtml, /Show all 5 rewards/);
assert.equal((rewardHtml.match(/class="dash-role-row" hidden/g) || []).length, 1);
assert.ok(!rewardHtml.includes('Managed'));
assert.ok(!rewardHtml.includes('<test>'));
const rewardError = renderLevelingRewards({ roles: rewardRoles, rewards: [], rewardsError: '<offline>' });
assert.ok(rewardError.includes('data-retry-level-resources'));
assert.ok(rewardError.includes('&lt;offline&gt;'));
assert.ok(!rewardError.includes('No reward roles configured.'));
assert.match(renderLevelingRewards({ roles: rewardRoles, rewards: duplicateNameRewards }, { readOnly: true }), /data-create-guild-role disabled/);

// Server setup checks are independent, saved-only reads and distinguish disabled,
// incomplete and unavailable data. A configured destination need not be deliverable.
import { runServerSetupCheck, renderSetupCheckResults } from '../public/js/components/serverSetupCheck.js';
const setupServer = { id: 'check-test', channels: [{ id: 'valid', name: '<channel>', type: 0 }] };
const setupCalls = [];
const setupSettings = {
  welcome: { welcomeEnabled: true, welcomeChannelId: 'valid', goodbyeEnabled: false },
  leveling: { enabled: true, channelId: null },
  logs: { enabled: true, channelId: 'deleted', messageEvents: true },
  moderation: { enabled: true, automodEnabled: true, blockedWords: ' , \n ' },
};
const checked = await runServerSetupCheck(setupServer, async (id, section, options) => {
  setupCalls.push({ id, section, options });
  return { ok: true, guildId: id, settings: setupSettings[section] };
});
assert.deepEqual(setupCalls.map(call => call.section), ['welcome', 'leveling', 'logs', 'moderation']);
assert.ok(setupCalls.every(call => call.id === 'check-test' && call.options.force === true));
assert.deepEqual(checked.map(row => row.state), ['enabled', 'disabled', 'enabled', 'review', 'review']);
assert.match(checked[2].detail, /optional/);
assert.match(checked[3].detail, /missing from the loaded channel list/);
assert.match(checked[4].detail, /no words/);
const checkedHtml = renderSetupCheckResults(checked, [{ key: 'welcome', href: '/demo/server/demo-id#welcome' }]);
assert.match(checkedHtml, /&lt;channel&gt;/);
assert.doesNotMatch(checkedHtml, /<channel>/);
assert.match(checkedHtml, /href="\/demo\/server\/demo-id#welcome"/);
const failures = await runServerSetupCheck(setupServer, async (_id, section) => {
  if (section === 'welcome') throw new Error('unavailable');
  if (section === 'logs') return { ok: true, fallback: true, settings: { enabled: false } };
  if (section === 'moderation') return { ok: true, guildId: 'other', settings: { enabled: false } };
  return { ok: true, settings: { enabled: false } };
});
assert.deepEqual(failures.map(row => row.state), ['unavailable', 'unavailable', 'disabled', 'unavailable', 'unavailable']);
const logNoEvents = await runServerSetupCheck(setupServer, async (_id, section) => ({
  ok: true, settings: section === 'logs' ? { enabled: true, channelId: 'valid', messageEvents: false, memberEvents: false, moderationEvents: false, voiceEvents: false } : {},
}));
assert.equal(logNoEvents[3].state, 'review');
assert.match(logNoEvents[3].detail, /event/);
console.log('Server setup check tests passed');
