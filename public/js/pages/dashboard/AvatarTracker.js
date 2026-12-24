import { cardHeader, countBadge, editorPair, statusBadge } from '../../components/dashboardCards.js';
import { emptyState } from '../../components/feedback.js';
import { CHANNEL_PERMISSIONS } from '../../components/channelPermissions.js';
import { switchField, renderChannelSelectField, textChannels } from '../../components/forms.js';
import { escapeHtml as esc } from '../../utils.js';

export const trackerChannels = data => textChannels(data?.server?.server, { includeAnnouncements: false });
export const trackerValues = tracker => ({ channelId: String(tracker?.channelId || ''), enabled: Boolean(tracker?.enabled) });
export const sameTrackerValues = (a, b) => a.channelId === b.channelId && a.enabled === b.enabled;

export function createTrackerDrafts() {
  const guilds = new Map();
  return {
    forGuild(id) {
      if (!guilds.has(id)) guilds.set(id, { add: { user: '', channelId: '' }, rows: new Map(), busy: false });
      return guilds.get(id);
    },
  };
}

function trackerRow(tracker, channels, draft, demo) {
  const id = String(tracker.userId);
  const original = trackerValues(tracker);
  const current = draft || original;
  const dirty = !sameTrackerValues(original, current);
  const profile = !demo && /^\d{1,20}$/.test(id) ? `<a class="avatar-tracker-profile" href="https://www.roblox.com/users/${esc(id)}/profile" target="_blank" rel="noopener noreferrer">View profile</a>` : '';
  return `<div class="avatar-tracker-row" data-avatar-user="${esc(id)}" data-saved-channel="${esc(original.channelId)}" data-saved-enabled="${original.enabled}">
    <div class="avatar-tracker-identity">
      <div><h3>${esc(tracker.username || 'Roblox user')}</h3><p>Roblox ID: ${esc(id)}${profile ? ' · ' + profile : ''}</p></div>
      ${statusBadge(original.enabled)}
    </div>
    ${renderChannelSelectField(channels, 'channelId', 'Notification channel', current.channelId, { placeholder: 'Choose channel', hook: 'avatar-channel', permissions: demo ? null : CHANNEL_PERMISSIONS.attachmentEmbed, includeAnnouncements: false })}
    ${switchField('enabled', current.enabled, 'Enable tracking', 'Send notifications for avatar changes.')}
    <small data-avatar-dirty ${dirty ? '' : 'hidden'}>Unsaved tracker changes</small>
    <div class="avatar-tracker-actions"><button type="button" class="dash-save-btn" data-avatar-save ${dirty && current.channelId ? '' : 'disabled'}>Save changes</button>
    <button type="button" class="dash-secondary-btn" data-avatar-remove>Remove</button></div>
  </div>`;
}

export function renderAvatarTrackerPage(guildId, data, draft, { demo = false } = {}) {
  const channels = trackerChannels(data);
  const trackers = Array.isArray(data?.trackers?.trackers) ? data.trackers.trackers : [];
  const tracked = trackers.map(tracker => trackerRow(tracker, channels, draft.rows.get(String(tracker.userId)), demo)).join('');
  const add = `<form class="dash-card dash-form-card avatar-tracker-form" data-avatar-add>
    ${cardHeader('', 'Add Roblox user', 'Track avatar changes in a selected Discord text channel. Meowz checks every five minutes.')}
    <label class="dash-field"><span>Roblox user</span><input name="user" required maxlength="150" value="${esc(draft.add.user)}" placeholder="Username, user ID or profile link"></label>
    ${renderChannelSelectField(channels, 'channelId', 'Notification channel', draft.add.channelId, { placeholder: 'Choose channel', required: true, permissions: demo ? null : CHANNEL_PERMISSIONS.attachmentEmbed, includeAnnouncements: false })}
    <div class="dash-note dash-note-warning" data-avatar-no-channels ${channels.length ? 'hidden' : ''}><strong>No text channels available</strong><span>Check the server channels and Meowz permissions, then refresh.</span></div>
    <button class="dash-save-btn" type="submit" ${channels.length ? '' : 'disabled'}>Add tracker</button>
  </form>`;
  const list = `<article class="dash-card avatar-tracker-list">
    ${cardHeader('', 'Tracked users', 'Choose where each user’s avatar changes are announced.', countBadge(trackers.length))}
    <div class="avatar-tracker-list-head"><span>${trackers.filter(t => t.enabled).length} enabled</span><button type="button" class="dash-secondary-btn" data-avatar-refresh>Refresh list</button></div>
    ${tracked || emptyState('No tracked users', 'Add a Roblox user to start receiving avatar change notifications.')}
  </article>`;
  return `<section class="dash-feature-editor avatar-tracker-page" data-avatar-page data-guild-id="${esc(guildId)}">${editorPair(add, list, { companionWide: true })}<div class="dash-note" data-avatar-pending role="status" hidden><strong>Updating Avatar Tracker…</strong><span>Wait for the current request to finish.</span></div></section>`;
}
