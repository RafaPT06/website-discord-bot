import { escapeHtml } from '../utils.js';

// Only the heading level may vary; all visible text is escaped.
export function headingCopy(eyebrow, title, description, { feature = false } = {}) {
  const tag = feature ? 'h2' : 'h1';
  return `<span>${escapeHtml(eyebrow)}</span><${tag}>${escapeHtml(title)}</${tag}><p>${escapeHtml(description)}</p>`;
}

// The optional aside is trusted markup from a component or a fixed action button.
// All heading text is escaped here, so callers should pass raw strings.
export function cardHeader(eyebrow, title, description, aside = '') {
  return `<div class="dash-card-head"><div>${headingCopy(eyebrow, title, description, { feature: true })}</div>${aside}</div>`;
}

export function statusBadge(enabled) {
  return `<b class="status ${enabled ? 'enabled' : 'disabled'}">${enabled ? 'Enabled' : 'Disabled'}</b>`;
}

export function updateStatusBadge(element, enabled) {
  if (!element) return;
  element.textContent = enabled ? 'Enabled' : 'Disabled';
  element.classList.toggle('enabled', Boolean(enabled));
  element.classList.toggle('disabled', !enabled);
}

export function countBadge(value) {
  return `<b>${escapeHtml(String(value))}</b>`;
}

export function infoRow(label, value) {
  return `<div class="dash-info-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`;
}
