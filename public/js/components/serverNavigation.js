// Navigation follows the URL, independently of feature content loaders.
export function syncServerNavigation() {
  if (!/^\/(dashboard|demo)\/server\/[^/]+\/?$/.test(location.pathname)) return;
  const section = hash => (hash === '#ai' ? 'ai-image-access' : hash.slice(1).toLowerCase() || 'overview');
  const current = section(location.hash);
  document.querySelectorAll('.dash-tabs a, .dash-side-nav a, .dash-mobile-drawer .dash-drawer-group a').forEach(link => {
    const url = new URL(link.href, location.origin);
    if (url.origin !== location.origin || url.pathname !== location.pathname) return;
    const selected = section(url.hash) === current;
    link.classList.toggle('is-active', selected);
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}
