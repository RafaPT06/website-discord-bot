import { cardHeader, infoRow } from '../../components/dashboardCards.js';
import { renderNavigationLink } from '../../components/serverNavigation.js';
import { formatNumber } from '../../utils.js';
import { emptyState } from '../../components/feedback.js';
import { runServerSetupCheck, renderSetupCheckResults } from '../../components/serverSetupCheck.js';
import { renderPanelDiagnosticsCard, mountPanelDiagnostics } from '../../components/panelDiagnostics.js';
import { getPanelDiagnostics } from '../../api.js';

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
    <article class="dash-card dash-setup-check" data-setup-check>
      ${cardHeader('', 'Setup check', 'Check saved welcome, leveling, logging and moderation settings. No changes are made.')}
      <div class="dash-setup-actions"><button type="button" class="dash-secondary-btn" data-run-setup-check>Run setup check</button><span data-setup-summary role="status"></span></div>
      <div data-setup-results aria-busy="false"></div>
      <small class="preview-note">Checks saved configuration, not unsaved edits, bot permissions or message delivery.</small>
    </article>
    ${renderPanelDiagnosticsCard(server)}
    <section class="dash-overview-tools" aria-labelledby="overview-tools-title">
      <h2 id="overview-tools-title">Server tools</h2>
      <div class="dash-server-search-bar dash-overview-search-bar">
        <label class="dash-server-search-field"><span>Search tools</span><input type="search" data-overview-tool-search placeholder="Search features..." autocomplete="off" /></label>
        <span data-overview-tool-summary role="status">${shortcuts.length} tools</span>
      </div>
      <div class="dash-feature-grid dash-overview-feature-grid">${shortcuts.map(item => renderNavigationLink(item, { shortcut: true })).join('')}</div>
      <div data-overview-no-match hidden>${emptyState('No matching tools', 'Try searching for a feature or keyword.')}</div>
    </section>
    <section class="dash-overview-connection">
      ${simulationPanel('Test bot connection', 'Verify that the website can reach Meowz and that the bot can see this server.', [{ event: 'connection', label: 'Test Connection', primary: true }])}
    </section>
  </div>`;
}

/** Mount only after the overview is rendered. The setup check is opt-in. */
export function mountOverviewPage(root, server, { navigation, loadSettings }) {
  if (!root || root.dataset.overviewMounted) return;
  root.dataset.overviewMounted = 'true';
  mountPanelDiagnostics(root.querySelector('[data-panel-diagnostics]'), server, getPanelDiagnostics);
  const search = root.querySelector('[data-overview-tool-search]');
  const cards = [...root.querySelectorAll('[data-overview-shortcut]')];
  const count = root.querySelector('[data-overview-tool-summary]');
  const empty = root.querySelector('[data-overview-no-match]');
  const filter = () => {
    const query = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const card of cards) {
      const searchable = (card.textContent + ' ' + card.dataset.overviewShortcut.replace(/-/g, ' ')).toLowerCase();
      card.hidden = !query.every(word => searchable.includes(word));
      if (!card.hidden) shown++;
    }
    count.textContent = query.length ? `${shown} of ${cards.length} tools shown` : `${cards.length} tools`;
    empty.hidden = shown !== 0;
  };
  search.addEventListener('input', filter);
  filter();
  const button = root.querySelector('[data-run-setup-check]');
  const results = root.querySelector('[data-setup-results]');
  const summary = root.querySelector('[data-setup-summary]');
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    results.setAttribute('aria-busy', 'true');
    results.innerHTML = '';
    summary.textContent = 'Checking saved settings…';
    const rows = await runServerSetupCheck(server, loadSettings);
    if (!root.isConnected) return;
    results.innerHTML = renderSetupCheckResults(rows, navigation);
    results.setAttribute('aria-busy', 'false');
    const review = rows.filter(row => row.state === 'review').length;
    const unavailable = rows.filter(row => row.state === 'unavailable').length;
    summary.textContent = [review ? `${review} to review` : unavailable ? 'Check incomplete' : 'No incomplete settings found', unavailable ? `${unavailable} unavailable` : ''].filter(Boolean).join(' · ');
    button.textContent = 'Run again';
    button.disabled = false;
  });
}
