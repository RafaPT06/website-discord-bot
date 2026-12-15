import { escapeHtml } from '../utils.js';

// The optional aside is trusted markup from a component or a fixed action button.
// All heading text is escaped here, so callers should pass raw strings.
export function cardHeader(eyebrow, title, description, aside = '') {
  return `<div class="dash-card-head"><div><span>${escapeHtml(eyebrow)}</span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p></div>${aside}</div>`;
}

export function statusBadge(enabled, disabledClass = '') {
  return `<b class="status ${enabled ? 'enabled' : disabledClass}">${enabled ? 'Enabled' : 'Disabled'}</b>`;
}

export function countBadge(value) {
  return `<b>${escapeHtml(String(value))}</b>`;
}

export function infoRow(label, value) {
  return `<div class="dash-info-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`;
}
