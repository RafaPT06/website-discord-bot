import { escapeHtml } from '../utils.js';
import { textChannels, normalizeChannelValue } from './forms.js';

/** Display configuration, never a claim about bot connectivity or message delivery. */
export function configuredChannelLabel(server, value) {
  const saved = String(value ?? '').trim();
  if (!saved) return 'Not selected';
  const channel = textChannels(server).find(item => item.id === saved || normalizeChannelValue(item.name) === normalizeChannelValue(saved));
  return channel ? `#${channel.name}` : `Configured channel (${saved})`;
}

export function configurationStatusRow(label, enabled, { key = '', detail = '', log = false } = {}) {
  return `<div class="dash-config-status${log ? ' dash-log-status' : ''} ${enabled ? 'on' : 'off'}" data-setting-status="${escapeHtml(key)}">
    <div class="dash-config-status-copy"><span>${escapeHtml(label)}</span>${detail ? `<small>${escapeHtml(detail)}</small>` : ''}</div>
    <strong>${enabled ? 'Enabled' : 'Disabled'}</strong>
  </div>`;
}
