import { initTheme } from './components/theme.js';
import { initI18n } from './components/i18n.js';
import { initCustomSelects } from './components/customSelect.js';
import { initSiteUpdateMonitor } from './components/siteUpdate.js';
import { mountNavbar } from './components/navbar.js';
import { initAuth } from './auth.js';
import { initNavigation } from './navigation.js';
import { initStatusToasts } from './toast.js';

function setFooterYear() {
  document.querySelectorAll('[data-footer-year]').forEach((el) => {
    el.textContent = new Date().getFullYear();
  });
}

async function bootPublicModules() {
  const jobs = [];

  if (document.querySelector('[data-stat]') || document.querySelector('[data-status-pill]')) {
    jobs.push(import('./stats.js').then(({ initStats }) => initStats()));
  }

  if (document.querySelector('[data-commands-body]')) {
    jobs.push(Promise.all([
      import('./pageModal.js'),
      import('./documentation.js'),
    ]).then(([modal, docs]) => {
      modal.initPageModal();
      docs.initDocumentation();
    }));
  }

  if (document.querySelector('[data-changelog-list]') || document.querySelector('[data-changelog]')) {
    jobs.push(import('./changelog.js').then(({ loadChangelog }) => loadChangelog()));
  }

  await Promise.allSettled(jobs);
}

async function bootDashboardModules() {
  if (document.querySelector('[data-dashboard]') || document.querySelector('[data-dashboard-guest]')) {
    await Promise.allSettled([Promise.all([
      import('./dashboard.js'),
      import('./components/dashboardDialogMarkup.js'),
      import('./components/dashboardDialog.js'),
    ]).then(([dashboard, dialogMarkup, dialog]) => {
      dialogMarkup.initDashboardDialogMarkup();
      dialog.initDashboardDialog();
      dashboard.initDashboard();
    })]);
  }
}

async function boot() {
  initTheme();
  initI18n();
  initCustomSelects();
  mountNavbar();
  initNavigation();
  setFooterYear();
  initStatusToasts();
  // Public content does not need the session check. Protected dashboard modules
  // still wait for auth to finish before they are initialized.
  const publicModules = bootPublicModules();
  await initAuth();
  await Promise.all([publicModules, bootDashboardModules()]);
  initSiteUpdateMonitor();
}

boot();
