function getNavEls() {
  return {
    toggle: document.querySelector('[data-menu-toggle]'),
    dialog: document.querySelector('[data-mobile-nav-dialog]'),
    surface: document.querySelector('[data-mobile-nav-surface]'),
  };
}

function normalizeRoute(pathname = window.location.pathname) {
  if (pathname === '/' || pathname === '') return '/';
  if (pathname === '/demo') return '/dashboard';
  if (pathname.startsWith('/demo/server/') || pathname.startsWith('/demo/dashboard')) return '/dashboard';
  if (pathname.startsWith('/dashboard/server/')) return '/dashboard';
  if (pathname === '/demo/settings') return '/dashboard/settings';
  if (pathname === '/dashboard/settings') return '/dashboard/settings';
  return pathname.replace(/\/$/, '');
}

let lastFocusedMenuTrigger = null;

function setDialogOpenState(isOpen) {
  const { toggle } = getNavEls();
  toggle?.classList.toggle('is-open', isOpen);
  toggle?.setAttribute('aria-expanded', String(isOpen));
  document.body.classList.toggle('menu-open', isOpen);
}

function closeMobileMenu() {
  const { dialog } = getNavEls();
  if (!dialog?.open) {
    setDialogOpenState(false);
    return;
  }
  dialog.classList.remove('is-open');
  setDialogOpenState(false);
  dialog.close();
  if (lastFocusedMenuTrigger?.getClientRects().length) lastFocusedMenuTrigger.focus({ preventScroll: true });
}

function openMobileMenu() {
  const { toggle, dialog } = getNavEls();
  if (!dialog) return;
  lastFocusedMenuTrigger = toggle || document.activeElement;
  if (!dialog.open) dialog.showModal();
  dialog.classList.add('is-open');
  setDialogOpenState(true);
  dialog.querySelector('[data-menu-close]')?.focus?.({ preventScroll: true });
}

export function setActiveRoute() {
  const path = normalizeRoute();
  document.querySelectorAll('[data-route]').forEach((link) => {
    const active = link.dataset.route === path;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

export function initNavigation() {
  setActiveRoute();
  const { toggle, dialog, surface } = getNavEls();

  toggle?.addEventListener('click', () => {
    if (dialog?.open) closeMobileMenu();
    else openMobileMenu();
  });

  dialog?.addEventListener('click', (event) => {
    if (!surface?.contains(event.target) || event.target.closest('a[href], [data-menu-close]')) closeMobileMenu();
  });

  dialog?.addEventListener('cancel', (event) => { event.preventDefault(); closeMobileMenu(); });
  dialog?.addEventListener('close', () => {
    if (!dialog.open) { dialog.classList.remove('is-open'); setDialogOpenState(false); }
  });
  matchMedia('(min-width: 821px)').addEventListener('change', (event) => {
    if (event.matches && dialog?.open) closeMobileMenu();
  });
}
