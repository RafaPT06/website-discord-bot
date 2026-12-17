import { featureDrafts } from './components/featureDrafts.js';
import { createDashboardDrafts } from './components/dashboardDrafts.js';
import { getFormValues, payloadForSection, readStoredSettings, writeStoredSettings } from './components/dashboardSettings.js';
import { updateStatusBadge } from './components/dashboardCards.js';
import { syncServerNavigation, normalizeServerSection as normalizeSection, serverSectionTitle as sectionTitle, getServerSection, parseDashboardRoute, createDashboardRouteDispatcher, serverNavigationItems } from './components/serverNavigation.js';
import {
  simulationPanel, welcomePreview as renderWelcomePreview, livePreviewShell,
  buildWelcomePreviewPayload, levelPreviewStats, renderLevelPreviewMeta, buildLevelPreviewPayload,
} from './components/dashboardPreviews.js';
import { createLivePreviewController } from './components/livePreviewController.js';
import { renderAiPage } from './pages/dashboard/AiImageAccess.js';
import { renderSettingsView } from './pages/dashboard/Settings.js';
import { renderLogsPage, renderLogsStatus } from './pages/dashboard/Logs.js';
import { renderModerationPage, renderModerationStatus } from './pages/dashboard/Moderation.js';
import { renderLevelingPage } from './pages/dashboard/Leveling.js';
import { renderWelcomePage } from './pages/dashboard/Welcome.js';
import { renderOverviewPage } from './pages/dashboard/Overview.js';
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
import { isDemoRoute } from './demoData.js';
import { applyTheme as applyStoredTheme, setStoredTheme } from './components/theme.js';

const els = {
  home: document.querySelector('[data-dashboard-home]'),
  detail: document.querySelector('[data-server-detail]'),
  detailContent: document.querySelector('[data-server-detail-content]'),
};

const OWNER_VIEW_STORAGE_KEY = 'meowzDashboardViewMode';
const DASHBOARD_PREFS_KEY = 'meowzDashboardPreferences';
const VALID_THEMES = new Set(['dark', 'light']);
const VALID_LANGUAGES = new Set(['en', 'pt', 'es', 'de', 'fr']);
let viewMode = localStorage.getItem(OWNER_VIEW_STORAGE_KEY) === 'owner' ? 'owner' : 'user';
const serverData = createDashboardServerData({
  getServer: getDashboardServer,
  getSettings: getServerSettings,
  getLevelingResources: loadLevelingResources,
});
let serverRenderNonce = 0;
let activeServerShellId = null;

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
  save: saveDirtyTabs, renderBar: globalSaveBarHtml,
} = settingsDrafts;

function renderGlobalSaveBar(guildId) {
  const host = document.querySelector('[data-server-save-host]');
  if (!host || activeServerShellId !== guildId) return;
  host.innerHTML = globalSaveBarHtml(guildId);
}
featureDrafts.subscribe(renderGlobalSaveBar);

function syncSectionStatus(form, section) {
  if (!form) return;
  const names = section === 'welcome' ? ['welcomeEnabled', 'goodbyeEnabled'] : ['enabled'];
  for (const name of names) {
    const input = form.querySelector(`input[name="${name}"]`);
    const status = input?.closest('.dash-card')?.querySelector('.dash-card-head .status');
    if (input) updateStatusBadge(status, input.checked);
  }
}

function isDemoMode() { return isDemoRoute(); }
function dashboardBase() { return isDemoMode() ? '/demo/dashboard' : '/dashboard'; }
function settingsPath() { return isDemoMode() ? '/demo/settings' : '/dashboard/settings'; }
function demoBadge() { return isDemoMode() ? '<div class="demo-banner" role="status"><strong>Demo Mode</strong><span>Read-only preview using fake data. Real changes are disabled.</span></div>' : ''; }
function readOnlyDemoToast() { showStatusToast('info', 'Demo mode is read-only', 'Real changes are disabled in preview mode.'); }

function readDashboardPrefs() {
  try {
    const prefs = JSON.parse(localStorage.getItem(DASHBOARD_PREFS_KEY) || '{}');
    return {
      theme: VALID_THEMES.has(prefs.theme) ? prefs.theme : (localStorage.getItem('meowzTheme') || 'dark'),
      language: VALID_LANGUAGES.has(prefs.language) ? prefs.language : 'en',
      compactCards: Boolean(prefs.compactCards),
    };
  } catch {
    return { theme: localStorage.getItem('meowzTheme') || 'dark', language: 'en', compactCards: false };
  }
}
function writeDashboardPrefs(next) {
  const prefs = { ...readDashboardPrefs(), ...next };
  localStorage.setItem(DASHBOARD_PREFS_KEY, JSON.stringify(prefs));
  setStoredTheme(prefs.theme);
  return prefs;
}
function applyTheme(theme = readDashboardPrefs().theme) {
  return applyStoredTheme(theme);
}
applyTheme();

function routeInfo() { return parseDashboardRoute(window.location); }

function activeUser() { return getActiveUser?.() || null; }
function isAuthenticated() { return Boolean(activeUser()) && !isDemoMode(); }
function canAccessProtected() { return isDemoMode() || isAuthenticated(); }
function activeName() { const u = activeUser(); return u?.globalName || u?.username || 'Rafa'; }
function activeUsername() { const u = activeUser(); return u?.username ? `@${u.username}` : '@atuaprima_'; }
function userAvatarUrl(user = activeUser(), size = 96) {
  if (!user?.id || !user?.avatar) return null;
  const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=${size}`;
}
function avatarHtml(className = 'dash-user-avatar') {
  const u = activeUser();
  const img = userAvatarUrl(u, 128);
  const letter = escapeHtml(activeName().slice(0, 1).toUpperCase() || 'U');
  return img ? `<span class="${className}"><img src="${escapeHtml(img)}" alt="" /></span>` : `<span class="${className}">${letter}</span>`;
}

const livePreviews = createLivePreviewController({ request: requestDashboardPreview });

function previewIdentity() {
  const user = activeUser();
  return { userName: activeName(), userId: user?.id || null, avatarUrl: userAvatarUrl(user, 256), demo: isDemoMode() };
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
function updateWelcomePreview(server, form) {
  const settings = getFormValues(form);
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
function updateLevelingPreview(server, form) {
  const host = form.querySelector('[data-live-preview="level-up"]');
  const meta = form.querySelector('[data-level-preview-meta]');
  if (!host || !meta) return;
  const settings = getFormValues(form);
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
  if (!form) return;
  const refreshFormPreview = () => {
    form.querySelectorAll('textarea[maxlength]').forEach((textarea) => {
      const counter = form.querySelector(`[data-count-for="${textarea.name}"]`);
      if (counter) counter.textContent = textarea.value.length;
    });
    const values = getFormValues(form);
    setDraft(server.id, section, payloadForSection(section, values));
    syncSectionStatus(form, section);
    if (section === 'welcome') updateWelcomePreview(server, form);
    if (section === 'leveling') updateLevelingPreview(server, form);
    if (section === 'logs') {
      const host = form.querySelector('[data-logs-status]');
      if (host) host.innerHTML = renderLogsStatus(server, values);
    }
    if (section === 'moderation') {
      const host = form.closest('[data-moderation-page]')?.querySelector('[data-moderation-status]');
      if (host) host.innerHTML = renderModerationStatus(server, values);
    }
  };
  syncSectionStatus(form, section);
  form.addEventListener('input', refreshFormPreview);
  form.addEventListener('change', refreshFormPreview);
  form.querySelectorAll('[data-insert-variable]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.insertTarget || 'welcomeMessage';
      const textarea = form.querySelector(`textarea[name="${CSS.escape(target)}"]`);
      if (!textarea) return;
      const v = btn.dataset.insertVariable || '';
      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? textarea.value.length;
      if (textarea.maxLength >= 0 && textarea.value.length - (end - start) + v.length > textarea.maxLength) {
        showStatusToast('info', 'Message limit reached', 'Remove some text before inserting this variable.');
        return;
      }
      textarea.value = `${textarea.value.slice(0,start)}${v}${textarea.value.slice(end)}`;
      textarea.focus(); textarea.selectionStart = textarea.selectionEnd = start + v.length;
      textarea.dispatchEvent(new Event('input', { bubbles:true }));
    });
  });
  if (section === 'leveling') mountLevelingRoleManager(form, {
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
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveDirtyTabs(server.id);
  });
  refreshFormPreview();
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
function settingsPage(data = {}) {
  const prefs = readDashboardPrefs();
  return renderSettingsView(prefs, { isOwner: Boolean(data.isOwner), authenticated: Boolean(data.authenticated || activeUser()), demo: isDemoMode(), ownerToggle });
}

function attachDashboardSettings() {
  const form = document.querySelector('[data-dashboard-settings]');
  if (!form) return;
  form.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const theme = VALID_THEMES.has(btn.dataset.themeChoice) ? btn.dataset.themeChoice : 'dark';
      writeDashboardPrefs({ theme });
      form.querySelectorAll('[data-theme-choice]').forEach((item) => item.classList.toggle('is-active', item === btn));
      showStatusToast('success', 'Theme updated', `${theme === 'dark' ? 'Dark' : 'Light'} mode selected.`);
    });
  });
  form.querySelector('select[name="language"]')?.addEventListener('change', (event) => {
    const language = VALID_LANGUAGES.has(event.target.value) ? event.target.value : 'en';
    writeDashboardPrefs({ language });
    showStatusToast('success', 'Language saved', 'Translations can be connected later.');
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
  const authenticated = isAuthenticated();
  els.home.innerHTML = shell({ active: 'Settings', section: 'settings', content: loadingCard('Loading settings...') });

  if (!authenticated && !isDemoMode()) {
    els.home.innerHTML = shell({ active: 'Settings', section: 'settings', content: settingsPage({ authenticated: false, isOwner: false }) });
    attachDashboardSettings();
    return;
  }

  try {
    const data = await loadDirectory();
    if (renderNonce !== serverRenderNonce) return;
    els.home.innerHTML = shell({ active: 'Settings', section: 'settings', showOwnerToggle: false, isOwner: Boolean(data.isOwner), content: settingsPage({ ...data, authenticated: true }) });
    attachDashboardSettings();
  } catch (err) {
    if (renderNonce !== serverRenderNonce) return;
    els.home.innerHTML = shell({ active: 'Settings', section: 'settings', content: settingsPage({ authenticated: true, isOwner: false }) });
    attachDashboardSettings();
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
function attachSimulationControls(server) {
  const host = document.querySelector('[data-server-tab-content]');
  if (!host || host.dataset.simulationsAttached === 'true') return;
  host.dataset.simulationsAttached = 'true';
  host.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-simulation-event]');
    if (!button || !host.contains(button)) return;
    if (isDemoMode()) { readOnlyDemoToast(); return; }
    const panel = button.closest('[data-simulation-panel]');
    const result = panel?.querySelector('[data-simulation-result]');
    const simulationEvent = button.dataset.simulationEvent;
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Running...';
    panel?.querySelectorAll('[data-simulation-event]').forEach((item) => { if (item !== button) item.disabled = true; });
    try {
      const state = serverDraftState(server.id);
      if (state.dirty.size) showStatusToast('info', 'Using saved settings', 'Save pending changes first when you want the Discord simulation to use them.');
      const data = await simulateDashboardEvent(server.id, simulationEvent);
      if (result) {
        result.hidden = false;
        result.className = 'dash-simulation-result is-success';
        result.textContent = data.message || 'Simulation completed.';
      }
      showStatusToast('success', 'Simulation completed', data.message || 'The bot completed the test.');
    } catch (err) {
      if (result) {
        result.hidden = false;
        result.className = 'dash-simulation-result is-error';
        result.textContent = err.message || 'Simulation failed.';
      }
      showStatusToast('error', 'Simulation failed', err.message || 'Could not run the test event.');
    } finally {
      button.textContent = original;
      panel?.querySelectorAll('[data-simulation-event]').forEach((item) => { item.disabled = false; });
    }
  });
}

function attachActiveSection(server, active) {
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
  attachSimulationControls(server);
  if (active === 'ai-image-access') attachAiPage(server);
  if (active === 'moderation') attachModerationAccess(server);
  const form = document.querySelector(`[data-settings-form="${CSS.escape(active)}"]`);
  if (form) syncSectionStatus(form, active);
}

async function renderServerPage(id, section = 'overview') {
  if (!els.detailContent || !els.detail) return;
  livePreviews.cancelAll();
  if (els.home) els.home.hidden = true;
  els.detail.hidden = false;
  const active = normalizeSection(section);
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
  void dispatchRoute({ force: true });
}

let navigationMounted = false;
export function initDashboard() {
  if (!els.home && !els.detail) return;
  if (!navigationMounted) {
    navigationMounted = true;
    document.addEventListener('click', handleHashTabNavigation);
    document.addEventListener('click', handleOwnerMode);
    window.addEventListener('popstate', () => void dispatchRoute());
    window.addEventListener('hashchange', () => void dispatchRoute());
  }
  void dispatchRoute({ force: true });
}
