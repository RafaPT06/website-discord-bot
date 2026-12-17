import { invalidateDashboardReads } from '../api.js';
import { escapeHtml, getServerGuildId } from '../utils.js';
import { mountFeatureNavigation, syncServerNavigation, getServerSection } from './serverNavigation.js';

const sameTarget = (a, b) => Boolean(a && b && a.guildId === b.guildId && a.host === b.host);

// Rendering is scoped to the current guild and host. A slow response from an
// old tab or replaced dashboard shell must never overwrite the selected page.
export function createFeatureRenderController({
  getTarget, load, isRendered, isError, renderLoading, renderPage, renderError,
  cacheData = false, invalidate,
}) {
  let active = null;
  let rendered = null;
  let failed = null;
  const pending = new Map();
  const cache = new Map();

  function loadOnce(guildId) {
    if (cacheData && cache.has(guildId)) return Promise.resolve(cache.get(guildId));
    if (pending.has(guildId)) return pending.get(guildId);
    const promise = Promise.resolve().then(() => load(guildId));
    pending.set(guildId, promise);
    const clear = () => { if (pending.get(guildId) === promise) pending.delete(guildId); };
    promise.then(data => {
      if (cacheData && pending.get(guildId) === promise) cache.set(guildId, data);
      clear();
    }, clear);
    return promise;
  }

  function sync({ retry = false } = {}) {
    const target = getTarget();
    if (!sameTarget(active?.target, target)) active = null;
    if (!sameTarget(rendered, target)) rendered = null;
    if (retry || !sameTarget(failed?.target, target)) failed = null;
    if (!target) return;
    if (active) return active.promise;
    if (sameTarget(rendered, target) && isRendered(target)) return;
    if (failed) {
      // The core dashboard can replace its loading card after a feature fails.
      // Restore the error without automatically starting another request.
      if (!isError(target)) renderError(target, failed.error);
      return;
    }

    const attempt = { target };
    active = attempt;
    const isCurrent = () => active === attempt && sameTarget(target, getTarget());
    renderLoading(target);
    attempt.promise = (async () => {
      try {
        const data = await loadOnce(target.guildId);
        if (!isCurrent()) return;
        renderPage(target, data);
        rendered = target;
      } catch (error) {
        if (!isCurrent()) return;
        failed = { target, error };
        renderError(target, error);
      } finally {
        if (active === attempt) active = null;
      }
    })();
    return attempt.promise;
  }

  function refresh(guildId, data) {
    const target = getTarget();
    if (!target || target.guildId !== guildId || data == null) return false;
    active = null;
    failed = null;
    pending.delete(guildId);
    if (cacheData) cache.set(guildId, data);
    renderPage(target, data);
    rendered = target;
    return true;
  }

  // A mutation can finish after the user leaves this feature. Invalidate the
  // original guild regardless, but only redraw if that guild is still active.
  function reload(guildId) {
    if (!guildId) return;
    invalidate?.(guildId);
    cache.delete(guildId);
    pending.delete(guildId);
    if (active?.target.guildId === guildId) active = null;
    if (rendered?.guildId === guildId) rendered = null;
    if (failed?.target.guildId === guildId) failed = null;
    if (getTarget()?.guildId === guildId) return sync();
  }

  return { sync, refresh, reload };
}

// All feature controllers share a single observer, navigation listener and
// queued pass; individual modules only supply their own data and page markup.
const features = new Map();
let observing = false;
let scheduled = false;

function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    const guildId = getServerGuildId();
    for (const [section, feature] of features) {
      mountFeatureNavigation(section, guildId);
      void feature.controller.sync();
    }
  }, 0);
}

function attachListeners() {
  if (observing) return;
  observing = true;
  const navigate = () => {
    for (const feature of features.values()) void feature.controller.sync({ retry: true });
    schedule();
  };
  window.addEventListener('hashchange', navigate);
  window.addEventListener('popstate', navigate);
  document.addEventListener('click', event => {
    for (const [section, feature] of features) {
      const link = event.target.closest('[data-' + section + '-tab]');
      const retry = event.target.closest(feature.retrySelector);
      if (!link && !retry) continue;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (link && !feature.isActive()) history.pushState(null, '', '#' + section);
      if (retry && feature.isActive()) void feature.controller.reload(getServerGuildId());
      else navigate();
      return;
    }
  }, true);
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
}

export function mountFeaturePage({
  section, label = getServerSection(section)?.label, loadingTitle, loadingMessage, errorTitle, load, invalidate, render,
  cacheData = false, pageSelector = '[data-' + section + '-page]',
  retrySelector = '[data-' + section + '-retry]', loadingMarkup, errorMarkup,
}) {
  const isActive = () => window.location.hash.toLowerCase() === '#' + section;
  const getTarget = () => {
    if (!isActive()) return null;
    const guildId = getServerGuildId();
    const host = document.querySelector('[data-server-tab-content]');
    return guildId && host?.isConnected ? { guildId, host } : null;
  };
  function updateChrome(host) {
    mountFeatureNavigation(section, getServerGuildId());
    syncServerNavigation();
    document.querySelectorAll('[data-dashboard-active-crumb]').forEach(crumb => { crumb.textContent = label; crumb.hidden = false; });
    document.querySelectorAll('[data-dashboard-active-separator]').forEach(separator => { separator.hidden = false; });
    host.dataset.activeSection = section;
  }
  const controller = createFeatureRenderController({
    getTarget,
    load, cacheData,
    invalidate(guildId) {
      invalidateDashboardReads(guildId);
      invalidate?.(guildId);
    },
    isRendered: ({ host }) => host.dataset.activeSection === section && Boolean(host.querySelector(pageSelector)),
    isError: ({ host }) => host.dataset.activeSection === section && Boolean(host.querySelector(retrySelector)),
    renderLoading({ host }) {
      updateChrome(host);
      host.innerHTML = loadingMarkup?.() ?? '<article class="dash-card"><span>' + escapeHtml(label) + '</span><h2>' + escapeHtml(loadingTitle) + '</h2><p>' + escapeHtml(loadingMessage) + '</p></article>';
    },
    renderPage({ guildId, host }, data) {
      updateChrome(host);
      render(host, guildId, data);
      document.title = label + ' — Meowz';
    },
    renderError({ host }, error) {
      updateChrome(host);
      host.innerHTML = errorMarkup?.(error) ?? '<article class="dash-card"><span>' + escapeHtml(label) + '</span><h2>' + escapeHtml(errorTitle) + '</h2><p>' + escapeHtml(error?.message || 'Try again later.') + '</p><button type="button" class="dash-save-btn" data-' + section + '-retry>Try Again</button></article>';
    },
  });
  features.set(section, { controller, isActive, retrySelector });
  attachListeners();
  schedule();
  return controller;
}
