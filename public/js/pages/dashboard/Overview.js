import { cardHeader, infoRow } from '../../components/dashboardCards.js';
import { renderNavigationLink } from '../../components/serverNavigation.js';
import { formatNumber } from '../../utils.js';

/** Server overview view; routing and simulation handlers remain in dashboard.js. */
export function renderOverviewPage(server, { navigation, simulationPanel }) {
  const members = typeof server.memberCount === 'number' ? formatNumber(server.memberCount) : 'Unavailable';
  const shortcuts = navigation.filter(item => item.description);
  return `<div class="dash-overview-page">
    <section class="dash-grid two dash-overview-summary">
      <article class="dash-card">
        ${cardHeader('', 'Server information', '')}
        <div class="dash-info-list">${infoRow('Server ID', server.id)}${infoRow('Members', members)}${infoRow('Installation', 'Meowz installed')}</div>
      </article>
      <article class="dash-card">
        ${cardHeader('', 'Your access', '')}
        <div class="dash-info-list">${infoRow('Permission', server.accessLabel || 'Manage Server')}${infoRow('View mode', server.ownerView ? 'Owner View' : 'User View')}</div>
      </article>
    </section>
    <section class="dash-overview-tools" aria-labelledby="overview-tools-title">
      <h2 id="overview-tools-title">Server tools</h2>
      <div class="dash-feature-grid dash-overview-feature-grid">${shortcuts.map(item => renderNavigationLink(item, { shortcut: true })).join('')}</div>
    </section>
    <section class="dash-overview-connection">
      ${simulationPanel('Test bot connection', 'Verify that the website can reach Meowz and that the bot can see this server.', [{ event: 'connection', label: 'Test Connection', primary: true }])}
    </section>
  </div>`;
}
