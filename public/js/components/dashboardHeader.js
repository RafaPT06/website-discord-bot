import { hasChannelRefresh } from './dashboardChannelRefresh.js';
import { escapeHtml, formatNumber } from '../utils.js';
import { headingCopy, serverIcon } from './dashboardCards.js';
import { getServerSection, normalizeServerSection, renderNavigationLink, serverSectionTitle } from './serverNavigation.js';

/** Shared breadcrumb markup for desktop and mobile dashboard headers. */
function breadcrumbItems({ dashboardHref, serverHref, serverName, active, rootLabel }) {
  const isOverview = active === 'Overview';
  return `<a href="${escapeHtml(dashboardHref)}">${escapeHtml(rootLabel)}</a>${serverHref ? `<span data-dashboard-server-separator aria-hidden="true">›</span><a data-dashboard-server-crumb href="${escapeHtml(serverHref)}">${escapeHtml(serverName)}</a><span data-dashboard-active-separator aria-hidden="true" ${isOverview ? 'hidden' : ''}>›</span><strong data-dashboard-active-crumb ${isOverview ? 'hidden' : ''}>${escapeHtml(active)}</strong>` : ''}`;
}

export function renderDashboardBreadcrumb({ dashboardHref, serverHref, serverName, active }) {
  return `<nav class="dash-mobile-breadcrumb" aria-label="Dashboard breadcrumb">${breadcrumbItems({ dashboardHref, serverHref, serverName, active, rootLabel: 'Dashboard' })}</nav>`;
}

/**
 * Desktop header accepts ready-to-render owner/avatar slots from the dashboard
 * controller, keeping auth and view-mode state outside this UI component.
 */
export function renderDashboardTopbar({
  dashboardHref, serverHref, serverName, active,
  ownerToggleMarkup = '', settingsHref, avatarMarkup,
  displayName, username,
}) {
  return `
    <header class="dash-topbar">
      <div class="dash-breadcrumb">${breadcrumbItems({ dashboardHref, serverHref, serverName, active, rootLabel: 'Servers' })}</div>
      <div class="dash-top-actions">
        ${ownerToggleMarkup}
        ${serverHref ? '<a class="dash-primary-small" href="/">View Bot</a>' : ''}
        <a class="dash-user-pill" href="${escapeHtml(settingsHref)}">${avatarMarkup}<span><strong>${escapeHtml(displayName)}</strong><small>${escapeHtml(username)}</small></span><em>OWNER</em></a>
      </div>
    </header>`;
}

/** One persistent heading for both overview and feature routes. */
function serverHeadingModel(serverName, section) {
  const active = normalizeServerSection(section);
  const feature = getServerSection(active);
  return active === 'overview'
    ? { active, eyebrow: 'Server Dashboard', title: serverName, description: 'Manage Meowz features for this server.' }
    : { active, eyebrow: serverName, title: serverSectionTitle(active), description: feature.pageDescription || feature.description };
}

export function renderServerHeader({ server, navigation, active }) {
  const members = typeof server.memberCount === 'number' ? `${formatNumber(server.memberCount)} members` : 'Members unavailable';
  const pills = `<div class="dash-pills"><span>${escapeHtml(members)}</span><span>${escapeHtml(server.accessLabel || 'Manage Server')}</span><span>Bot Installed</span></div>`;
  const tabs = navigation.map(item => renderNavigationLink({ ...item, active })).join('');
  const heading = serverHeadingModel(server.name, active);
  return `<section class="dash-server-title" data-server-heading data-server-name="${escapeHtml(server.name)}" data-server-section="${escapeHtml(heading.active)}">${serverIcon(server, 'dash-title-icon')}<div class="dash-heading-copy">${headingCopy(heading.eyebrow, heading.title, heading.description)}${pills}</div></section><nav class="dash-tabs" data-server-feature-nav aria-label="Server features">${tabs}</nav>${server.demo ? '' : `<div class="dash-setup-actions" data-channel-refresh-toolbar${hasChannelRefresh(heading.active) ? '' : ' hidden'}><button type="button" class="dash-secondary-btn" data-refresh-channels>Refresh channels</button><small class="preview-note" data-channel-refresh-status role="status"></small></div>`}`;
}

/** Refresh only heading text and its layout variant; do not remount navigation or controls. */
export function updateServerHeader(root, section) {
  const header = root.querySelector('[data-server-heading]');
  if (!header) return;
  const heading = serverHeadingModel(header.dataset.serverName, section);
  header.dataset.serverSection = heading.active;
  const toolbar = root.querySelector('[data-channel-refresh-toolbar]');
  if (toolbar) toolbar.hidden = !hasChannelRefresh(heading.active);
  const copy = header.querySelector('.dash-heading-copy');
  copy.querySelector(':scope > span').textContent = heading.eyebrow;
  copy.querySelector(':scope > h1').textContent = heading.title;
  copy.querySelector(':scope > p').textContent = heading.description;
}

/** Keep both mounted breadcrumb variants in sync without replacing the shell. */
export function updateDashboardBreadcrumb(root, active, isOverview = false) {
  root.querySelectorAll('[data-dashboard-active-crumb]').forEach(crumb => {
    crumb.textContent = active;
    crumb.hidden = isOverview;
  });
  root.querySelectorAll('[data-dashboard-active-separator]').forEach(separator => {
    separator.hidden = isOverview;
  });
}

export function renderDashboardOwnerToggle(viewMode) {
  return `<div class="dash-owner-toggle" role="group" aria-label="Dashboard view mode">${[
    ['user', 'User View'], ['owner', 'Owner View'],
  ].map(([mode, label]) => `<button type="button" data-owner-mode="${mode}" class="${viewMode === mode ? 'is-active' : ''}" aria-pressed="${viewMode === mode}">${label}</button>`).join('')}</div>`;
}
