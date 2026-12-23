import { getBotStats } from './api.js';
import { startVisibleRefresh } from './components/visibleRefresh.js';
import { BRAND_MARK_URL } from './components/brand.js';
import { formatNumber, setText } from './utils.js';

const statEls = {
  servers: document.querySelector('[data-stat="servers"]'),
  users: document.querySelector('[data-stat="users"]'),
  commands: document.querySelector('[data-stat="commands"]'),
  ping: document.querySelector('[data-stat="ping"]'),
  uptime: document.querySelector('[data-stat="uptime"]'),
  status: document.querySelector('[data-stat="status"]'),
  botName: document.querySelector('[data-bot-name]'),
  botNameHeading: document.querySelector('[data-bot-name-heading]'),
  botNameShort: document.querySelectorAll('[data-bot-name-short]'),
  footerBotName: document.querySelector('[data-footer-bot-name]'),
  botTag: document.querySelector('[data-bot-tag]'),
  avatar: document.querySelector('[data-bot-avatar]'),
  updated: document.querySelector('[data-updated]'),
  statusPill: document.querySelector('[data-status-pill]'),
  inviteLink: document.querySelector('[data-invite-link]'),
  footerYear: document.querySelector('[data-footer-year]'),
};

const STATUS_COPY = Object.freeze({
  online: { label: 'Bot online', value: 'Live' },
  offline: { label: 'Bot offline', value: 'Offline' },
  unavailable: { label: 'Bot status unavailable', value: 'Unavailable' },
});

function setBotStatus(state) {
  const copy = STATUS_COPY[state];
  const pill = statEls.statusPill?.closest('.status-pill');
  if (pill) pill.dataset.statusState = state;
  if (statEls.status) statEls.status.dataset.statusState = state;
  setText(statEls.status, copy.value);
  if (statEls.statusPill?.textContent !== copy.label) setText(statEls.statusPill, copy.label);
}

function statusFromData(data) {
  if (data.online === true || (data.online == null && data.status === 'online')) return 'online';
  if (data.online === false || (data.online == null && data.status === 'offline')) return 'offline';
  return 'unavailable';
}

function setInviteLink(value) {
  const link = statEls.inviteLink;
  if (!link) return;
  let url;
  try { url = new URL(value); } catch { /* Missing or malformed public invite. */ }
  if (url?.protocol === 'https:' && ['discord.com', 'discordapp.com'].includes(url.hostname)
      && /^\/(?:api\/)?oauth2\/authorize\/?$/.test(url.pathname)) {
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.removeAttribute('aria-disabled');
    link.removeAttribute('title');
    return;
  }
  link.removeAttribute('href');
  link.removeAttribute('target');
  link.removeAttribute('rel');
  link.setAttribute('aria-disabled', 'true');
  link.setAttribute('title', 'Invite link unavailable');
}

function clearSkeletons() {
  document.querySelectorAll('.skeleton-card').forEach((el) => el.classList.remove('skeleton-card'));
}

function setBotName(name) {
  const safeName = name || 'Meowz';
  setText(statEls.botName, safeName);
  setText(statEls.botNameHeading, safeName);
  statEls.botNameShort.forEach(el => setText(el, safeName));
  setText(statEls.footerBotName, safeName);
}

function setAvatar(value) {
  const avatar = statEls.avatar;
  if (!avatar) return;
  let url;
  try { url = new URL(value); } catch { /* Missing live avatar. */ }
  // The navigation uses the local brand mark; only the live stats card follows
  // Discord's current avatar. Keep the local image underneath a failed CDN load.
  avatar.style.backgroundImage = url?.protocol === 'https:' &&
    ['cdn.discordapp.com', 'media.discordapp.net'].includes(url.hostname)
    ? `url(${JSON.stringify(url.href)}), url(${JSON.stringify(BRAND_MARK_URL)})`
    : '';
}

export async function loadBotStats() {
  try {
    const data = await getBotStats();
    if (!data.ok) throw new Error(data.error || 'Stats unavailable');

    const botName = data.botName || data.name || 'Meowz';
    const state = statusFromData(data);
    setBotName(botName);
    setAvatar(data.avatarUrl);
    setText(statEls.servers, formatNumber(data.servers));
    setText(statEls.users, formatNumber(data.users));
    setText(statEls.commands, formatNumber(data.commands));
    setText(statEls.ping, typeof data.ping === 'number' ? `${data.ping}ms` : '—');
    setText(statEls.uptime, data.uptime || '—');
    setBotStatus(state);
    setText(statEls.botTag, data.botTag || data.tag || (state === 'online' ? 'Online and ready' : state === 'offline' ? 'Offline' : 'Status unavailable'));
    const timestamp = data.updatedAt ? new Date(data.updatedAt) : null;
    setText(statEls.updated, timestamp && Number.isFinite(timestamp.getTime()) ? `Updated ${timestamp.toLocaleTimeString()}` : 'Live stats received');
    setInviteLink(data.inviteUrl);
    clearSkeletons();
  } catch {
    // An unreachable API is not evidence that the bot itself is offline.
    setBotStatus('unavailable');
    for (const key of ['servers', 'users', 'commands', 'ping', 'uptime']) setText(statEls[key], '—');
    setText(statEls.botTag, 'Live stats unavailable');
    setText(statEls.updated, 'Stats unavailable. Retrying automatically.');
    // Keep an already verified invite and bot identity across a transient outage.
    clearSkeletons();
  }
}

let stopRefresh = null;
export function initStats() {
  if (statEls.footerYear) statEls.footerYear.textContent = new Date().getFullYear();
  if (!stopRefresh) stopRefresh = startVisibleRefresh(loadBotStats, 30000);
}
