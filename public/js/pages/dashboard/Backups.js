import { CHANNEL_PERMISSIONS } from '../../components/channelPermissions.js';
import { switchField, textChannels, renderChannelSelectField } from '../../components/forms.js';
import { cardHeader, editorPair, statusBadge } from '../../components/dashboardCards.js';
import { escapeHtml as esc } from '../../utils.js';

function formatDate(value, fallback = 'Not yet') {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function relativeDate(value) {
  if (!value) return 'Not scheduled';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not scheduled';
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const units = [
    ['day', 86400000],
    ['hour', 3600000],
    ['minute', 60000],
  ];
  for (const [unit, size] of units) {
    if (abs >= size || unit === 'minute') {
      const amount = Math.round(diff / size);
      return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(amount, unit);
    }
  }
  return 'soon';
}

/** Render the schedule and destination independently of the editor form. */
function scheduleRow(label, value, detail = '') {
  return `<div><dt>${esc(label)}</dt><dd><strong>${esc(value)}</strong>${detail ? `<small>${esc(detail)}</small>` : ''}</dd></div>`;
}

export function renderBackupStatus(settings, channels, { demo = false, dirty = false } = {}) {
  const channel = channels.find((item) => String(item.id) === String(settings.channelId));
  const channelName = channel?.name ? `#${String(channel.name).replace(/^#\s*/, '')}` : settings.channelId ? 'Unavailable channel' : 'Not configured';
  const next = dirty ? 'Save changes to update' : !settings.enabled ? 'Paused' : !settings.channelId ? 'Not configured' : formatDate(settings.nextDueAt, 'Due now');
  const nextDetail = dirty || !settings.enabled || !settings.channelId || !settings.nextDueAt ? '' : relativeDate(settings.nextDueAt);
  return `<article class="dash-card dash-editor-preview backup-status-card">
    ${cardHeader('', 'Backup schedule', dirty ? 'Unsaved configuration. The saved schedule has not changed.' : settings.enabled ? 'Scheduled backups active' : 'Scheduled backups paused')}
    <dl class="backup-timeline">
      ${scheduleRow('Destination', channelName)}
      ${scheduleRow('Last backup', formatDate(settings.lastSentAt), settings.lastSentAt ? relativeDate(settings.lastSentAt) : 'No backup has been sent yet.')}
      ${scheduleRow('Next scheduled', next, nextDetail)}
      ${scheduleRow('Frequency', `Every ${settings.intervalDays} days`, 'Checked hourly.')}
    </dl>
    <button type="button" class="dash-save-btn backup-run-button" data-run-backup${demo || !settings.channelId ? ' disabled' : ''}>${dirty && !demo ? 'Save & run backup' : 'Run Backup Now'}</button>
    <small class="preview-note">${demo ? 'Demo Mode: database exports are disabled.' : 'Manual backups restart the schedule. Unsaved backup settings are saved first.'}</small>
  </article>`;
}

export function renderBackupsPage(guildId, data, settings, { demo = false, dirty = false } = {}) {
  const form = `<form class="dash-card dash-form-card" data-backups-form>
      ${cardHeader("", "Database backups", "Automatically deliver a weekly JSON database export to Discord.", statusBadge(settings.enabled))}
      ${switchField('enabled', settings.enabled, 'Enable scheduled backups', 'Send a new backup when the previous one is at least seven days old.')}
      <hr>
      ${renderChannelSelectField(textChannels({ channels: data.channels }, { includeAnnouncements: false, sort: false }), 'channelId', 'Backup Channel', settings.channelId, { placeholder: 'Choose a channel', description: 'Meowz must be able to view this channel and send files.', permissions: demo ? null : CHANNEL_PERMISSIONS.card, includeAnnouncements: false, sort: false })}
      <div class="dash-note dash-note-warning backup-security-note"><strong>Keep this channel private</strong><span>Exports contain PostgreSQL table data, including server configuration and bot data. Restrict access to trusted administrators.</span></div>
    </form>`;
  return `<section class="dash-feature-editor backups-layout" data-backups-page data-guild-id="${esc(guildId)}">
    ${editorPair(form, `<div data-backups-status>${renderBackupStatus(settings, data.channels, { demo, dirty })}</div>`)}
  </section>`;
}
