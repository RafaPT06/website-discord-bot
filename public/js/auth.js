import { escapeHtml } from './utils.js';
import { MAIN_NAV_ITEMS, renderMainNavLink } from './components/navConfig.js';
import { setActiveRoute } from './navigation.js';
import { parseDashboardRoute } from './components/serverNavigation.js';
import { DEMO_USER, isDemoRoute } from './demoData.js';

function authAreaEls() { return Array.from(document.querySelectorAll('[data-auth-area]')); }
function authOnlyEls() { return document.querySelectorAll('[data-auth-only]'); }
function dashboardSectionEl() { return document.querySelector('[data-dashboard]'); }
function dashboardGuestEl() { return document.querySelector('[data-dashboard-guest]'); }
let activeUser = null;

function avatarUrl(user, size = 96) {
  if (!user?.id || !user?.avatar) return null;
  const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=${size}`;
}

function displayName(user) {
  return user?.globalName || user?.username || 'Discord User';
}

function usernameText(user) {
  return user?.username ? `@${user.username}` : '@discord';
}

function renderAvatar(user, className = 'nav-user-avatar', size = 96) {
  const image = avatarUrl(user, size);
  const name = displayName(user);
  const fallback = escapeHtml(name.slice(0, 1).toUpperCase() || 'U');

  if (!image) {
    return `<span class="${className} ${className}-fallback" aria-hidden="true">${fallback}</span>`;
  }

  return `<span class="${className}" aria-hidden="true"><img src="${escapeHtml(image)}" alt="" loading="lazy" /></span>`;
}

function setAuthOnlyVisible(isVisible) {
  document.body.classList.toggle('dashboard-signed-in', Boolean(isVisible));
  document.body.classList.toggle('dashboard-signed-out', !isVisible);
  authOnlyEls().forEach((el) => {
    el.hidden = !isVisible;
  });

  const dashboardSection = dashboardSectionEl();
  const dashboardGuest = dashboardGuestEl();
  // Local preferences are public; server pages still require authentication.
  const showSettings = parseDashboardRoute(window.location).settings === true;
  if (dashboardSection) dashboardSection.hidden = !isVisible && !showSettings;
  if (dashboardGuest) dashboardGuest.hidden = isVisible || showSettings;
}

function closeProfileMenus(exceptWrap = null) {
  document.querySelectorAll('.profile-menu-wrap').forEach((wrap) => {
    if (exceptWrap && wrap === exceptWrap) return;
    const menu = wrap.querySelector('[data-profile-menu]');
    const button = wrap.querySelector('[data-profile-toggle]');
    if (!menu || !button) return;
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  });
}

function toggleProfileMenu(button) {
  const wrap = button?.closest?.('.profile-menu-wrap');
  const menu = wrap?.querySelector('[data-profile-menu]');
  if (!menu || !button) return;
  const willOpen = menu.hidden;
  closeProfileMenus(wrap);
  menu.hidden = !willOpen;
  button.setAttribute('aria-expanded', String(willOpen));
}

function renderDashboard(user) {
  const dashboardSection = dashboardSectionEl();
  if (!dashboardSection) return;

  const name = displayName(user);
  const username = usernameText(user);
  const avatar = avatarUrl(user, 128);

  const title = dashboardSection.querySelector('[data-dashboard-title]');
  const avatarEl = dashboardSection.querySelector('[data-dashboard-avatar]');
  const nameEl = dashboardSection.querySelector('[data-dashboard-name]');
  const usernameEl = dashboardSection.querySelector('[data-dashboard-username]');
  const idEl = dashboardSection.querySelector('[data-dashboard-id]');

  if (title) title.textContent = `Welcome back, ${name}`;
  if (nameEl) nameEl.textContent = name;
  if (usernameEl) usernameEl.textContent = username;
  if (idEl) idEl.textContent = user?.id || '—';

  if (avatarEl) {
    avatarEl.textContent = avatar ? '' : (name.slice(0, 1).toUpperCase() || 'U');
    avatarEl.classList.toggle('has-image', Boolean(avatar));
    avatarEl.style.backgroundImage = avatar ? `url(${avatar})` : '';
  }
}

const settingsItem = MAIN_NAV_ITEMS.find(item => item.route === '/dashboard/settings');

function renderAccountIdentity(user, demo, avatarClass) {
  const name = escapeHtml(displayName(user));
  const subtitle = escapeHtml(demo ? 'Demo Mode' : usernameText(user));
  return `${renderAvatar(user, avatarClass)}<div class="site-account-identity"><strong>${name}</strong><span>${subtitle}</span></div>`;
}

function renderAccountActions(demo, { settings = true } = {}) {
  return `${settings ? renderMainNavLink(settingsItem, { demo, className: 'site-account-link' }) : ''}
    <a class="site-account-link logout-link" href="${demo ? '/' : '/auth/logout'}">${demo ? 'Exit Demo' : 'Logout'}</a>`;
}

function renderDesktopAccount(user, demo) {
  return `
    <div class="profile-menu-wrap">
      <button class="nav-user-button" type="button" data-profile-toggle aria-expanded="false" aria-controls="nav-profile-panel">
        ${renderAvatar(user)}
        <span class="nav-user-text"><span class="nav-user-name">${escapeHtml(displayName(user))}</span><span class="nav-user-subtitle">${escapeHtml(demo ? 'Demo Mode' : usernameText(user))}</span></span>
        <span class="profile-chevron" aria-hidden="true">⌄</span>
      </button>
      <div class="profile-dropdown site-account-panel" id="nav-profile-panel" data-profile-menu hidden>
        <div class="site-account-header">${renderAccountIdentity(user, demo, 'profile-dropdown-avatar')}</div>
        ${renderAccountActions(demo)}
      </div>
    </div>`;
}

function renderMobileAccount(user, demo) {
  return `<div class="site-account-panel">
    <div class="site-account-header">${renderAccountIdentity(user, demo, 'profile-dropdown-avatar')}</div>
    ${renderAccountActions(demo, { settings: false })}
  </div>`;
}

function renderAuthAreas(user, demo = false) {
  authAreaEls().forEach((area) => {
    const mobile = area.dataset.authScope === 'mobile';
    area.className = 'auth-area' + (user ? ' is-authenticated' : '') + (demo ? ' is-demo' : '');
    if (user) {
      area.innerHTML = mobile ? renderMobileAccount(user, demo) : renderDesktopAccount(user, demo);
      const toggle = area.querySelector('[data-profile-toggle]');
      toggle?.addEventListener('click', () => toggleProfileMenu(toggle));
    } else {
      area.innerHTML = `${mobile ? '' : renderMainNavLink(settingsItem, { className: 'nav-guest-settings' })}<a class="login-button" href="/auth/discord">Login with Discord</a>`;
    }
  });
  setActiveRoute();
}

function renderDemoUser() {
  activeUser = { ...DEMO_USER };
  setAuthOnlyVisible(true);
  document.body.classList.add('demo-mode');
  document.querySelectorAll('[data-route="/dashboard"]').forEach((link) => { link.href = '/demo/dashboard'; link.hidden = false; });
  renderDashboard(activeUser);
  const dashboardGuest = dashboardGuestEl();
  if (dashboardGuest) {
    dashboardGuest.hidden = true;
    dashboardGuest.setAttribute('aria-hidden', 'true');
  }
  renderAuthAreas(activeUser, true);
}

function renderLoggedOut() {
  activeUser = null;
  setAuthOnlyVisible(false);
  renderAuthAreas(null);
}

function renderLoggedIn(user) {
  activeUser = user;
  setAuthOnlyVisible(true);
  renderDashboard(user);
  renderAuthAreas(user);
}

export async function initAuth() {
  if (!authAreaEls().length) return { authenticated: false, user: null, demo: false };

  if (isDemoRoute()) {
    renderDemoUser();
    window.dispatchEvent(new CustomEvent('meowz:auth-ready', { detail: { authenticated: false, user: DEMO_USER, demo: true } }));
    return { authenticated: false, user: DEMO_USER, demo: true };
  }

  try {
    const res = await fetch('/api/me', { credentials: 'include' });
    const data = await res.json();

    if (data?.authenticated && data?.user) {
      renderLoggedIn(data.user);
      window.dispatchEvent(new CustomEvent('meowz:auth-ready', { detail: { authenticated: true, user: data.user } }));
      return { authenticated: true, user: data.user };
    }

    renderLoggedOut();
    window.dispatchEvent(new CustomEvent('meowz:auth-ready', { detail: { authenticated: false, user: null } }));
    return { authenticated: false, user: null };
  } catch {
    renderLoggedOut();
    window.dispatchEvent(new CustomEvent('meowz:auth-ready', { detail: { authenticated: false, user: null } }));
    return { authenticated: false, user: null };
  }
}

document.addEventListener('click', (event) => {
  const menuWrap = event.target.closest?.('.profile-menu-wrap');
  if (!menuWrap) closeProfileMenus();
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const openMenu = document.querySelector('[data-profile-menu]:not([hidden])');
  if (!openMenu) return;
  const toggle = openMenu.closest('.profile-menu-wrap')?.querySelector('[data-profile-toggle]');
  closeProfileMenus();
  toggle?.focus({ preventScroll: true });
});

document.addEventListener('focusin', (event) => {
  if (!event.target.closest?.('.profile-menu-wrap')) closeProfileMenus();
});

export function getActiveUser() {
  return activeUser;
}
