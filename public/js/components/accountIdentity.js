import { escapeHtml } from '../utils.js';

export function accountDisplayName(user) {
  return user?.globalName || user?.username || 'Discord User';
}
export function accountUsername(user) {
  return user?.username ? `@${user.username}` : '@discord';
}

export function accountAvatarUrl(user, size = 128) {
  if (!/^\d{15,25}$/.test(String(user?.id || '')) || !/^(?:a_)?[a-f0-9]{32}$/i.test(String(user?.avatar || ''))) return null;
  const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
  const dimension = [64, 128, 256].includes(size) ? size : 128;
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=${dimension}`;
}

/** Identical account avatars across the navbar, menu, dashboard and Settings. */
export function renderAccountAvatar(user, className = 'nav-user-avatar', size = 128) {
  const image = accountAvatarUrl(user, size);
  const initial = Array.from(accountDisplayName(user).trim())[0]?.toUpperCase() || 'U';
  const proxy = image ? `/api/me/avatar?id=${encodeURIComponent(user.id)}&hash=${encodeURIComponent(user.avatar)}` : '';
  return `<span class="${escapeHtml(className)} account-avatar" aria-hidden="true"><span class="account-avatar-initial">${escapeHtml(initial)}</span>${image ? `<img data-account-avatar-image data-avatar-proxy="${escapeHtml(proxy)}" src="${escapeHtml(image)}" alt="" referrerpolicy="no-referrer">` : ''}</span>`;
}

export function bindAccountAvatarEvents(root = document) {
  root.addEventListener('load', event => {
    if (event.target.matches?.('[data-account-avatar-image]')) event.target.classList.add('is-loaded');
  }, true);
  root.addEventListener('error', event => {
    const image = event.target;
    if (!image.matches?.('[data-account-avatar-image]')) return;
    image.classList.remove('is-loaded');
    const proxy = image.dataset.avatarProxy;
    if (proxy) {
      delete image.dataset.avatarProxy;
      image.src = proxy;
    } else image.remove();
  }, true);
}
