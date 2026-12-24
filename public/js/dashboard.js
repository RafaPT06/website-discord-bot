import { dashboardChannels, refreshMountedChannelPickers, channelRefreshMessage, CHANNELS_REFRESHED, hasChannelRefresh } from './components/dashboardChannelRefresh.js';
import { featureDrafts } from './components/featureDrafts.js';
import { createDashboardDrafts } from './components/dashboardDrafts.js';
import { getFormValues, payloadForSection, readStoredSettings, writeStoredSettings } from './components/dashboardSettings.js';
import { mountDashboardSettingsForm } from './components/dashboardSettingsForm.js';
import { createDashboardSimulationControls } from './components/dashboardSimulationControls.js';
import { syncServerNavigation, normalizeServerSection as normalizeSection, serverSectionTitle as sectionTitle, getServerSection, parseDashboardRoute, createDashboardRouteDispatcher, serverNavigationItems } from './components/serverNavigation.js';
import {
  simulationPanel, welcomePreview as renderWelcomePreview, livePreviewShell,
  buildWelcomePreviewPayload, levelPreviewStats, renderLevelPreviewMeta, buildLevelPreviewPayload,
} from './components/dashboardPreviews.js';
import { createLivePreviewController } from './components/livePreviewController.js';
import { renderAiPage } from './pages/dashboard/AiImageAccess.js';
import { renderSettingsView, renderSettingsViewMode } from './pages/dashboard/Settings.js';
import { renderLogsPage, renderLogsStatus } from './pages/dashboard/Logs.js';
import { mountPanelActivity } from './components/panelActivity.js';
import { renderModerationPage, renderModerationStatus } from './pages/dashboard/Moderation.js';
import { renderLevelingPage } from './pages/dashboard/Leveling.js';
import { renderWelcomePage } from './pages/dashboard/Welcome.js';
import { renderOverviewPage, mountOverviewPage } from './pages/dashboard/Overview.js';
import { renderDashboardHomePage, mountDashboardHomePage } from './pages/dashboard/Home.js';
import { renderServerHeader, updateServerHeader, updateDashboardBreadcrumb, renderDashboardOwnerToggle } from './components/dashboardHeader.js';
import { renderDashboardPageShell } from './layouts/dashboardShell.js';
import {
  getDashboardServer,
  getImageAccess,
  addImageAccessUser,
  removeImageAccessUser,
  getServerSettings,
  saveServerSettings,
  searchGuildUsers,
  getModerationAccess,
  addModerationAccessUser,
  removeModerationAccessUser,
  requestDashboardPreview,
  simulateDashboardEvent,
} from './api.js';
import { escapeHtml } from './utils.js';
import { showStatusToast } from './toast.js';
import { emptyState, errorCard, loadingCard } from './components/feedback.js';
import { loadLevelingResources, mountLevelingRoleManager } from './components/levelingRoleManager.js';
import { mountAccessManager } from './components/accessController.js';
import { dashboardDirectory, dashboardDirectoryScope } from './components/dashboardDirectory.js';
import { createDashboardServerData } from './components/dashboardServerData.js';
import { getActiveUser } from './auth.js';
import { accountAvatarUrl, renderAccountAvatar } from './components/accountIdentity.js';
import { isDemoRoute } from './demoData.js';
import { getStoredLanguage } from './components/i18n.js';

const els = {
  home: document.querySelector('[data-dashboard-home]'),
  detail: document.querySelector('[data-server-detail]'),
  detailContent: document.querySelector('[data-server-detail-content]'),
};

// Demo view choices must not change the real account's local preference.
const OWNER_VIEW_STORAGE_KEY = isDemoMode() ? 'meowzDemoDashboardViewMode' : 'meowzDashboardViewMode';
let viewMode = localStorage.getItem(OWNER_VIEW_STORAGE_KEY) === 'owner' ? 'owner' : 'user';
const serverData = createDashboardServerData({
  getServer: getDashboardServer,
  getSettings: getServerSettings,
  getLevelingResources: loadLevelingResources,
});
let serverRenderNonce = 0;
let activeServerShellId = null;
let activeChannelServer = null;
const channelRefreshFeedback = new Map();

function syncChannelRefreshUI(id) {
  if (activeServerShellId !== id || routeInfo().id !== id) return;
  const button = els.detailContent.querySelector('[data-refresh-channels]');
  const status = els.detailContent.querySelector('[data-channel-refresh-status]');
  if (!button || !status) return;
  const pending = dashboardChannels.isPending(id);
  button.disabled = pending;
  button.textContent = pending ? 'Refreshing…' : 'Refresh channels';
  status.textContent = pending ? 'Fetching channels and permissions…' : channelRefreshFeedback.get(id) || '';
}

async function handleChannelRefresh(event) {
  const button = event.target.closest?.('[data-refresh-channels]');
  if (!button || button.disabled || isDemoMode() || button.closest('[hidden]')) return;
  const { id, section } = routeInfo();
  if (!id || activeServerShellId !== id || !hasChannelRefresh(section) || dashboardChannels.isPending(id)) return;
  const request = dashboardChannels.refresh(id);
  syncChannelRefreshUI(id);
  let feedback;
  try {
    const snapshot = await request;
    feedback = channelRefreshMessage(snapshot);
    dashboardChannels.apply(id, serverData.readServer(id));
    if (activeServerShellId === id && routeInfo().id === id) {
      if (activeChannelServer?.id === id) dashboardChannels.apply(id, activeChannelServer);
      refreshMountedChannelPickers(els.detailContent.querySelector('[data-server-tab-content]'), snapshot);
    }
  } catch {
    feedback = 'Could not refresh channels. Previous list kept.';
  } finally {
    channelRefreshFeedback.delete(id);
    channelRefreshFeedback.set(id, feedback);
    if (channelRefreshFeedback.size > 64) channelRefreshFeedback.delete(channelRefreshFeedback.keys().next().value);
    syncChannelRefreshUI(id);
  }
}

function directoryScope() {
  return dashboardDirectoryScope(activeUser(), viewMode, isDemoMode());
}
const loadDirectory = () => dashboardDirectory.loadDirectory(directoryScope());

function readServerSnapshot(guildId) {
  return serverData.readServer(guildId) || dashboardDirectory.readServers(directoryScope()).find(server => server.id === String(guildId)) || null;
}
async function fetchServerSnapshot(guildId) {
  try {
    await loadDirectory();
    return readServerSnapshot(guildId);
  } catch { return null; }
}

function syncDashTabs(root = document) {
  const tabs = root?.querySelector?.('.dash-tabs');
  if (!tabs) return;

  requestAnimationFrame(() => {
    const active = tabs.querySelector('a.is-active');
    if (!active) {
      tabs.scrollLeft = 0;
      return;
    }

    const isMobile = window.matchMedia?.('(max-width: 900px)').matches ?? window.innerWidth <= 900;
    if (!isMobile) {
      tabs.scrollLeft = 0;
      return;
    }

    const nearStart = active.offsetLeft < tabs.clientWidth * 0.45;
    const target = nearStart ? 0 : Math.max(0, active.offsetLeft - 12);
    tabs.scrollTo({ left: target, behavior: 'auto' });
  });
}

const settingsDrafts = createDashboardDrafts({
  featureRegistry: featureDrafts,
  sectionTitle,
  isDemo: isDemoMode,
  notify: showStatusToast,
  saveSettings: saveServerSettings,
  onChange: renderGlobalSaveBar,
  onSaved(guildId, section, payload) {
    // A denied/quota-limited local cache must never turn a completed API save
    // into a failed settings mutation.
    writeStoredSettings(localStorage, guildId, section, payload);
    serverData.updateSettings(guildId, section, payload);
  },
});
const {
  state: serverDraftState, rememberOriginal, currentDraft, setDraft, discard: discardDrafts,
  save: saveDirtyTabs, renderBar: globalSaveBarHtml, status: draftStatus,
} = settingsDrafts;

const simulationControls = createDashboardSimulationControls({
  isDemo: isDemoMode,
  getDraftStatus: draftStatus,
  save: saveDirtyTabs,
  simulate: simulateDashboardEvent,
  notify: showStatusToast,
  isActiveTarget(guildId, section) {
    const route = routeInfo();
    return activeServerShellId === guildId && route.id === guildId && route.section === section;
  },
});

function renderGlobalSaveBar(guildId) {
  const host = document.querySelector('[data-server-save-host]');
  if (!host || activeServerShellId !== guildId) return;
  host.innerHTML = globalSaveBarHtml(guildId);
  simulationControls.sync(els.detailContent?.querySelector('[data-server-tab-content]'), guildId);
}
featureDrafts.subscribe(renderGlobalSaveBar);

function isDemoMode() { return isDemoRoute(); }
function dashboardBase() { return isDemoMode() ? '/demo/dashboard' : '/dashboard'; }
function settingsPath() { return isDemoMode() ? '/demo/settings' : '/dashboard/settings'; }
function demoBadge() { return isDemoMode() ? '<div class="demo-banner" role="status"><strong>Demo Mode</strong><span>Read-only preview using fake data. Real changes are disabled.</span></div>' : ''; }

function routeInfo() { return parseDashboardRoute(window.location); }

function activeUser() { return getActiveUser?.() || null; }
function isAuthenticated() { return Boolean(activeUser()) && !isDemoMode(); }
function canAccessProtected() { return isDemoMode() || isAuthenticated(); }
function activeName() { const u = activeUser(); return u?.globalName || u?.username || 'Rafa'; }
function activeUsername() { const u = activeUser(); return u?.username ? `@${u.username}` : '@atuaprima_'; }
function avatarHtml(className = 'dash-user-avatar') {
  return renderAccountAvatar(activeUser(), className);
}

const livePreviews = createLivePreviewController({ request: requestDashboardPreview });

function previewIdentity() {
  const user = activeUser();
  return { userName: activeName(), userId: user?.id || null, avatarUrl: accountAvatarUrl(user, 256), demo: isDemoMode() };
}

function sectionPath(server, section = 'overview') {
  const base = `${isDemoMode() ? '/demo' : '/dashboard'}/server/${encodeURIComponent(server.id)}`;
  return `${base}#${encodeURIComponent(normalizeSection(section))}`;
}
function readSettings(guildId, section, defaults = {}, server = null) {
  let resolved = { ...defaults };
  const live = server?.settings?.[section];
  if (live) resolved = { ...resolved, ...live };
  else resolved = { ...resolved, ...readStoredSettings(localStorage, guildId, section) };
  rememberOriginal(guildId, section, payloadForSection(section, resolved));
  const draft = currentDraft(guildId, section);
  return draft ? { ...resolved, ...draft } : resolved;
}
function serverMenuItems(server) {
  return serverNavigationItems({ guildId: server.id, coreHref: key => sectionPath(server, key) });
}
function ownerToggle() {
  return renderDashboardOwnerToggle(viewMode);
}
function shell({ server = null, active = 'Dashboard', section = 'dashboard', content = '', showOwnerToggle = false, isOwner = false }) {
  return renderDashboardPageShell({
    server,
    serverHref: server ? sectionPath(server) : null,
    serverSections: server ? serverMenuItems(server) : null,
    active,
    section,
    content,
    demoBanner: demoBadge(),
    dashboardHref: dashboardBase(),
    settingsHref: settingsPath(),
    ownerToggleMarkup: showOwnerToggle && isOwner ? ownerToggle() : '',
    avatarMarkup: avatarHtml(),
    displayName: activeName(),
    username: activeUsername(),
  });
}

let dashboardServerQuery = '';

function dashboardHomeContent(data) {
  return renderDashboardHomePage(data, {
    name: activeName(),
    viewMode,
    dashboardHref: dashboardBase(),
    ownerToggleMarkup: data.isOwner ? ownerToggle() : '',
    demo: isDemoMode(),
    query: dashboardServerQuery,
  });
}
async function renderDashboardHome() {
  if (!els.home) return;
  const renderNonce = ++serverRenderNonce;
  livePreviews.cancelAll();
  document.body.classList.remove('has-dashboard-unsaved', 'has-dashboard-status');
  activeServerShellId = null;
  els.home.hidden = false;
  if (els.detail) els.detail.hidden = true;
  document.title = 'Dashboard — Meowz';
  els.home.innerHTML = shell({ content: loadingCard('Loading dashboard...') });
  try {
    const data = await loadDirectory();
    if (renderNonce !== serverRenderNonce) return;
    els.home.innerHTML = shell({ active: 'Dashboard', section: 'dashboard', showOwnerToggle: true, isOwner: Boolean(data.isOwner), content: dashboardHomeContent(data) });
    mountDashboardHomePage(els.home, query => { dashboardServerQuery = query; });
  } catch (err) {
    if (renderNonce !== serverRenderNonce) return;
    showStatusToast('error', 'Dashboard failed to load', err.message || 'Could not load servers.');
    els.home.innerHTML = shell({ active: 'Dashboard', content: errorCard('Could not load dashboard.', err.message || 'Try again later.') });
  }
}

function serverHeader(server, active) {
  return renderServerHeader({ server, navigation: serverMenuItems(server), active });
}

function overviewPage(server) {
  return renderOverviewPage(server, { navigation: serverMenuItems(server), simulationPanel });
}

function welcomePage(server) {
  const s = readSettings(server.id, 'welcome', {
    welcomeEnabled: true,
    welcomeChannelId: 'demo-ch-welcome',
    welcomeStyle: 'Custom Card (Modern)',
    welcomeMessage: 'Welcome {user} to {server}!\n\nWe hope you have fun and enjoy!',
    goodbyeEnabled: false,
    goodbyeChannelId: 'demo-ch-goodbye',
    goodbyeStyle: 'Text only',
    goodbyeMessage: 'Goodbye {user}, hope you had fun!',
    showMember: true,
    showAvatar: true,
  }, server);
  s.welcomeChannelId = s.welcomeChannelId ?? s.welcomeChannel ?? s.channel ?? 'demo-ch-welcome';
  s.goodbyeChannelId = s.goodbyeChannelId ?? s.goodbyeChannel ?? 'demo-ch-goodbye';
  s.welcomeStyle = s.welcomeStyle ?? 'Custom Card (Modern)';
  s.goodbyeStyle = s.goodbyeStyle ?? 'Text only';

  return renderWelcomePage(server, s, { welcomePreview, simulationPanel });
}

function welcomePreview(server, settings, kind) {
  return renderWelcomePreview(server, settings, kind, { livePreviewShell, previewName: activeName() });
}
function updateWelcomePreview(server, form, settings) {
  for (const kind of ['welcome', 'goodbye']) {
    const preview = form.querySelector(`[data-welcome-preview="${kind}"]`);
    if (!preview) continue;
    const template = document.createElement('template');
    template.innerHTML = welcomePreview(server, settings, kind);
    const next = template.content.firstElementChild;
    // Keep an existing PNG host while changing message text or channel. Switching
    // between text and image mode still adds/removes the correct host.
    const host = preview.querySelector('[data-live-preview]');
    const nextHost = next.querySelector('[data-live-preview]');
    if (host && nextHost) nextHost.replaceWith(host);
    preview.replaceWith(next);
  }
  const identity = previewIdentity();
  for (const kind of ['welcome', 'goodbye']) {
    const host = form.querySelector(`[data-live-preview="${kind}"]`);
    if (host && settings[`${kind}Style`] !== 'Text only') {
      livePreviews.schedule(host, kind, buildWelcomePreviewPayload(server, settings, kind, identity));
    } else livePreviews.cancel(kind);
  }
}

function levelingPage(server) {
  const s = readSettings(server.id, 'leveling', { enabled:true, xpPerMessage:15, cooldownSeconds:60, channelId:'demo-ch-level-up', stackRoles:true }, server);
  const previewStats = levelPreviewStats(s, { demo: isDemoMode() });
  return renderLevelingPage(server, s, server.levelingResources, previewStats, { livePreviewShell, simulationPanel, readOnly: isDemoMode() });
}
function updateLevelingPreview(server, form, settings) {
  const host = form.querySelector('[data-live-preview="level-up"]');
  const meta = form.querySelector('[data-level-preview-meta]');
  if (!host || !meta) return;
  const identity = previewIdentity();
  const stats = levelPreviewStats(settings, identity);
  meta.innerHTML = renderLevelPreviewMeta(stats);
  livePreviews.schedule(host, 'level-up', buildLevelPreviewPayload(server, stats, identity));
}

function logsPage(server) {
  const s = readSettings(server.id, 'logs', { enabled:false, channelId:'demo-ch-logs', messageEvents:true, memberEvents:true, moderationEvents:true, voiceEvents:false }, server);
  return renderLogsPage(server, s, { simulationPanel });
}
function moderationPage(server) {
  const s = readSettings(server.id, 'moderation', { enabled:false, warningsEnabled:true, automodEnabled:false, antiSpam:false, linkFilter:false, inviteFilter:false, modLogChannelId:'demo-ch-mod-logs', blockedWords:'' }, server);
  return renderModerationPage(server, s, { simulationPanel });
}
function aiPage(server) {
  return renderAiPage(server, { simulationPanel });
}
function attachAiPage(server) {
  mountAccessManager(document.querySelector('[data-ai-page]'), {
    kind: 'ai', guildId: server.id, loadUsers: getImageAccess, addUser: addImageAccessUser,
    removeUser: removeImageAccessUser, searchUsers: searchGuildUsers, readOnly: isDemoMode(),
  });
}
function attachModerationAccess(server) {
  mountAccessManager(document.querySelector('[data-moderation-page]'), {
    kind: 'moderation', guildId: server.id, loadUsers: getModerationAccess, addUser: addModerationAccessUser,
    removeUser: removeModerationAccessUser, searchUsers: searchGuildUsers, readOnly: isDemoMode(),
    manualEmpty: 'No manual moderation bypass users.',
  });
}
function attachSettingsForm(server, section) {
  const form = document.querySelector(`[data-settings-form="${section}"]`);
  function preview(values) {
      if (section === 'welcome') updateWelcomePreview(server, form, values);
      if (section === 'leveling') updateLevelingPreview(server, form, values);
      if (section === 'logs') {
        const host = form.querySelector('[data-logs-status]');
        if (host) host.innerHTML = renderLogsStatus(server, values);
      }
      if (section === 'moderation') {
        const host = form.closest('[data-moderation-page]')?.querySelector('[data-moderation-status]');
        if (host) host.innerHTML = renderModerationStatus(server, values);
      }
  }
  mountDashboardSettingsForm(form, {
    section,
    notify: showStatusToast,
    onDraft: values => setDraft(server.id, section, values),
    onSubmit: () => saveDirtyTabs(server.id),
    onPreview: preview,
    mountExtra() {
      if (section !== 'leveling') return;
      mountLevelingRoleManager(form, {
        guildId: server.id,
        initial: server.levelingResources,
        readOnly: isDemoMode(),
        async onResourcesChanged(resources, mountedForm) {
          serverData.updateLevelingResources(server.id, resources);
          const route = routeInfo();
          if (!mountedForm.isConnected && route?.id === server.id && route.section === 'leveling') {
            return renderServerPage(server.id, 'leveling');
          }
        },
      });
    },
  });
  form?.closest('[data-server-tab-content]')?.firstElementChild?.addEventListener(CHANNELS_REFRESHED, () => preview(getFormValues(form)));
}


function attachGlobalSaveBar(server) {
  const host = document.querySelector('[data-server-save-host]');
  if (!host || host.dataset.saveHandlerAttached === 'true') return;
  host.dataset.saveHandlerAttached = 'true';
  host.addEventListener('click', async (event) => {
    const save = event.target.closest('[data-save-drafts]');
    const discard = event.target.closest('[data-discard-drafts]');
    if (save && !save.disabled) await saveDirtyTabs(server.id);
    if (discard && !discard.disabled && !serverDraftState(server.id).saving) {
      if (featureDrafts.isBusy(server.id)) {
        showStatusToast('info', 'Another action is running', 'Wait for it to finish before discarding changes.');
        return;
      }
      discardDrafts(server.id);
      const route = routeInfo();
      if (route.id === server.id && !featureDrafts.has(route.section)) renderServerPage(server.id, route.section);
    }
  });
}
async function renderSettingsPage() {
  if (!els.home) return;
  const renderNonce = ++serverRenderNonce;
  activeServerShellId = null;
  livePreviews.cancelAll();
  els.home.hidden = false;
  if (els.detail) els.detail.hidden = true;
  document.title = isDemoMode() ? 'Demo Settings — Meowz' : 'Settings — Meowz';

  // Render local settings immediately; only the view-mode control depends on
  // a verified directory response. Never replace the language control on load.
  const authenticated = canAccessProtected();
  els.home.innerHTML = shell({
    active: 'Settings', section: 'settings',
    content: renderSettingsView({ language: getStoredLanguage() }, {
      authenticated, user: activeUser(), demo: isDemoMode(), accessPending: authenticated, ownerToggle,
    }),
  });
  const copy = els.home.querySelector('[data-copy-account-id]');
  copy?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(copy.dataset.copyAccountId);
      showStatusToast('success', 'User ID copied', 'Discord user ID copied to clipboard.');
    } catch {
      showStatusToast('error', 'Could not copy user ID', 'Select and copy the displayed ID instead.');
    }
  });
  if (!authenticated) return;

  try {
    const data = await loadDirectory();
    if (renderNonce !== serverRenderNonce) return;
    const card = els.home.querySelector('[data-settings-view-mode]');
    if (card) card.outerHTML = renderSettingsViewMode({ isOwner: Boolean(data.isOwner), ownerToggle });
  } catch (err) {
    if (renderNonce !== serverRenderNonce) return;
    const card = els.home.querySelector('[data-settings-view-mode]');
    if (card) card.outerHTML = renderSettingsViewMode({ accessUnavailable: true, ownerToggle });
    showStatusToast('error', 'Settings loaded with limited access', err.message || 'Could not verify owner mode.');
  }
}
function serverSectionBody(server, section) {
  if (server.settingsLoadError) return `<article class="dash-card"><h2>Settings unavailable</h2><p>${escapeHtml(server.settingsLoadError)}</p><p>No settings have been changed. Retry to load the saved configuration.</p><button type="button" class="dash-secondary-btn" data-retry-settings>Try again</button></article>`;
  const active = normalizeSection(section);
  if (active === 'welcome') return welcomePage(server);
  if (active === 'leveling') return levelingPage(server);
  if (active === 'ai-image-access') return aiPage(server);
  if (active === 'logs') return logsPage(server);
  if (active === 'moderation') return moderationPage(server);
  if (getServerSection(active)?.extended) return loadingCard(`Loading ${sectionTitle(active).toLowerCase()}...`);
  return overviewPage(server);
}
function serverContent(server, section, renderNonce, { includeHeader = true } = {}) {
  const active = normalizeSection(section);
  const saveHost = `<div data-server-save-host>${globalSaveBarHtml(server.id)}</div>`;
  return `${includeHeader ? serverHeader(server, active) : ''}<div class="dash-tab-content" data-server-tab-content data-active-section="${escapeHtml(active)}" data-server-ready="${!server.settingsLoadError}" data-server-render="${renderNonce}">${serverSectionBody(server, active)}</div>${saveHost}`;
}
function updatePersistentServerChrome(section) {
  const active = normalizeSection(section);
  syncServerNavigation();
  updateServerHeader(els.detailContent, active);
  updateDashboardBreadcrumb(els.detailContent, sectionTitle(active), active === 'overview');
}

function attachActiveSection(server, active) {
  activeChannelServer = server;
  syncChannelRefreshUI(server.id);
  if (server.settingsLoadError) {
    document.querySelector('[data-retry-settings]')?.addEventListener('click', () => renderServerPage(server.id, active));
    attachGlobalSaveBar(server);
    return;
  }
  if (getServerSection(active)?.extended) {
    attachGlobalSaveBar(server);
    return;
  }
  attachSettingsForm(server, active);
  attachGlobalSaveBar(server);
  simulationControls.mount(els.detailContent?.querySelector('[data-server-tab-content]'), server.id);
  if (active === 'logs') mountPanelActivity(document.querySelector('[data-panel-activity]'), server);
  if (active === 'overview') mountOverviewPage(document.querySelector('.dash-overview-page'), server, { navigation: serverMenuItems(server), loadSettings: getServerSettings });
  if (active === 'ai-image-access') attachAiPage(server);
  if (active === 'moderation') attachModerationAccess(server);
}

async function renderServerPage(id, section = 'overview') {
  if (!els.detailContent || !els.detail) return;
  livePreviews.cancelAll();
  if (els.home) els.home.hidden = true;
  els.detail.hidden = false;
  const active = normalizeSection(section);
  activeChannelServer = null;
  const renderNonce = ++serverRenderNonce;
  let finishedFullLoad = false;
  const hasPersistentShell = activeServerShellId === id && Boolean(els.detailContent.querySelector('[data-server-tab-content]'));

  function renderSnapshot(snapshot) {
    if (!snapshot || renderNonce !== serverRenderNonce || finishedFullLoad || hasPersistentShell) return;
    activeServerShellId = snapshot.id;
    document.title = `${snapshot.name} — ${sectionTitle(active)} — Meowz`;
    els.detailContent.innerHTML = shell({
      server: snapshot,
      active: sectionTitle(active),
      section: active,
      content: `${serverHeader(snapshot, active)}<div class="dash-tab-content" data-server-tab-content data-active-section="${escapeHtml(active)}" data-server-ready="false" data-server-render="${renderNonce}">${loadingCard(`Loading ${sectionTitle(active).toLowerCase()} settings...`)}</div><div data-server-save-host>${globalSaveBarHtml(snapshot.id)}</div>`,
    });
    syncDashTabs(els.detailContent);
    attachGlobalSaveBar(snapshot);
    syncChannelRefreshUI(snapshot.id);
  }

  if (hasPersistentShell) {
    updatePersistentServerChrome(active);
    const tabHost = els.detailContent.querySelector('[data-server-tab-content]');
    if (tabHost) {
      tabHost.dataset.activeSection = active;
      tabHost.dataset.serverReady = 'false';
      tabHost.dataset.serverRender = String(renderNonce);
      tabHost.innerHTML = loadingCard(`Loading ${sectionTitle(active).toLowerCase()} settings...`);
    }
  } else {
    const initialSnapshot = readServerSnapshot(id);
    if (initialSnapshot) renderSnapshot(initialSnapshot);
    else {
      activeServerShellId = null;
      els.detailContent.innerHTML = shell({ active: sectionTitle(active), section: active, content: loadingCard('Loading server...') });
      fetchServerSnapshot(id).then(renderSnapshot);
    }
  }

  try {
    const payload = await serverData.loadServer(id);
    const server = await serverData.loadSection(payload.server, active);
    dashboardChannels.apply(id, server);
    finishedFullLoad = true;
    if (renderNonce !== serverRenderNonce) return;
    document.title = `${server.name} — ${sectionTitle(active)} — Meowz`;

    const tabHost = els.detailContent.querySelector('[data-server-tab-content]');
    const sameShell = activeServerShellId === server.id && tabHost;
    if (sameShell) {
      updatePersistentServerChrome(active);
      tabHost.dataset.activeSection = active;
      tabHost.dataset.serverReady = String(!server.settingsLoadError);
      tabHost.dataset.serverRender = String(renderNonce);
      tabHost.innerHTML = serverSectionBody(server, active);
      renderGlobalSaveBar(server.id);
      syncDashTabs(els.detailContent);
      attachActiveSection(server, active);
      return;
    }

    activeServerShellId = server.id;
    els.detailContent.innerHTML = shell({ server, active: sectionTitle(active), section: active, content: serverContent(server, active, renderNonce) });
    syncDashTabs(els.detailContent);
    attachActiveSection(server, active);
  } catch (err) {
    finishedFullLoad = true;
    if (renderNonce !== serverRenderNonce) return;
    activeServerShellId = null;
    showStatusToast('error', 'Server failed to load', err.message || 'Could not open server.');
    els.detailContent.innerHTML = shell({ active: 'Server unavailable', content: errorCard('Could not open this server.', err.message || 'Try again later.') });
  }
}
const dispatchRoute = createDashboardRouteDispatcher({
  getLocation: () => window.location,
  onRoute(route) {
    const showDashboard = route.settings || canAccessProtected();
    const dashboard = document.querySelector('[data-dashboard]');
    const guest = document.querySelector('[data-dashboard-guest]');
    if (dashboard) dashboard.hidden = !showDashboard;
    if (guest) guest.hidden = showDashboard;
    if (route.settings) return renderSettingsPage();
    if (!canAccessProtected()) {
      ++serverRenderNonce;
      activeServerShellId = null;
      livePreviews.cancelAll();
      if (els.home) els.home.hidden = true;
      if (els.detail) els.detail.hidden = true;
      return;
    }
    if (route.id) return renderServerPage(route.id, route.section);
    return renderDashboardHome();
  },
});

function handleHashTabNavigation(event) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest?.('a[href*="/server/"][href*="#"]');
  if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
  const url = new URL(link.href, window.location.origin);
  const current = routeInfo();
  const next = parseDashboardRoute(url);
  if (url.origin !== window.location.origin || !current.id || next.id !== current.id || next.demo !== current.demo) return;
  event.preventDefault();
  if (url.href !== window.location.href) history.pushState(null, '', url.pathname + url.search + url.hash);
  void dispatchRoute();
}

// One delegated owner-mode action survives every shell replacement.
function handleOwnerMode(event) {
  const button = event.target.closest?.('button[data-owner-mode]');
  if (!button || button.disabled || button.closest('[hidden]')) return;
  const mode = button.dataset.ownerMode;
  if ((mode !== 'owner' && mode !== 'user') || mode === viewMode) return;
  viewMode = mode;
  localStorage.setItem(OWNER_VIEW_STORAGE_KEY, viewMode);
  showStatusToast('success', 'View mode changed', mode === 'owner' ? 'Owner view enabled.' : 'User preview enabled.');
  if (button.closest('[data-settings-view-mode]')) {
    // Update the same buttons in place; the next server page loads this mode.
    button.closest('[data-settings-view-mode]').querySelectorAll('[data-owner-mode]').forEach(item => {
      const active = item.dataset.ownerMode === viewMode;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    return;
  }
  void dispatchRoute({ force: true });
}

let navigationMounted = false;
export function initDashboard() {
  if (!els.home && !els.detail) return;
  if (!navigationMounted) {
    navigationMounted = true;
    document.addEventListener('click', handleHashTabNavigation);
    document.addEventListener('click', handleOwnerMode);
    document.addEventListener('click', handleChannelRefresh);
    window.addEventListener('popstate', () => void dispatchRoute());
    window.addEventListener('hashchange', () => void dispatchRoute());
  }
  void dispatchRoute({ force: true });
}
