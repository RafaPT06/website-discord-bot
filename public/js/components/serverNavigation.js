import { isDemoRoute } from '../demoData.js';

// Navigation follows the URL, independently of feature content loaders.
export function syncServerNavigation() {
  const canonical = path => path.replace(/^\/demo\/dashboard\/server\//, '/demo/server/').replace(/\/$/, '');
  const currentPath = canonical(location.pathname);
  if (!/^\/(dashboard|demo)\/server\/[^/]+$/.test(currentPath)) return;
  const section = hash => (hash === '#ai' ? 'ai-image-access' : hash.slice(1).toLowerCase() || 'overview');
  const current = section(location.hash);
  document.querySelectorAll('.dash-tabs a, .dash-side-nav a, .dash-mobile-drawer .dash-drawer-group a').forEach(link => {
    const url = new URL(link.href, location.origin);
    if (url.origin !== location.origin || canonical(url.pathname) !== currentPath) return;
    const selected = section(url.hash) === current;
    link.classList.toggle('is-active', selected);
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

const FEATURE_NAV = Object.freeze({
  starboard: { label: 'Starboard', removeOutsideGroup: true },
  backups: { label: 'Backups', removeOutsideGroup: true },
  'avatar-tracker': { label: 'Avatar Tracker', legacyLink: 'meowz-avatar-tracker-link', canonicalHref: true },
  'server-layout': { label: 'Server Layout', sidebarIcon: true },
  'music-voice': { label: 'Music & Voice' },
});

// All feature tabs share the same mounting code, but retain their existing
// data attributes, sidebar appearance and feature-specific click handlers.
export function mountFeatureNavigation(section, guildId) {
  const feature = FEATURE_NAV[section];
  if (!feature) throw new Error('Unknown dashboard feature: ' + section);
  const attribute = 'data-' + section + '-tab';
  const selector = '[' + attribute + ']';
  if (feature.legacyLink) document.getElementById(feature.legacyLink)?.remove();
  if (!guildId) {
    document.querySelectorAll(selector).forEach(link => link.remove());
    return;
  }
  const path = location.pathname;
  const href = feature.canonicalHref
    ? (isDemoRoute(path) ? '/demo' : '/dashboard') + '/server/' + encodeURIComponent(guildId) + '#' + section
    : path + '#' + section;
  const groups = [
    { selector: '.dash-tabs', grouped: false },
    { selector: '.dash-side-nav', grouped: true, sidebar: true },
    { selector: '.dash-mobile-drawer .dash-drawer-group', grouped: true },
  ];
  for (const group of groups) {
    document.querySelectorAll(group.selector).forEach(container => {
      if (group.grouped && container.querySelector('small')?.textContent?.trim() !== 'Dashboard') {
        if (group.sidebar && feature.removeOutsideGroup) container.querySelectorAll(selector).forEach(link => link.remove());
        return;
      }
      if (container.querySelector(selector)) return;
      const link = document.createElement('a');
      link.setAttribute(attribute, 'true');
      link.href = href;
      if (group.sidebar && feature.sidebarIcon) link.append(document.createElement('span'));
      link.append(feature.label);
      container.append(link);
    });
  }
  // Also keep the legacy active styling for deep links with a section path.
  const selected = location.hash.toLowerCase() === '#' + section;
  document.querySelectorAll(selector).forEach(link => {
    link.classList.toggle('is-active', selected);
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  syncServerNavigation();
}
