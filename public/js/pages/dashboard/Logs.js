import { cardHeader, editorPair, infoRow, statusBadge } from '../../components/dashboardCards.js';
import { configuredChannelLabel, configurationStatusRow } from '../../components/configurationStatus.js';
import { escapeHtml } from '../../utils.js';
import { switchField, switchGroup, channelSelectField, saveBtn } from '../../components/forms.js';
import { CHANNEL_PERMISSIONS } from '../../components/channelPermissions.js';
import { renderPanelActivityCard } from '../../components/panelActivity.js';

const LOG_EVENTS = [
  { key: 'messageEvents', alias: 'messages', title: 'Message Logs', label: 'Message logs', description: 'Track message edits and deletions.' },
  { key: 'memberEvents', alias: 'members', title: 'Member Logs', label: 'Member logs', description: 'Track joins and leaves.' },
  { key: 'moderationEvents', alias: 'moderation', title: 'Moderation Logs', label: 'Moderation logs', description: 'Track warnings, bans and automod actions.' },
  { key: 'voiceEvents', alias: 'voice', title: 'Voice Logs', label: 'Voice logs', description: 'Track voice channel joins and leaves.' },
];

export function logStatus(label, enabled, options = {}) {
  return configurationStatusRow(label, enabled, { ...options, log: true });
}

export function renderLogsStatus(server, settings) {
  const channel = settings.channelId ?? settings.channel;
  const enabled = Boolean(settings.enabled);
  const channelSet = Boolean(String(channel ?? '').trim());
  const rows = LOG_EVENTS.map(event => {
    const selected = Boolean(settings[event.key] ?? settings[event.alias]);
    const detail = selected && !enabled ? 'Selected; logging is off.' : selected && !channelSet ? 'Selected; no log channel.' : '';
    return logStatus(event.title, enabled && channelSet && selected, { key: event.key, detail });
  }).join('');
  return `<div class="dash-config-destination">${infoRow('Log destination', configuredChannelLabel(server, channel))}</div>
    <div class="dash-config-status-grid dash-log-status-grid">${rows}</div>`;
}

/** Logs settings and their effective configured state. */
export function renderLogsPage(server, s, { simulationPanel }) {
  const settings = `<article class="dash-card dash-form-card">
    ${cardHeader('', 'Logging settings', 'Choose the events Meowz sends to the configured channel.', statusBadge(s.enabled))}
    ${switchField('enabled', s.enabled, 'Enable logs', 'Send selected events to a log channel.')}<hr/>
    ${channelSelectField(server, 'channelId', 'Log channel', s.channelId ?? s.channel, 'logs', CHANNEL_PERMISSIONS.embed)}
    ${switchGroup('Log events', LOG_EVENTS.map(event => switchField(event.key, s[event.key] ?? s[event.alias], event.label, event.description)))}
    ${saveBtn()}
  </article>`;
  const status = `<article class="dash-card dash-editor-preview">
    ${cardHeader('', 'Logging status', 'Based on the current settings. Delivery and channel permissions are not tested.')}
    <div data-logs-status aria-live="polite">${renderLogsStatus(server, s)}</div>
  </article>`;
  return `<form class="dash-feature-editor" data-settings-form="logs" data-guild-id="${escapeHtml(server.id)}">
    ${editorPair(settings, status)}
    ${simulationPanel('Send log examples', 'Send safe sample embeds for each saved log category.', [{ event: 'log-member', label: 'Member Join' }, { event: 'log-message', label: 'Message Delete' }, { event: 'log-moderation', label: 'Moderation' }, { event: 'log-voice', label: 'Voice Activity' }])}
  </form>
  ${renderPanelActivityCard(server)}`;
}
