import { escapeHtml } from '../utils.js';
import { textChannels, normalizeChannelValue } from './forms.js';

const SECTIONS = ['welcome', 'leveling', 'logs', 'moderation'];
const FEATURES = [
  { key: 'welcome', section: 'welcome', label: 'Welcome messages', toggle: 'welcomeEnabled' },
  { key: 'goodbye', section: 'welcome', label: 'Goodbye messages', toggle: 'goodbyeEnabled' },
  { key: 'leveling', section: 'leveling', label: 'Leveling', toggle: 'enabled' },
  { key: 'logs', section: 'logs', label: 'Logging', toggle: 'enabled' },
  { key: 'moderation', section: 'moderation', label: 'Moderation', toggle: 'enabled' },
];

const LABELS = { enabled: 'Enabled', disabled: 'Disabled', review: 'Review', unavailable: 'Unavailable' };

function destination(server, value, { optional = false } = {}) {
  const saved = String(value ?? '').trim();
  if (!saved) return { state: optional ? 'enabled' : 'review', detail: optional ? 'No announcement channel selected (optional).' : 'Select a destination channel.' };
  const channels = textChannels(server);
  const known = channels.find(channel => channel.id === saved || normalizeChannelValue(channel.name) === normalizeChannelValue(saved));
  if (known) return { state: 'enabled', detail: '#' + known.name };
  if (channels.length) return { state: 'review', detail: 'Saved destination is missing from the loaded channel list.' };
  return { state: 'enabled', detail: 'Destination selected; channel list unavailable.' };
}

function settingsStatus(server, feature, settings) {
  if (typeof settings?.[feature.toggle] !== 'boolean') return { state: 'unavailable', detail: 'Saved settings could not be verified.' };
  if (!settings[feature.toggle]) return { state: 'disabled', detail: 'This feature is turned off.' };
  if (feature.key === 'welcome' || feature.key === 'goodbye') {
    return destination(server, settings[feature.key + 'ChannelId']);
  }
  if (feature.key === 'leveling') {
    return destination(server, settings.channelId, { optional: true });
  }
  if (feature.key === 'logs') {
    const events = [settings.messageEvents, settings.memberEvents, settings.moderationEvents, settings.voiceEvents];
    if (events.every(value => value === false)) return { state: 'review', detail: 'Select at least one log event.' };
    if (!events.some(value => value === true)) return { state: 'unavailable', detail: 'Saved log events could not be verified.' };
    return destination(server, settings.channelId);
  }
  const rules = [settings.warningsEnabled, settings.automodEnabled, settings.antiSpam, settings.linkFilter, settings.inviteFilter];
  if (settings.automodEnabled === true && !String(settings.blockedWords ?? '').split(/[\n,]/).some(word => word.trim())) {
    return { state: 'review', detail: 'Blocked-word checks are on but no words are configured.' };
  }
  if (rules.every(value => value === false)) return { state: 'review', detail: 'Select at least one moderation rule.' };
  if (!rules.some(value => value === true)) return { state: 'unavailable', detail: 'Saved moderation rules could not be verified.' };
  return { state: 'enabled', detail: 'At least one moderation rule is selected.' };
}

/** Resolve independently: a failed read never marks a feature off or configured. */
export async function runServerSetupCheck(server, loadSettings) {
  const entries = await Promise.all(SECTIONS.map(async section => {
    try {
      const result = await loadSettings(server.id, section, { force: true });
      if (result?.ok !== true || result.fallback || (result.guildId != null && String(result.guildId) !== String(server.id))
          || !result.settings || typeof result.settings !== 'object' || Array.isArray(result.settings)) return [section, null];
      return [section, result.settings];
    } catch { return [section, null]; }
  }));
  const saved = Object.fromEntries(entries);
  return FEATURES.map(feature => ({ ...feature, ...settingsStatus(server, feature, saved[feature.section]) }));
}

export function renderSetupCheckResults(rows, navigation) {
  const hrefs = new Map(navigation.map(item => [item.key, item.href]));
  return rows.map(row => {
    const href = hrefs.get(row.section);
    return `<div class="dash-setup-row" data-setup-feature="${escapeHtml(row.key)}">
      <div class="dash-setup-copy"><strong>${escapeHtml(row.label)}</strong><small>${escapeHtml(row.detail)}</small></div>
      <span class="dash-setup-status is-${escapeHtml(row.state)}" data-setup-state="${escapeHtml(row.state)}">${escapeHtml(LABELS[row.state])}</span>
      ${href ? `<a class="dash-setup-link" href="${escapeHtml(href)}" aria-label="Edit ${escapeHtml(row.label)}">Edit <span aria-hidden="true">›</span></a>` : ''}
    </div>`;
  }).join('');
}
