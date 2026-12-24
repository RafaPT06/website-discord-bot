import assert from 'node:assert/strict';
import { createChannelDirectory, channelRefreshMessage, hasChannelRefresh } from '../public/js/components/dashboardChannelRefresh.js';
import { CHANNEL_PERMISSIONS, channelPermissionHint, normalizeBotPermissions, welcomeChannelPermissions, updateChannelOptionPermissions } from '../public/js/components/channelPermissions.js';
import { textChannels, renderChannelOptions, renderChannelSelectField, channelSelectField } from '../public/js/components/forms.js';

const server = { channels: [
  { id: '2', name: '#news', type: 5 },
  { id: '1', name: 'general', type: 0 },
  { id: '3', name: 'announcements', typeName: 'GuildAnnouncement' },
  { id: '4', name: 'voice', type: 2 },
  { id: '5', name: 'forum', type: 15 },
  { id: '6', name: 'legacy', channelType: 'GuildText' },
  { id: '7', name: 'unspecified' },
  { id: '8', name: 'thread', typeName: 'PublicThread' },
  null,
] };
assert.deepEqual(textChannels(server).map(c => c.id), ['3', '1', '6', '2', '7']);
assert.deepEqual(textChannels(server, { sort: false }).map(c => c.id), ['2', '1', '3', '6', '7']);
assert.deepEqual(textChannels(server, { includeAnnouncements: false, sort: false }).map(c => c.id), ['1', '6', '7']);
assert.deepEqual(textChannels(null), []);
const channels = textChannels(server);
assert.match(renderChannelOptions(channels, '2'), /value="2" selected>#news/);
assert.match(renderChannelOptions(channels, 'missing'), /value="missing" selected>Unavailable channel \(missing\)/);
assert.match(renderChannelOptions([], 'missing'), /value="missing" selected/);
assert.match(renderChannelOptions(channels, null), /value="" selected>Select channel/);
assert.match(renderChannelOptions(channels, '#GENERAL', { matchName: true }), /value="1" selected>#general/);
assert.match(renderChannelOptions(channels, '#GENERAL'), /value="#GENERAL" selected>Unavailable channel/);
assert.match(renderChannelOptions(channels, '', { placeholder: 'Choose channel', prefix: '# ' }), /># general</);
assert.match(channelSelectField(server, 'channelId', 'Channel', '#general'), /value="1" selected/);
assert.match(channelSelectField({}, 'channelId', 'Channel', 'saved'), /type="hidden" name="channelId" value="saved"/);
const safe = renderChannelOptions([{ id: '"<script>', name: '<img>' }], '"<script>');
assert.ok(!safe.includes('<script>') && !safe.includes('<img>'));
assert.match(safe, /value="&quot;&lt;script&gt;" selected>#&lt;img&gt;/);
assert.equal((safe.match(/ selected/g) || []).length, 1);
const field = renderChannelSelectField(textChannels(server, { includeAnnouncements: false }), 'channelId', '<Channel>', 'missing', {
  placeholder: 'Choose a channel', description: '<Help>', required: true, disabled: true, hook: 'avatar-channel',
});
assert.match(field, /<select name="channelId" data-avatar-channel required disabled>/);
assert.match(field, /value="missing" selected>Unavailable channel/);
assert.match(field, /<small>&lt;Help&gt;<\/small>/);
assert.ok(field.includes('&lt;Channel&gt;'));
assert.ok(!field.includes('value="2"'));
assert.ok(!renderChannelSelectField(channels, 'channelId', 'Channel', '', { hook: 'x onfocus="evil"' }).includes('onfocus'));
assert.match(renderChannelSelectField([], 'channelId', 'Channel', 'saved'), /value="saved" selected/);
const fullPermissions = { ViewChannel: true, SendMessages: true, EmbedLinks: true, AttachFiles: true };
const partial = { ...fullPermissions, AttachFiles: false };
const metadataServer = { channelSource: 'bot-api', channels: [
  { id: 'good', name: 'good', type: 0, botPermissions: fullPermissions },
  { id: 'partial', name: 'no-files', type: 0, botPermissions: partial },
  { id: 'unknown', name: 'unknown', type: 0, botPermissions: { ViewChannel: true } },
] };
const destinations = textChannels(metadataServer);
const hints = renderChannelOptions(destinations, 'partial', { permissions: CHANNEL_PERMISSIONS.attachmentEmbed });
assert.match(hints, /value="partial" selected[^>]*>#no-files — Missing bot permissions: Attach Files/);
assert.match(hints, /value="unknown" [^>]*>#unknown — Bot permissions unknown/);
assert.match(hints, /value="good" [^>]*>#good<\/option>/);
assert.doesNotMatch(renderChannelOptions(destinations, 'partial', { permissions: CHANNEL_PERMISSIONS.text }), /Missing bot permissions/);
assert.equal(channelPermissionHint(partial, CHANNEL_PERMISSIONS.embed), '');
assert.equal(channelPermissionHint(partial, CHANNEL_PERMISSIONS.card), 'Missing bot permissions: Attach Files');
assert.equal(channelPermissionHint(null, CHANNEL_PERMISSIONS.embed), 'Bot permissions unknown');
assert.equal(normalizeBotPermissions({ ...fullPermissions, AttachFiles: 'true' }), null);
assert.deepEqual(normalizeBotPermissions({ ...fullPermissions, extra: 'private' }), fullPermissions);
assert.deepEqual(welcomeChannelPermissions('Text only'), CHANNEL_PERMISSIONS.text);
assert.deepEqual(welcomeChannelPermissions('Custom Card (Modern)'), CHANNEL_PERMISSIONS.card);
const option = { value: 'partial', selected: true, dataset: { channelLabel: '#no-files', channelHint: '', botPermissions: JSON.stringify(partial) }, textContent: '#no-files' };
updateChannelOptionPermissions({ options: [option] }, CHANNEL_PERMISSIONS.card);
assert.equal(option.textContent, '#no-files — Missing bot permissions: Attach Files');
assert.equal(option.value, 'partial');
assert.equal(option.selected, true);
updateChannelOptionPermissions({ options: [option] }, CHANNEL_PERMISSIONS.text);
assert.equal(option.textContent, '#no-files');
assert.match(channelSelectField(metadataServer, 'channelId', 'Channel', 'partial', 'general', CHANNEL_PERMISSIONS.card), /data-channel-permission-feedback/);
assert.doesNotMatch(channelSelectField({ ...metadataServer, demo: true }, 'channelId', 'Channel', 'partial', 'general', CHANNEL_PERMISSIONS.card), /Missing bot permissions|data-channel-permission-feedback/);
assert.match(channelSelectField({ channels: [], channelSource: 'bot-api' }, 'channelId', 'Channel', 'saved'), /<option value=""\s*>Select channel<\/option>.*value="saved" selected/);
console.log('Shared channel option and delivery permission hint tests passed');

// The directory coalesces manual refreshes per guild, rejects mismatches,
// keeps last-known-good data on errors, and overlays older tab payloads.
let resolveA;
let loads = 0;
const directory = createChannelDirectory(id => {
  loads++;
  if (id === 'a') return new Promise(resolve => { resolveA = resolve; });
  return { ok: true, guildId: id, source: 'discord-api', channels: [{ id: 'b-1', name: 'other', type: 0, botPermissions: fullPermissions }] };
});
const a = directory.refresh('a');
assert.equal(directory.refresh('a'), a);
assert.equal(directory.isPending('a'), true);
await directory.refresh('b');
assert.equal(loads, 2);
assert.equal(directory.read('b').channels[0].botPermissions, null);
resolveA({ ok: true, guildId: 'a', source: 'bot-api', channels: [{ id: 'a-1', name: 'new', type: 0, botPermissions: partial }] });
const snapshot = await a;
assert.equal(directory.isPending('a'), false);
assert.equal(directory.apply('a', { channels: [], channelSource: null }).channels[0].id, 'a-1');
assert.deepEqual(snapshot.channels[0].botPermissions, partial);
const bad = directory.refresh('a');
await Promise.resolve();
resolveA({ ok: true, guildId: 'b', source: 'bot-api', channels: [] });
await assert.rejects(bad, /Invalid channel response/);
assert.equal(directory.read('a'), snapshot);
assert.equal(directory.read('b').channels[0].id, 'b-1');
assert.match(channelRefreshMessage(directory.read('b')), /unknown/);
assert.match(channelRefreshMessage({ channels: [] }), /No text channels/);
assert.equal(hasChannelRefresh('welcome'), true);
assert.equal(hasChannelRefresh('music-voice'), false);
assert.match(renderChannelOptions([{ id: '123456789012345679', name: '123456789012345678' }], '123456789012345678', { matchName: true }), /value="123456789012345678" selected>Unavailable/);
console.log('Channel directory refresh lifecycle tests passed');
