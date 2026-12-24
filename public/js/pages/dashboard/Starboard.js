import { cardHeader, editorPair, statusBadge, infoRow } from '../../components/dashboardCards.js';
import { configurationStatusRow } from '../../components/configurationStatus.js';
import { CHANNEL_PERMISSIONS } from '../../components/channelPermissions.js';
import { switchField, textChannels, renderChannelSelectField } from '../../components/forms.js';
import { escapeHtml as esc } from '../../utils.js';

export function normalizeStarboardSettings(input = {}) {
  return {
    enabled: Boolean(input.enabled),
    channelId: input.channelId ? String(input.channelId) : '',
    threshold: Math.min(50, Math.max(1, Math.round(Number(input.threshold) || 3))),
    emoji: String(input.emoji || '⭐').trim().slice(0, 64) || '⭐',
  };
}

export const starboardChannels = channels => textChannels({ channels }, { sort: false, includeAnnouncements: false });

// The bot stores custom emoji names and compares them to reaction.emoji.name.
export function starboardEmoji(value) {
  const raw = String(value || '⭐');
  return raw.match(/^<a?:([A-Za-z0-9_]{2,32}):\d{15,25}>$/)?.[1] || raw;
}

export function renderStarboardPreview(settings, channels) {
  const channel = starboardChannels(channels).find(item => item.id === settings.channelId);
  const channelName = channel ? '#' + channel.name : settings.channelId ? 'Unavailable channel (' + settings.channelId + ')' : 'Not selected';
  const enabled = settings.enabled && Boolean(channel);
  const detail = !settings.enabled ? 'Starboard is turned off.' : !channel ? 'Select an available text channel.' : 'Channel permissions are not tested here.';
  return `<article class="dash-card dash-editor-preview starboard-preview-card">
    ${cardHeader('', 'Starboard post preview', 'An example message at the configured reaction threshold.')}
    <div class="dash-config-destination">${infoRow('Post destination', channelName)}</div>
    ${configurationStatusRow('Posting configuration', enabled, { key: 'starboardPosting', detail })}
    <div class="starboard-preview-embed">
      <div class="starboard-preview-title"><strong>${esc(starboardEmoji(settings.emoji))} Starboard</strong></div>
      <p>That one message everyone decided deserved a place here.</p>
      <div class="starboard-preview-meta">
        <span>Author<strong>@member</strong></span>
        <span>Source<strong class="starboard-preview-link">Jump to message</strong></span>
        <span>Stars<strong>${esc(settings.threshold)}</strong></span>
      </div>
      <small>Example embed · count may be higher when posted</small>
    </div>
  </article>`;
}

export function renderStarboardPage(guildId, data, settings) {
  const channels = starboardChannels(data.channels);
  const disabled = settings.enabled ? '' : 'disabled';
  const settingsCard = `<form class="dash-card dash-form-card" data-starboard-form>
    ${cardHeader('', 'Starboard settings', 'Repost messages that reach a reaction threshold into a dedicated channel.', statusBadge(settings.enabled))}
    ${switchField('enabled', settings.enabled, 'Enable Starboard', 'Watch reactions and repost qualifying messages.')}
    <hr>
    ${renderChannelSelectField(channels, 'channelId', 'Starboard Channel', settings.channelId, { placeholder: 'Choose a channel', disabled: !settings.enabled, description: 'Only Discord text channels can be used.', permissions: data.demo ? null : CHANNEL_PERMISSIONS.embed, includeAnnouncements: false, sort: false })}
    <div class="dash-editor-fields">
    <label class="dash-field"><span>Reaction Emoji</span><input name="emoji" value="${esc(settings.emoji)}" maxlength="64" autocomplete="off" inputmode="text" ${disabled}><small>Unicode emoji or a custom Discord emoji name. Pasted custom emoji markup is saved as its name.</small></label>
    <label class="dash-field"><span>Reaction Threshold</span><input name="threshold" type="number" min="1" max="50" step="1" value="${esc(settings.threshold)}" ${disabled}><small>Matching reactions required to repost.</small></label>
    </div>
    <div class="dash-note" data-starboard-disabled-note ${settings.enabled ? 'hidden' : ''}><strong>Starboard is off</strong><span>Enable Starboard to edit and save its channel, emoji and threshold.</span></div>
    <small class="preview-note">Each source message is reposted at most once.</small>
  </form>`;
  return `<section class="dash-feature-editor" data-starboard-page data-guild-id="${esc(guildId)}">
    ${editorPair(settingsCard, `<div data-starboard-preview>${renderStarboardPreview(settings, data.channels)}</div>`)}
  </section>`;
}
