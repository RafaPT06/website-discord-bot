import { cardHeader } from './dashboardCards.js';
import { escapeHtml } from '../utils.js';
import { renderSystemDestinationEditor, mountSystemDestinationEditor } from './systemDestinationEditor.js';

const PERMISSIONS = [
  ['ViewChannel', 'View Channels'],
  ['SendMessages', 'Send Messages'],
  ['EmbedLinks', 'Embed Links'],
  ['AttachFiles', 'Attach Files'],
  ['ManageChannels', 'Manage Channels'],
];
const DESTINATIONS = [
  ['deploy', 'Deploy notifications'],
  ['roblox', 'Roblox alerts'],
  ['errors', 'Error alerts'],
  ['feed', 'Bot feed'],
];
const STATUS = {
  enabled: 'Enabled', disabled: 'Disabled', review: 'Missing',
  not_configured: 'Not configured', unavailable: 'Unavailable',
  granted: 'Granted',
};

function diagnosticRow({ key, label, status, detail = '' }) {
  const visual = status === 'granted' ? 'enabled' : status;
  return `<div class="dash-setup-row" data-panel-row="${escapeHtml(key)}">
    <div class="dash-setup-copy"><strong>${escapeHtml(label)}</strong>${detail ? `<small>${escapeHtml(detail)}</small>` : ''}</div>
    <span class="dash-setup-status is-${escapeHtml(visual)}" data-panel-state="${escapeHtml(status)}">${escapeHtml(STATUS[status])}</span>
  </div>`;
}

export function normalizePanelDiagnostics(server, data) {
  if (data?.ok !== true || String(data.guildId) !== String(server.id) || Boolean(data.demo) !== Boolean(server.demo)) {
    throw new Error('Invalid diagnostics response.');
  }
  const permissions = PERMISSIONS.map(([key, label]) => {
    const granted = (Array.isArray(data.permissions) ? data.permissions : []).find(item => item?.key === key)?.granted;
    return { key, label, status: granted === true ? 'granted' : granted === false ? 'review' : 'unavailable' };
  });
  const destinations = DESTINATIONS.map(([key, label]) => {
    const item = (Array.isArray(data.destinations) ? data.destinations : []).find(row => row?.key === key);
    const state = item?.state;
    if (state === 'not_configured') return { key, label, status: state };
    if (!['enabled', 'disabled'].includes(state) || !item.channelId) return { key, label, status: 'unavailable' };
    const channel = (Array.isArray(server.channels) ? server.channels : []).find(row => String(row?.id) === String(item.channelId));
    const details = [channel?.name ? '#' + channel.name : 'Saved channel ID: ' + item.channelId];
    if (key === 'feed' && [1, 2, 3].includes(item.level)) details.push('Level ' + item.level);
    return { key, label, status: state, detail: details.join(' · '), channelId: String(item.channelId), ...(key === 'feed' && [1, 2, 3].includes(item.level) ? { level: item.level } : {}) };
  });
  return { permissions, destinations, commandCount: Number.isInteger(data.commandCount) && data.commandCount >= 0 ? data.commandCount : null };
}

export function renderPanelDiagnosticsCard(server) {
  return `<article class="dash-card dash-panel-diagnostics" data-panel-diagnostics>
    ${cardHeader('', 'Bot diagnostics', 'Check the same server-level permissions and system channels shown in Discord’s /panel.')}
    <div class="dash-setup-actions"><button type="button" class="dash-secondary-btn" data-run-panel-diagnostics>Run diagnostics</button><span data-panel-summary role="status">${server.demo ? 'Demo data' : ''}</span></div>
    <div data-panel-results aria-busy="false"></div>
    <small class="preview-note">Checks saved destinations and server-level permissions, not delivery, channel overrides or your own permissions. ${server.demo ? 'Demo results are simulated.' : ''}</small>
  </article>`;
}

export function renderPanelDiagnosticsResults(model, server) {
  return `<div class="dash-grid two"><section><h3>Bot permissions</h3>${model.permissions.map(diagnosticRow).join('')}</section>
    <section><h3>Saved system destinations</h3>${model.destinations.map(diagnosticRow).join('')}</section></div>
    <small class="preview-note">Commands loaded: ${model.commandCount ?? 'Unavailable'}</small>
    ${server ? renderSystemDestinationEditor(server, model.destinations) : ''}`;
}

export function mountPanelDiagnostics(root, server, loadDiagnostics) {
  if (!root || root.dataset.panelMounted) return;
  root.dataset.panelMounted = 'true';
  const button = root.querySelector('[data-run-panel-diagnostics]');
  const summary = root.querySelector('[data-panel-summary]');
  const results = root.querySelector('[data-panel-results]');
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    results.setAttribute('aria-busy', 'true');
    results.innerHTML = '';
    summary.textContent = 'Checking bot diagnostics…';
    try {
      const model = normalizePanelDiagnostics(server, await loadDiagnostics(server.id));
      if (!root.isConnected) return;
      results.innerHTML = renderPanelDiagnosticsResults(model, server);
      mountSystemDestinationEditor(results, server, { normalize: normalizePanelDiagnostics, renderDiagnosticRow: diagnosticRow, refreshButton: button, onSaved: () => { summary.textContent = 'Settings updated · Run again to refresh checks'; } });
      const review = [...model.permissions, ...model.destinations].filter(row => ['review', 'not_configured'].includes(row.status)).length;
      const unavailable = [...model.permissions, ...model.destinations].filter(row => row.status === 'unavailable').length + (model.commandCount === null ? 1 : 0);
      summary.textContent = [server.demo ? 'Demo results' : 'Diagnostics checked', review ? review + ' to review' : unavailable ? 'Check incomplete' : 'No issues identified', unavailable ? unavailable + ' unavailable' : ''].filter(Boolean).join(' · ');
    } catch {
      if (!root.isConnected) return;
      summary.textContent = 'Diagnostics unavailable. Try again.';
    } finally {
      if (root.isConnected) {
        results.setAttribute('aria-busy', 'false');
        button.textContent = 'Run again';
        button.disabled = false;
      }
    }
  });
}
