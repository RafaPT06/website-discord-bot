import { renderBrandImage } from '../components/brand.js';
import { escapeHtml } from '../utils.js';
import { serverIcon } from '../components/dashboardCards.js';
import { renderDashboardBreadcrumb, renderDashboardTopbar } from '../components/dashboardHeader.js';
import { renderDashboardCard, renderCurrentServerCard, renderDashboardSidebarNav } from '../components/dashboardSidebar.js';

/**
 * Shared dashboard page shell, equivalent to a Laravel application layout.
 * Feature renderers supply named slots. Keep the existing class names and
 * data attributes: dashboard navigation, server switching and mobile
 * enhancements bind to them.
 *
 * @param {{serverId?: string, demoBanner?: string, dashboardHref: string,
 *   serverCard: string, navigation: string, topbar: string,
 *   breadcrumb: string, content: string}} slots
 */
export function renderDashboardShell({
  serverId = '',
  demoBanner = '',
  dashboardHref,
  serverCard,
  navigation,
  topbar,
  breadcrumb,
  content,
}) {
  return `
    <div class="dash-shell" ${serverId ? `data-dashboard-server-shell="${escapeHtml(serverId)}"` : ''}>${demoBanner}
      <aside class="dash-sidebar" aria-label="Dashboard navigation">
        <div class="dash-brand-row">
          <a class="dash-brand" href="${escapeHtml(dashboardHref)}">${renderBrandImage('dash-brand-mark')}<strong>Meowz</strong></a>
          <a class="dash-round-action" href="/">+</a>
        </div>
        ${serverCard}
        ${navigation}
        <div class="dash-help-card"><strong>Need help?</strong><span>Open the documentation while the support server is being prepared.</span><a href="/docs">View docs</a></div>
      </aside>
      <div class="dash-main">
        ${topbar}
        <div class="dash-mobile-context">
          ${breadcrumb}
          ${serverId ? '<div class="dash-compact-switcher"><button type="button" class="dash-secondary-btn" data-compact-server-switcher aria-haspopup="dialog" aria-expanded="false" aria-label="Switch servers">Servers <span aria-hidden="true"></span></button></div>' : ''}
        </div>
        <div class="dash-content">
          ${content}
        </div>
      </div>
    </div>
  `;
}

/** Assemble all persistent dashboard chrome from a single view model.
 * Pages provide only their content; auth state and routing stay in the controller.
 */
export function renderDashboardPageShell({
  server = null, serverHref = null, serverSections = null, active = 'Dashboard',
  section = 'dashboard', dashboardHref, settingsHref, demoBanner = '',
  ownerToggleMarkup = '', avatarMarkup, displayName, username, content = '',
}) {
  const header = { dashboardHref, serverHref, serverName: server?.name, active };
  return renderDashboardShell({
    serverId: server?.id,
    demoBanner,
    dashboardHref,
    serverCard: server ? renderCurrentServerCard({
      serverHref, serverIconMarkup: serverIcon(server, 'dash-current-icon'), serverName: server.name,
    }) : renderDashboardCard({ dashboardHref }),
    navigation: renderDashboardSidebarNav({ serverSections, active: section, dashboardHref, settingsHref }),
    topbar: renderDashboardTopbar({ ...header, ownerToggleMarkup, settingsHref, avatarMarkup, displayName, username }),
    breadcrumb: renderDashboardBreadcrumb(header),
    content,
  });
}
