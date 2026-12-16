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

// Canonical comparison for JSON-shaped settings and preview payloads.
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
