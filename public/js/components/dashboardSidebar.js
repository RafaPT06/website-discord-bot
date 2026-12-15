import { escapeHtml } from '../utils.js';
import { renderNavigationLink } from './serverNavigation.js';

/** Reusable sidebar identity card for the dashboard's server list. */
export function renderDashboardCard({ dashboardHref }) {
  return `<a class="dash-current-server" href="${escapeHtml(dashboardHref)}"><span class="dash-current-icon">M</span><span><strong>Meowz Dashboard</strong><small>Server manager</small></span></a>`;
}

/** Reusable current-server card; caller supplies the existing icon renderer. */
export function renderCurrentServerCard({ serverHref, serverIconMarkup, serverName }) {
  return `<a class="dash-current-server" href="${escapeHtml(serverHref)}">${serverIconMarkup}<span><strong>${escapeHtml(serverName)}</strong><small>Server Settings</small></span><em>⌄</em></a>`;
}

function navGroup(label, links, muted = false, serverFeatures = false) {
  return `<nav class="dash-side-nav${muted ? ' muted' : ''}" data-dashboard-nav-group="${escapeHtml(label)}"${serverFeatures ? ' data-server-feature-nav' : ''} aria-label="${escapeHtml(label)}"><small>${escapeHtml(label)}</small>${links.map(link => renderNavigationLink(link, { sidebar: true })).join('')}</nav>`;
}

/**
 * Navigation is data-driven so new dashboard sections only need a menu entry.
 * The original markup is intentionally preserved for the existing CSS,
 * server-switcher, and responsive navigation listeners.
 */
export function renderDashboardSidebarNav({
  serverSections = null,
  active,
  dashboardHref,
  settingsHref,
}) {
  const resources = [
    { href: '/docs', key: 'docs', active, label: 'Documentation' },
    { href: '/changelog', key: 'changelog', active, label: 'Changelog' },
  ];
  if (serverSections) {
    const sections = serverSections.map((item) => ({ ...item, active }));
    return navGroup('Dashboard', sections, false, true)
      + navGroup('Resources', resources, true)
      + navGroup('Account', [{ href: settingsHref, key: 'settings', active, label: 'Settings' }], true);
  }
  return navGroup('Dashboard', [
    { href: dashboardHref, key: 'dashboard', active, label: 'Overview' },
    { href: settingsHref, key: 'settings', active, label: 'Settings' },
  ]) + navGroup('Resources', resources, true);
}
