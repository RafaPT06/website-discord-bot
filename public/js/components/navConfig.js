import { escapeHtml } from '../utils.js';

export const MAIN_NAV_ITEMS = [
  { label: 'Home', href: '/', route: '/' },
  { label: 'Dashboard', href: '/dashboard', route: '/dashboard', auth: true },
  { label: 'Documentation', href: '/docs', route: '/docs' },
  { label: 'Changelog', href: '/changelog', route: '/changelog' },
  { label: 'Settings', href: '/dashboard/settings', route: '/dashboard/settings' },
];

/** One link contract for public desktop and mobile navigation. */
export function mainNavHref(item, demo = false) {
  if (!demo) return item.href;
  if (item.route === '/dashboard') return '/demo/dashboard';
  if (item.route === '/settings' || item.route === '/dashboard/settings') return '/demo/settings';
  return item.href;
}

export function renderMainNavLink(item, { demo = false, className = '' } = {}) {
  const authAttr = item.auth && !demo ? ' data-auth-only hidden' : '';
  return `<a${className ? ' class="' + escapeHtml(className) + '"' : ''} href="${escapeHtml(mainNavHref(item, demo))}" data-nav-link data-route="${escapeHtml(item.route)}"${authAttr}>${escapeHtml(item.label)}</a>`;
}
