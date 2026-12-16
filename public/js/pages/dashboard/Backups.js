import { switchField, textChannels, renderChannelSelectField } from '../../components/forms.js';
import { cardHeader, headingCopy, statusBadge } from '../../components/dashboardCards.js';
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
export function renderBackupStatus(settings, channels) {
  const channel = channels.find((item) => String(item.id) === String(settings.channelId));
  const channelName = channel?.name ? `#${String(channel.name).replace(/^#\s*/, '')}` : 'Not configured';
  return `<article class="dash-card backup-status-card">
    <span>Backup Status</span>
    <div class="backup-status-head"><div>${headingCopy('', settings.enabled ? 'Scheduled backups active' : 'Scheduled backups paused', 'Meowz exports the PostgreSQL tables into a JSON backup file and sends it to Discord.', { feature: true })}</div>${statusBadge(settings.enabled)}</div>
    <div class="backup-timeline">
      <div><small>Destination</small><strong>${esc(channelName)}</strong></div>
      <div><small>Last backup</small><strong>${esc(formatDate(settings.lastSentAt))}</strong><span>${settings.lastSentAt ? esc(relativeDate(settings.lastSentAt)) : 'No backup has been sent yet.'}</span></div>
      <div><small>Next scheduled</small><strong>${settings.enabled ? esc(formatDate(settings.nextDueAt, 'Due now')) : 'Paused'}</strong><span>${settings.enabled ? esc(relativeDate(settings.nextDueAt)) : 'Enable scheduled backups to resume.'}</span></div>
      <div><small>Schedule</small><strong>Every ${esc(settings.intervalDays)} days</strong><span>The scheduler checks hourly.</span></div>
    </div>
    <button type="button" class="dash-save-btn backup-run-button" data-run-backup ${settings.channelId ? '' : 'disabled'}>Run Backup Now</button>
    <small class="preview-note">Manual backups update the last-backup time and restart the weekly schedule.</small>
  </article>`;
}

export function renderBackupsPage(guildId, data, settings, { demo = false } = {}) {
  return `<section class="dash-designer backups-layout" data-backups-page data-guild-id="${esc(guildId)}">
    ${demo ? '<div class="dash-note demo-note"><strong>Demo Mode</strong><span>This is fake backup data. Demo mode never creates or sends database exports.</span></div>' : ''}
    <form class="dash-card dash-form-card" data-backups-form>
      ${cardHeader("Database Backups", "Weekly backup delivery", "Keep a recent export of Meowz database tables in a private Discord channel.", statusBadge(settings.enabled))}
      ${switchField('enabled', settings.enabled, 'Enable scheduled backups', 'Send a new backup when the previous one is at least seven days old.')}
      <hr>
      ${renderChannelSelectField(textChannels({ channels: data.channels }, { includeAnnouncements: false, sort: false }), 'channelId', 'Backup Channel', settings.channelId, { placeholder: 'Choose a channel', description: 'Use a private text channel that Meowz can view and send files in.' })}
      <div class="dash-note"><strong>What gets backed up?</strong><span>The bot exports its PostgreSQL tables to JSON. Backups are sent only to the channel selected above.</span></div>
      <div class="dash-note backup-security-note"><strong>Keep this channel private</strong><span>Database exports can contain server configuration and bot data. Restrict channel access to trusted administrators.</span></div>
    </form>
    <div class="dash-section-stack dash-sticky-column" data-backups-status>${renderBackupStatus(settings, data.channels)}</div>
  </section>`;
}
