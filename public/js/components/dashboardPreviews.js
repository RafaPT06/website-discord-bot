import { renderBrandImage } from './brand.js';
import { escapeHtml, formatNumber } from '../utils.js';
import { DEMO_LEVELING } from '../demoData.js';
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
      ${renderBrandImage('bot-avatar')}
      <div>
        <div class="msg-head"><strong>Meowz</strong><em>APP</em><small>${selectedChannelName(server, settings[`${kind}ChannelId`], joining ? 'welcome' : 'bye')}</small></div>
        <p data-preview-message>${escapeHtml(message)}</p>
        ${card}
      </div>
    </div>
  </article>`;
}

export function livePreviewShell(kind, alt, label = 'Generating preview…') {
  return `<div class="dash-live-preview is-loading" data-live-preview="${escapeHtml(kind)}"><img alt="${escapeHtml(alt)}" loading="lazy" hidden /><div class="dash-live-preview-state" role="status"><strong>${escapeHtml(label)}</strong><span>Updates live while you edit.</span></div></div>`;
}

function previewContext(server, identity) {
  const name = String(server?.name || '').trim() || 'PERSONAL';
  return {
    guildId: String(server?.id || ''),
    serverName: name,
    guildName: name,
    userName: identity.userName,
    userId: identity.userId || null,
    avatarUrl: identity.avatarUrl || null,
    demo: Boolean(identity.demo),
  };
}

export function buildWelcomePreviewPayload(server, settings, kind, identity) {
  const message = kind === 'goodbye' ? 'GOODBYE\n{user}' : 'WELCOME\n{user}';
  return {
    ...previewContext(server, identity),
    kind,
    memberCount: Number(server?.memberCount ?? 11),
    showMember: settings.showMember !== false,
    showAvatar: settings.showAvatar !== false,
    message,
    messageTemplate: message,
  };
}

export function levelPreviewStats(settings = {}, { demo = false } = {}) {
  if (demo) {
    const progress = Math.min(100, Math.round((DEMO_LEVELING.xp / DEMO_LEVELING.nextLevelXp) * 100));
    return {
      level: DEMO_LEVELING.level,
      nextLevel: DEMO_LEVELING.level + 1,
      currentXp: DEMO_LEVELING.xp,
      requiredXp: DEMO_LEVELING.nextLevelXp,
      totalXp: DEMO_LEVELING.xp + 10600,
      progress,
    };
  }
  const inputXp = Number(settings.xpPerMessage || settings.xp || 15);
  const xpPerMessage = Number.isFinite(inputXp) ? Math.max(1, inputXp) : 15;
  const level = 10;
  const requiredXp = 999;
  const currentXp = Math.min(requiredXp - 1, Math.max(30, xpPerMessage * 32));
  return {
    level,
    nextLevel: level + 1,
    currentXp,
    requiredXp,
    totalXp: currentXp + 10240,
    progress: Math.min(100, Math.round((currentXp / requiredXp) * 100)),
  };
}

export function renderLevelPreviewMeta(stats) {
  return `<strong>Level ${escapeHtml(formatNumber(stats.level))} → ${escapeHtml(formatNumber(stats.nextLevel))}</strong><span>${escapeHtml(formatNumber(stats.currentXp))} / ${escapeHtml(formatNumber(stats.requiredXp))} XP · ${escapeHtml(stats.progress)}% progress</span>`;
}

export function buildLevelPreviewPayload(server, stats, identity) {
  return { ...previewContext(server, identity), ...stats, neededXp: stats.requiredXp };
}
