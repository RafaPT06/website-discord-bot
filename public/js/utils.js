export function formatNumber(value) {
  if (typeof value !== 'number') return '—';
  return new Intl.NumberFormat('en-US').format(value);
}

export function setText(el, value) {
  if (el) el.textContent = value;
}

export function escapeHtml(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

export function isMobileScreen() {
  return window.matchMedia('(max-width: 720px)').matches;
}

export function isSmallPaginationScreen() {
  return window.matchMedia('(max-width: 520px)').matches;
}

// Resolve the current server for canonical and legacy demo dashboard URLs.
// A malformed percent-encoded ID must not crash feature navigation.
export function getServerGuildId(pathname = window.location.pathname) {
  const match = pathname.match(/^\/(?:dashboard|demo(?:\/dashboard)?)\/server\/([^/]+)(?:\/[^/]+)?\/?$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}
