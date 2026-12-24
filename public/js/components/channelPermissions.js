// Mirror the bot's delivery requirements for advisory UI hints only.
// An absent, incomplete or stale snapshot is unknown, never a denial.
const LABELS = Object.freeze({
  ViewChannel: 'View Channel',
  SendMessages: 'Send Messages',
  EmbedLinks: 'Embed Links',
  AttachFiles: 'Attach Files',
});
const BASE = Object.freeze(['ViewChannel', 'SendMessages']);
export const CHANNEL_PERMISSIONS = Object.freeze({
  text: BASE,
  embed: Object.freeze([...BASE, 'EmbedLinks']),
  card: Object.freeze([...BASE, 'AttachFiles']),
  attachmentEmbed: Object.freeze([...BASE, 'EmbedLinks', 'AttachFiles']),
});
export const welcomeChannelPermissions = style => style === 'Text only' ? CHANNEL_PERMISSIONS.text : CHANNEL_PERMISSIONS.card;

export function normalizeBotPermissions(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const keys = Object.keys(LABELS);
  if (!keys.every(key => typeof value[key] === 'boolean')) return null;
  return Object.fromEntries(keys.map(key => [key, value[key]]));
}

export function channelPermissionHint(snapshot, requirements) {
  if (!requirements?.length) return '';
  const permissions = normalizeBotPermissions(snapshot);
  if (!permissions) return 'Bot permissions unknown';
  const missing = requirements.filter(key => permissions[key] !== true);
  return missing.length ? 'Missing bot permissions: ' + missing.map(key => LABELS[key]).join(', ') : '';
}

export function channelOptionText(label, hint) {
  return hint ? label + ' — ' + hint : label;
}

// Change the text and advisory hint without replacing options or changing
// selection, so unsaved welcome/goodbye values survive a style switch.
export function updateChannelOptionPermissions(select, requirements) {
  if (!select) return;
  for (const option of select.options) {
    if (!Object.hasOwn(option.dataset, 'channelLabel') || !option.dataset.botPermissions) continue;
    let snapshot = null;
    try { snapshot = JSON.parse(option.dataset.botPermissions); } catch { /* unknown */ }
    const hint = channelPermissionHint(snapshot, requirements);
    const text = channelOptionText(option.dataset.channelLabel, hint);
    if (option.dataset.channelHint !== hint) option.dataset.channelHint = hint;
    if (option.textContent !== text) option.textContent = text;
  }
}
