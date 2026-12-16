import { escapeHtml } from '../utils.js';
import { textChannels, normalizeChannelValue } from './forms.js';
import { cardHeader } from './dashboardCards.js';

export function simulationPanel(title, description, events = []) {
  const buttons = events.map(({ event, label, primary = false }) => `<button type="button" class="${primary ? 'dash-save-btn' : 'dash-secondary-btn'} dash-simulation-btn" data-simulation-event="${escapeHtml(event)}">${escapeHtml(label)}</button>`).join('');
  return `<article class="dash-card dash-simulation-card" data-simulation-panel><span>Simulation</span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p><div class="dash-simulation-actions">${buttons}</div><div class="dash-simulation-result" data-simulation-result hidden aria-live="polite"></div><small class="preview-note">Discord simulations use the last saved settings and never grant XP, roles, warnings or punishments.</small></article>`;
}

function renderTemplate(template, server, previewName) {
  const variables = { '{user}': previewName, '{server}': server.name, '{memberCount}': String(server.memberCount ?? 11) };
  return String(template || '').replace(/\{(?:user|server|memberCount)\}/g, variable => variables[variable]);
}

function selectedChannelName(server, channelId, fallback) {
  const channels = textChannels(server);
  const found = channels.find(channel => channel.id === String(channelId) || normalizeChannelValue(channel.name) === normalizeChannelValue(channelId));
  return `#${escapeHtml((found?.name || fallback || 'channel').replace(/^#\s*/, ''))}`;
}

/** Each message has an independent preview, using the same sample identity as the PNG. */
export function welcomePreview(server, settings, kind, { livePreviewShell, previewName = 'Rafa' }) {
  const joining = kind === 'welcome';
  const label = joining ? 'Welcome' : 'Goodbye';
  const fallbackMessage = joining ? 'Welcome {user} to {server}!' : 'Goodbye {user}.';
  const message = renderTemplate(settings[`${kind}Message`] || fallbackMessage, server, previewName);
  const card = settings[`${kind}Style`] === 'Text only' ? '' : livePreviewShell(kind, `${label} card preview`);
  return `<article class="dash-card dash-preview dash-editor-preview" data-welcome-preview="${kind}">
    ${cardHeader('', `${label} preview`, 'Updates as you edit, before saving.')}
    <div class="dash-discord-message ${joining ? '' : 'goodbye'}">
      <div class="bot-avatar">M</div>
      <div>
        <div class="msg-head"><strong>Meowz</strong><em>APP</em><small>${selectedChannelName(server, settings[`${kind}ChannelId`], joining ? 'welcome' : 'bye')}</small></div>
        <p data-preview-message>${escapeHtml(message)}</p>
        ${card}
      </div>
    </div>
  </article>`;
}
