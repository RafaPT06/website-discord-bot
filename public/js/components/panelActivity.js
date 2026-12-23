import { cardHeader } from './dashboardCards.js';
import { escapeHtml, formatNumber } from '../utils.js';
import { getPanelActivity } from '../api.js';

const EVENT_LABELS = Object.freeze({
  deploy_channel_changed: 'Deploy channel changed',
  roblox_channel_changed: 'Roblox alert channel changed',
  error_channel_changed: 'Error alert channel changed',
  feed_channel_changed: 'Feed channel changed',
  feed_level_changed: 'Feed level changed',
  setup: 'System channels configured',
  setup_wizard: 'System channels configured',
  deploy_test: 'Deploy test sent',
  feed_test: 'Feed test sent',
  logs_clear: 'Panel logs cleared',
  error: 'Panel action failed',
});
const labelCommand = value => typeof value === 'string' && /^[a-z0-9_-]{1,32}$/.test(value) ? '/' + value : null;
const validCount = value => Number.isSafeInteger(value) && value >= 0;
const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const timeLabel = value => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

function select(rows, max, convert) {
  return Array.isArray(rows) ? rows.slice(0, max).map(convert).filter(Boolean) : null;
}

export function normalizePanelActivity(server, data) {
  if (data?.ok !== true || String(data.guildId) !== String(server.id) || Boolean(data.demo) !== Boolean(server.demo)) {
    throw new Error('Invalid activity response.');
  }
  return {
    topCommands: select(data.topCommands, 10, row => labelCommand(row?.command) && validCount(row.uses) && validCount(row.failures) && row.failures <= row.uses
      ? { label: labelCommand(row.command), detail: row.failures ? `${formatNumber(row.failures)} failed` : 'No failures recorded', value: formatNumber(row.uses) + ' uses' } : null),
    slowCommands: select(data.slowCommands, 8, row => labelCommand(row?.command) && validCount(row.avgMs) && validCount(row.maxMs) && validCount(row.samples) && row.avgMs <= row.maxMs
      ? { label: labelCommand(row.command), detail: `Max ${formatNumber(row.maxMs)} ms · ${formatNumber(row.samples)} samples`, value: formatNumber(row.avgMs) + ' ms avg' } : null),
    recentErrors: select(data.recentErrors, 5, row => labelCommand(row?.command) && validTime(row.createdAt)
      ? { label: labelCommand(row.command), detail: timeLabel(row.createdAt), value: 'Failed' } : null),
    events: select(data.events, 12, row => Object.hasOwn(EVENT_LABELS, row?.kind) && validTime(row.createdAt)
      ? { label: EVENT_LABELS[row.kind], detail: timeLabel(row.createdAt), value: row.kind === 'error' ? 'Failed' : '' } : null),
  };
}

function activityGroup(title, rows, key, empty) {
  const content = rows === null ? '<p class="preview-note">Unavailable. Try refreshing.</p>' : !rows.length
    ? `<p class="preview-note">${escapeHtml(empty)}</p>`
    : rows.map(row => `<div class="dash-setup-row" data-activity-row="${escapeHtml(key)}">
      <div class="dash-setup-copy"><strong>${escapeHtml(row.label)}</strong><small>${escapeHtml(row.detail)}</small></div>
      ${row.value ? `<strong>${escapeHtml(row.value)}</strong>` : ''}
    </div>`).join('');
  return `<section data-activity-group="${escapeHtml(key)}"><h3>${escapeHtml(title)}</h3>${content}</section>`;
}

export function renderPanelActivityCard(server) {
  return `<article class="dash-card dash-panel-activity" data-panel-activity>
    ${cardHeader('', 'Bot activity', 'Review the same recorded server command usage and safe control-panel events as Discord’s /panel.')}
    <div class="dash-setup-actions"><button type="button" class="dash-secondary-btn" data-load-panel-activity>Load activity</button><span data-activity-summary role="status">${server.demo ? 'Demo data' : ''}</span></div>
    <div data-activity-results aria-busy="false"></div>
    <small class="preview-note">Usage reflects retained records, excluding owner and restricted commands. Individual user rankings and raw messages are not shown. ${server.demo ? 'Demo results are simulated.' : ''}</small>
  </article>`;
}

export function renderPanelActivityResults(model) {
  return `<div class="dash-grid two">
    ${activityGroup('Most used commands', model.topCommands, 'commands', 'No command usage recorded yet.')}
    ${activityGroup('Slowest commands', model.slowCommands, 'latency', 'No response-time samples yet.')}
    ${activityGroup('Recent command failures', model.recentErrors, 'failures', 'No command failures recorded.')}
    ${activityGroup('Recent panel events', model.events, 'events', 'No panel events recorded yet.')}
  </div>`;
}

export function mountPanelActivity(root, server, loadActivity = getPanelActivity) {
  if (!root || root.dataset.activityMounted) return;
  root.dataset.activityMounted = 'true';
  const button = root.querySelector('[data-load-panel-activity]');
  const summary = root.querySelector('[data-activity-summary]');
  const results = root.querySelector('[data-activity-results]');
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    results.setAttribute('aria-busy', 'true');
    results.innerHTML = '';
    summary.textContent = 'Loading activity…';
    try {
      const model = normalizePanelActivity(server, await loadActivity(server.id));
      if (!root.isConnected) return;
      results.innerHTML = renderPanelActivityResults(model);
      const unavailable = Object.values(model).filter(rows => rows === null).length;
      summary.textContent = [server.demo ? 'Demo results' : 'Activity loaded', unavailable ? `${unavailable} section(s) unavailable` : ''].filter(Boolean).join(' · ');
    } catch {
      if (!root.isConnected) return;
      summary.textContent = 'Activity unavailable. Try again.';
    } finally {
      if (root.isConnected) {
        results.setAttribute('aria-busy', 'false');
        button.textContent = 'Refresh activity';
        button.disabled = false;
      }
    }
  });
}
