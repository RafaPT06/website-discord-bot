import { getDashboardChannels } from '../api.js';
import { normalizeBotPermissions } from './channelPermissions.js';
import { refreshChannelSelectFields, textChannels } from './forms.js';

// Manual refreshes are shared per guild, not per page. Older full-server
// responses and cached tab payloads must not undo the user's newer snapshot.
export function createChannelDirectory(load) {
  const snapshots = new Map(), pending = new Map();
  function read(guildId) { return snapshots.get(String(guildId)) || null; }
  function refresh(guildId) {
    const id = String(guildId);
    if (pending.has(id)) return pending.get(id);
    const request = Promise.resolve().then(() => load(id)).then(data => {
      if (data?.ok !== true || String(data.guildId) !== id ||
          !Array.isArray(data.channels) || !['bot-api', 'discord-api'].includes(data.source)) {
        throw new Error('Invalid channel response.');
      }
      const channels = data.channels.map(channel => {
        if (!channel || typeof channel.id !== 'string' || typeof channel.name !== 'string') throw new Error('Invalid channel response.');
        return { ...channel, botPermissions: data.source === 'bot-api' ? normalizeBotPermissions(channel.botPermissions) : null };
      });
      const snapshot = { channels, source: data.source };
      snapshots.delete(id);
      snapshots.set(id, snapshot);
      if (snapshots.size > 64) snapshots.delete(snapshots.keys().next().value);
      return snapshot;
    }).finally(() => pending.delete(id));
    pending.set(id, request);
    return request;
  }
  function apply(guildId, target) {
    const snapshot = read(guildId);
    if (target && snapshot) {
      target.channels = snapshot.channels;
      target.channelSource = snapshot.source;
    }
    return target;
  }
  return { read, refresh, apply, isPending: guildId => pending.has(String(guildId)) };
}

export const dashboardChannels = createChannelDirectory(getDashboardChannels);
export const CHANNELS_REFRESHED = 'dashboard-channels-refreshed';

const sections = new Set(['overview', 'welcome', 'leveling', 'logs', 'moderation', 'starboard', 'backups', 'avatar-tracker']);
export const hasChannelRefresh = section => sections.has(section);

export function channelRefreshMessage(snapshot) {
  const choices = textChannels(snapshot);
  const unknown = choices.filter(channel => !channel.botPermissions).length;
  return choices.length === 0 ? 'Channel list updated. No text channels found.'
    : 'Channel list updated.' + (unknown ? ' Some bot permissions are unknown.' : '');
}

// A page receives one event after all channel pickers have been updated.
// The system editor is an independently mounted child of overview.
export function refreshMountedChannelPickers(host, snapshot) {
  if (!host) return;
  refreshChannelSelectFields(host, snapshot.channels);
  const targets = [host.firstElementChild, ...host.querySelectorAll('[data-system-editor]')];
  for (const target of targets) {
    target?.dispatchEvent(new CustomEvent(CHANNELS_REFRESHED, { detail: snapshot }));
  }
}
