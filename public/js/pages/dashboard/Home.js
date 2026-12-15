import { cardHeader, countBadge, headingCopy, serverIcon } from '../../components/dashboardCards.js';
import { emptyState } from '../../components/feedback.js';
import { escapeHtml, formatNumber } from '../../utils.js';

const countServers = count => `${count} server${count === 1 ? '' : 's'}`;

function inviteTarget(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && ['discord.com', 'discordapp.com'].includes(url.hostname)
      && /^\/(?:api\/)?oauth2\/authorize\/?$/.test(url.pathname)) return url.href;
  } catch { /* Missing invite link. */ }
  return '';
}

export function renderServerListRow(server, { type, dashboardHref, demo = false }) {
  const installed = type === 'installed';
  const href = installed
    ? (server.manageUrl || `${demo ? '/demo' : dashboardHref}/server/${encodeURIComponent(server.id)}`)
    : (demo ? '' : inviteTarget(server.inviteUrl));
  const subtitle = typeof server.memberCount === 'number' ? `${formatNumber(server.memberCount)} members` : 'Member count unavailable';
  const searchText = [server.name, server.id, server.accessLabel].filter(Boolean).join(' ').toLowerCase();
  const action = installed ? 'Open' : href ? 'Invite' : demo ? 'Preview only' : 'Unavailable';
  const attributes = `class="dash-server-row" data-dashboard-server-row data-server-search-text="${escapeHtml(searchText)}"`;
  const contents = `${serverIcon(server, 'dash-list-icon')}<span class="dash-server-row-copy"><strong title="${escapeHtml(server.name)}">${escapeHtml(server.name)}</strong><small>${escapeHtml(subtitle)}</small>${server.accessLabel ? `<em>${escapeHtml(server.accessLabel)}</em>` : ''}</span><b>${action}${href ? '<span aria-hidden="true"> ›</span>' : ''}</b>`;
  return href
    ? `<a ${attributes} href="${escapeHtml(href)}"${installed ? '' : ' target="_blank" rel="noopener noreferrer"'}>${contents}</a>`
    : `<div ${attributes} aria-disabled="true">${contents}</div>`;
}

function renderServerGroup(servers, options) {
  const installed = options.type === 'installed';
  const title = installed ? (options.viewMode === 'owner' ? 'All installed servers' : 'Installed servers') : 'Available servers';
  const description = installed ? 'Open a server to manage its settings.' : 'Add Meowz to another server.';
  const noServers = installed ? emptyState('No installed servers', 'Servers visible in this view will appear here.')
    : emptyState('No available servers', 'There are no additional servers available to this view.');
  return `<article class="dash-card dash-server-group" data-dashboard-server-group>
    ${cardHeader('', title, description, countBadge(countServers(servers.length)))}
    <div class="dash-list">
      ${servers.length ? servers.map(server => renderServerListRow(server, options)).join('') : noServers}
      <div class="dash-server-no-match" data-server-no-match hidden>${emptyState('No matching servers', 'Try a different search.')}</div>
    </div>
  </article>`;
}

export function renderDashboardHomePage(data, { name, viewMode, dashboardHref, ownerToggleMarkup = '', demo = false, query = '' }) {
  const installed = Array.isArray(data.installed) ? data.installed : [];
  const available = Array.isArray(data.available) ? data.available : [];
  return `
    <section class="dash-page-title dash-heading-copy dash-landing-heading">
      ${headingCopy('', `Welcome back, ${name}`, 'Manage your Discord servers or add Meowz to a new one.')}
      ${data.isOwner ? `<div class="dash-owner-inline">${ownerToggleMarkup}</div>` : ''}
    </section>
    <div class="dash-server-search-bar">
      <label class="dash-server-search-field"><span>Search servers</span>
        <input type="search" data-dashboard-server-search placeholder="Search by name or ID..." value="${escapeHtml(query)}" autocomplete="off" />
      </label>
      <span data-dashboard-server-summary role="status">${countServers(installed.length + available.length)}</span>
    </div>
    <section id="servers" class="dash-grid two dash-landing-grid">
      ${renderServerGroup(installed, { type: 'installed', viewMode, dashboardHref, demo })}
      ${renderServerGroup(available, { type: 'available', viewMode, dashboardHref, demo })}
    </section>`;
}

/** Filters the existing, authorized server list without another API request. */
export function mountDashboardHomePage(root, onQueryChange) {
  const input = root.querySelector('[data-dashboard-server-search]');
  if (!input) return;
  const summary = root.querySelector('[data-dashboard-server-summary]');
  const groups = [...root.querySelectorAll('[data-dashboard-server-group]')];
  const filter = () => {
    const query = input.value.trim().toLowerCase();
    let total = 0, visible = 0;
    groups.forEach(group => {
      const rows = [...group.querySelectorAll('[data-dashboard-server-row]')];
      const matches = rows.filter(row => row.dataset.serverSearchText.includes(query));
      rows.forEach(row => { row.hidden = !row.dataset.serverSearchText.includes(query); });
      const empty = group.querySelector('[data-server-no-match]');
      if (empty) empty.hidden = !rows.length || matches.length > 0;
      total += rows.length;
      visible += matches.length;
    });
    if (summary) summary.textContent = query ? `${visible} of ${countServers(total)} shown` : countServers(total);
  };
  input.addEventListener('input', () => { filter(); onQueryChange?.(input.value); });
  filter();
}
