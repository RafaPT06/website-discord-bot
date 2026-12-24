import { cardHeader, editorPair, infoRow, statusBadge } from '../../components/dashboardCards.js';
import { configuredChannelLabel, configurationStatusRow } from '../../components/configurationStatus.js';
import { escapeHtml } from '../../utils.js';
import { CHANNEL_PERMISSIONS } from '../../components/channelPermissions.js';
import { switchField, switchGroup, channelSelectField, textareaField, saveBtn } from '../../components/forms.js';
import { renderAccessCard } from '../../components/accessList.js';

const RULES = [
  { key: 'warningsEnabled', alias: 'warnings', title: 'Warning system', label: 'Warning system', description: 'Allow moderators to warn users.' },
  { key: 'automodEnabled', title: 'Blocked words', label: 'Blocked words', description: 'Enable blocked word checks.' },
  { key: 'antiSpam', title: 'Anti-spam', label: 'Anti-spam', description: 'Detect repeated messages automatically.' },
  { key: 'linkFilter', alias: 'antiLinks', title: 'Link filter', label: 'Link filter', description: 'Block links from non-trusted users.' },
  { key: 'inviteFilter', alias: 'antiInvites', title: 'Invite filter', label: 'Invite filter', description: 'Block Discord invite links.' },
];

export function renderModerationStatus(server, settings) {
  const enabled = Boolean(settings.enabled);
  const wordCount = String(settings.blockedWords || '').split(/[\n,]/).map(word => word.trim()).filter(Boolean).length;
  const rows = RULES.map(rule => {
    const selected = Boolean(settings[rule.key] ?? settings[rule.alias]);
    const needsWords = rule.key === 'automodEnabled';
    const detail = selected && !enabled ? 'Selected; moderation is off.' : selected && needsWords && !wordCount ? 'No blocked words configured.' : needsWords && wordCount ? `${wordCount} configured` : '';
    return configurationStatusRow(rule.title, enabled && selected && (!needsWords || wordCount > 0), { key: rule.key, detail });
  }).join('');
  return `<div class="dash-config-destination">${infoRow('Mod log destination', configuredChannelLabel(server, settings.modLogChannelId ?? settings.channel))}</div>
    <div class="dash-config-status-grid">${rows}</div>`;
}

/** Moderation settings and access management stay separate forms. */
export function renderModerationPage(server, s, { simulationPanel }) {
  const settings = `<form class="dash-card dash-form-card" data-settings-form="moderation" data-guild-id="${escapeHtml(server.id)}">
    ${cardHeader('', 'Moderation settings', 'Configure warnings and message filters.', statusBadge(s.enabled))}
    ${switchField('enabled', s.enabled, 'Enable moderation tools', 'Turn on configurable moderation features.')}<hr/>
    ${channelSelectField(server, 'modLogChannelId', 'Mod log channel', s.modLogChannelId ?? s.channel, 'mod-logs', CHANNEL_PERMISSIONS.embed)}
    ${switchGroup('Moderation rules', RULES.map(rule => switchField(rule.key, s[rule.key] ?? s[rule.alias], rule.label, rule.description)))}
    ${textareaField('blockedWords', 'Blocked words', s.blockedWords || '', 500)}
    <small class="preview-note">Separate blocked words with commas or line breaks.</small>
    ${saveBtn()}
  </form>`;
  const status = `<article class="dash-card dash-editor-preview">
    ${cardHeader('', 'Rule status', 'Based on the current settings. Save changes to apply them.')}
    <div data-moderation-status aria-live="polite">${renderModerationStatus(server, s)}</div>
  </article>`;
  return `<section class="dash-feature-editor" data-moderation-page>
    ${editorPair(settings, status)}
    ${editorPair(renderAccessCard('moderation', { title: 'Trusted users', description: 'Manage additional users who can bypass moderation filters.', loading: 'Loading bypass list...' }), simulationPanel('Simulate automod', 'Send a safe automod test embed. It does not delete a message or punish a member.', [{ event: 'moderation', label: 'Simulate Automod', primary: true }]))}
  </section>`;
}
