import { isDemoRoute } from '../demoData.js';
import { escapeHtml, getServerGuildId } from '../utils.js';

// The catalog owns menu ordering, labels, breadcrumb titles and overview copy.
export const SERVER_SECTIONS = Object.freeze([
  { key: 'overview', label: 'Overview' },
  { key: 'welcome', label: 'Welcome / Goodbye', title: 'Welcome Messages', description: 'Member join and leave messages.' },
  { key: 'leveling', label: 'Leveling System', description: 'XP, cooldowns and level rewards.' },
  { key: 'ai-image-access', label: 'AI Image Access', description: 'Control who can use image editing.' },
  { key: 'logs', label: 'Logs', description: 'Server activity and audit events.' },
  { key: 'moderation', label: 'Moderation', description: 'Warnings and automod settings.' },
  { key: 'avatar-tracker', label: 'Avatar Tracker', description: 'Track Roblox avatar changes.', extended: true, legacyLink: 'meowz-avatar-tracker-link', canonicalHref: true },
  { key: 'starboard', label: 'Starboard', description: 'Highlight popular messages.', extended: true },
  { key: 'backups', label: 'Backups', description: 'Manage server backup snapshots.', extended: true },
  { key: 'server-layout', label: 'Server Layout', description: 'Inspect channels, roles and permissions.', pageDescription: 'Inspect the Discord structure and capture safe restore points before major changes.', extended: true },
  { key: 'music-voice', label: 'Music & Voice', description: 'Manage music and voice features.', pageDescription: 'Connect Meowz to a voice channel without joining it yourself.', extended: true },
].map(Object.freeze));
export const CORE_SERVER_SECTIONS = Object.freeze(SERVER_SECTIONS.filter(section => !section.extended));
const sectionsByKey = new Map(SERVER_SECTIONS.map(section => [section.key, section]));
export const getServerSection = key => sectionsByKey.get(key);

function navigationHashKey(hash) {
  const key = String(hash || '').replace(/^#/, '').trim().toLowerCase();
  return key === 'ai' ? 'ai-image-access' : key;
}

export function normalizeServerSection(section = 'overview') {
  return getServerSection(navigationHashKey(section))?.key || 'overview';
}

export function serverSectionTitle(section) {
  const item = getServerSection(normalizeServerSection(section));
  return item.title || item.label;
}

export function normalizeCoreServerSection(section = 'overview') {
  const item = getServerSection(normalizeServerSection(section));
  return item.extended ? 'overview' : item.key;
}

export function coreServerSectionTitle(section) {
  const item = getServerSection(normalizeCoreServerSection(section));
  return item.title || item.label;
}

function featureHref(feature, guildId, path) {
  return feature.canonicalHref
    ? (isDemoRoute(path) ? '/demo' : '/dashboard') + '/server/' + encodeURIComponent(guildId) + '#' + feature.key
    : path + '#' + feature.key;
}

export function serverNavigationItems({ guildId, coreHref, path = location.pathname }) {
  return SERVER_SECTIONS.map(item => ({
    ...item,
    href: item.extended ? featureHref(item, guildId, path) : coreHref(item.key),
  }));
}

// Accept canonical hash routes and existing section-path bookmarks.
export function parseDashboardRoute({ pathname, hash = '' }) {
  const demo = isDemoRoute(pathname);
  if (/^\/(?:dashboard|demo(?:\/dashboard)?)\/settings\/?$/.test(pathname)) return { settings: true, demo };
  const id = getServerGuildId(pathname);
  if (id) {
    const fallback = pathname.match(/\/server\/[^/]+(?:\/([^/]+))?\/?$/)?.[1];
    let section = hash || fallback || 'overview';
    try { section = decodeURIComponent(section); } catch { section = 'overview'; }
    return { id, section: normalizeServerSection(section), demo };
  }
  return { home: true, demo };
}

// Both popstate and hashchange can fire for a single history traversal.
// Deduplicate by semantic route, not browser event or URL spelling.
export function createDashboardRouteDispatcher({ getLocation, onRoute }) {
  let lastKey;
  return function dispatch({ force = false } = {}) {
    const route = parseDashboardRoute(getLocation());
    const key = JSON.stringify([route.demo, route.id, route.section, route.settings]);
    if (!force && key === lastKey) return;
    lastKey = key;
    return onRoute(route);
  };
}

export function activeServerNavigationKey(fallback, hash = location.hash) {
  return getServerSection(navigationHashKey(hash))?.key || fallback;
}

// Shared anchor markup for server tabs and the sidebar (including account links).
export function renderNavigationLink({ href, key, active, label, description }, { sidebar = false, shortcut = false } = {}) {
  const selected = key === active;
  const feature = getServerSection(key);
  const marker = feature?.extended ? ` data-${feature.key}-tab="true"` : '';
  if (shortcut) return `<a class="dash-feature-card" data-overview-shortcut="${escapeHtml(key)}" href="${escapeHtml(href)}"${marker}><strong>${escapeHtml(label)}</strong><span>${escapeHtml(description || '')}</span><small aria-hidden="true">›</small></a>`;
  return `<a class="${selected ? 'is-active' : ''}" href="${escapeHtml(href)}"${marker}${selected ? ' aria-current="page"' : ''}>${sidebar ? '<span></span>' : ''}${escapeHtml(label)}</a>`;
}

// Navigation follows the URL, independently of feature content loaders.
export function syncServerNavigation() {
  const current = parseDashboardRoute(location);
  if (!current.id) return;
  document.querySelectorAll('.dash-tabs a, .dash-side-nav a, .dash-mobile-drawer .dash-drawer-group a').forEach(link => {
    const url = new URL(link.href, location.origin);
    const route = parseDashboardRoute(url);
    if (url.origin !== location.origin || route.id !== current.id || route.demo !== current.demo) return;
    const selected = route.section === current.section;
    link.classList.toggle('is-active', selected);
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

// Normal shells render all links up front. Keep this idempotent fallback for
// older or partial markup and preserve the feature-specific click attributes.
export function mountFeatureNavigation(section, guildId) {
  const feature = getServerSection(section);
  if (!feature?.extended) throw new Error('Unknown dashboard feature: ' + section);
  const attribute = 'data-' + section + '-tab';
  const selector = '[' + attribute + ']';
  if (feature.legacyLink) document.getElementById(feature.legacyLink)?.remove();
  if (!guildId) {
    document.querySelectorAll(selector).forEach(link => link.remove());
    return;
  }
  const href = featureHref(feature, guildId, location.pathname);
  const groups = [
    { selector: '.dash-tabs', grouped: false },
    { selector: '.dash-side-nav', grouped: true, sidebar: true },
    { selector: '.dash-mobile-drawer .dash-drawer-group', grouped: true },
  ];
  for (const group of groups) {
    document.querySelectorAll(group.selector).forEach(container => {
      if (group.grouped) {
        const declaredGroup = container.hasAttribute?.('data-dashboard-nav-group');
        const serverGroup = container.hasAttribute?.('data-server-feature-nav')
          || (!declaredGroup && container.querySelector('small')?.textContent?.trim() === 'Dashboard');
        if (!serverGroup) {
          container.querySelectorAll(selector).forEach(link => link.remove());
          return;
        }
      }
      if (container.querySelector(selector)) return;
      const link = document.createElement('a');
      link.setAttribute(attribute, 'true');
      link.href = href;
      if (group.sidebar) link.append(document.createElement('span'));
      link.append(feature.label);
      container.append(link);
    });
  }
  // Also keep the legacy active styling for deep links with a section path.
  const selected = parseDashboardRoute(location).section === section;
  document.querySelectorAll(selector).forEach(link => {
    link.classList.toggle('is-active', selected);
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  syncServerNavigation();
}
