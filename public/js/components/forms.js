import { escapeHtml } from '../utils.js';
import { normalizeBotPermissions, channelPermissionHint, channelOptionText } from './channelPermissions.js';

export function switchField(name, checked, label, desc) {
  return `<label class="dash-switch"><input type="checkbox" name="${escapeHtml(name)}" ${checked ? 'checked' : ''}/><i></i><span><strong>${escapeHtml(label)}</strong><small>${escapeHtml(desc)}</small></span></label>`;
}

/** Group related switches without changing their form names or values. */
export function switchGroup(label, fields) {
  return `<fieldset class="dash-option-list"><legend>${escapeHtml(label)}</legend>${fields.join('')}</fieldset>`;
}

export function textField(name, label, value, placeholder='') {
  return `<label class="dash-field"><span>${escapeHtml(label)}</span><input name="${escapeHtml(name)}" value="${escapeHtml(value ?? '')}" placeholder="${escapeHtml(placeholder)}" /></label>`;
}

export function numberField(name, label, value, min=0) {
  return `<label class="dash-field"><span>${escapeHtml(label)}</span><input type="number" min="${Number(min)}" name="${escapeHtml(name)}" value="${escapeHtml(String(value ?? ''))}" /></label>`;
}

export function textareaField(name, label, value, max=200) {
  return `<label class="dash-field"><span>${escapeHtml(label)}</span><textarea name="${escapeHtml(name)}" maxlength="${Number(max)}">${escapeHtml(value ?? '')}</textarea><small><b data-count-for="${escapeHtml(name)}">${String(value ?? '').length}</b>/${Number(max)}</small></label>`;
}

export function variableButtons(target = 'welcomeMessage', label = 'Insert Variable') {
  return `<div class="dash-variable-row"><span>${escapeHtml(label)}</span><div>${['{user}','{server}','{memberCount}'].map(v => `<button type="button" data-insert-variable="${v}" data-insert-target="${escapeHtml(target)}">${v}</button>`).join('')}</div></div>`;
}

export function saveBtn(label = 'Save Changes') {
  return `<button class="dash-save-btn dash-tab-save-legacy" type="submit" hidden>${escapeHtml(label)}</button>`;
}

export function normalizeChannelValue(value) {
  return String(value ?? '').trim().replace(/^#\s*/, '').toLowerCase();
}

export function textChannels(server, { includeAnnouncements = true, sort = true } = {}) {
  const channels = Array.isArray(server?.channels) ? server.channels : [];
  const normalized = channels
    .filter((channel) => {
      if (!channel) return false;
      const type = String(channel.type ?? channel.channelType ?? channel.typeName ?? '').replace(/[^a-z0-9]/gi, '').toUpperCase();
      return !type || ['0', 'GUILDTEXT', 'TEXT'].includes(type)
        || (includeAnnouncements && ['5', 'ANNOUNCEMENT', 'GUILDANNOUNCEMENT'].includes(type));
    })
    .map((channel) => ({
      id: String(channel.id ?? channel.value ?? channel.name ?? ''),
      name: String(channel.name ?? channel.label ?? channel.id ?? 'channel').replace(/^#\s*/, ''),
      botPermissions: normalizeBotPermissions(channel.botPermissions),
    }))
    .filter((channel) => channel.id && channel.name);
  return sort ? normalized.sort((a, b) => a.name.localeCompare(b.name)) : normalized;
}

// Options are shared by feature-specific layouts as well as channelSelectField.
// Keep a missing saved value selected so editing another field cannot clear it.
export function renderChannelOptions(channels, value, { placeholder = 'Select channel', prefix = '#', matchName = false, permissions = null } = {}) {
  const savedValue = String(value ?? '');
  const current = normalizeChannelValue(savedValue);
  const selectedChannel = savedValue ? channels.find(channel => channel.id === savedValue)
    || (matchName && current && !/^\d{15,25}$/.test(savedValue) ? channels.find(channel => normalizeChannelValue(channel.name) === current) : null) : null;
  const options = channels.map(channel => {
    const label = prefix + channel.name;
    const hint = channelPermissionHint(channel.botPermissions, permissions);
    const metadata = permissions?.length
      ? ` data-channel-label="${escapeHtml(label)}" data-channel-hint="${escapeHtml(hint)}" data-bot-permissions="${escapeHtml(JSON.stringify(normalizeBotPermissions(channel.botPermissions)))}"`
      : '';
    return `<option value="${escapeHtml(channel.id)}" ${channel === selectedChannel ? 'selected' : ''}${metadata}>${escapeHtml(channelOptionText(label, hint))}</option>`;
  }).join('');
  const unavailable = selectedChannel || !savedValue ? '' : `<option value="${escapeHtml(savedValue)}" selected>Unavailable channel (${escapeHtml(savedValue)})</option>`;
  return `<option value="" ${!savedValue ? 'selected' : ''}>${escapeHtml(placeholder)}</option>${unavailable}${options}`;
}

function pickerMetadata({ placeholder = 'Select channel', permissions = null, includeAnnouncements = true, sort = true } = {}) {
  return ` data-channel-picker data-channel-placeholder="${escapeHtml(placeholder)}" data-channel-permissions="${escapeHtml((permissions || []).join(','))}" data-channel-announcements="${includeAnnouncements}" data-channel-sort="${sort}"`;
}

/** Shared labeled channel picker for both general and feature-specific editors. */
export function renderChannelSelectField(channels, name, label, value, {
  placeholder = 'Select channel', matchName = false, description = '', disabled = false, required = false, hook = '', permissions = null, includeAnnouncements = true, sort = true,
} = {}) {
  const marker = /^[a-z][a-z0-9-]*$/.test(hook) ? ` data-${hook}` : '';
  return `<label class="dash-field"${pickerMetadata({ placeholder, permissions, includeAnnouncements, sort })}><span>${escapeHtml(label)}</span><select name="${escapeHtml(name)}"${marker}${required ? ' required' : ''}${disabled ? ' disabled' : ''}>${renderChannelOptions(channels, value, { placeholder, matchName, permissions })}</select>${permissions?.length ? '<small data-channel-permission-feedback role="status" hidden></small>' : ''}${description ? `<small>${escapeHtml(description)}</small>` : ''}</label>`;
}

export function channelSelectField(server, name, label, value, fallbackName = 'general', permissions = null) {
  const channels = textChannels(server);
  if (!channels.length && !server?.channelSource) {
    const savedValue = value === undefined || value === null ? '' : String(value);
    return `<label class="dash-field"${pickerMetadata({ permissions: server?.demo ? null : permissions })}><span>${escapeHtml(label)}</span><select data-meowz-select-ignore disabled><option>Channel list unavailable</option></select><input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(savedValue)}" /><small>The saved channel is preserved, but the channel list could not be loaded.</small></label>`;
  }
  return renderChannelSelectField(channels, name, label, value, { matchName: true, permissions: server?.demo ? null : permissions });
}

// Replace only native option choices, keeping the live selected value even
// when Discord deleted that channel. No input/change event is emitted.
export function refreshChannelSelectFields(root, channelList) {
  for (const field of root.querySelectorAll('[data-channel-picker]')) {
    const select = field.querySelector('select');
    if (!select) continue;
    const permissions = (field.dataset.channelPermissions || '').split(',').filter(Boolean);
    const includeAnnouncements = field.dataset.channelAnnouncements !== 'false';
    const sort = field.dataset.channelSort !== 'false';
    const placeholder = field.dataset.channelPlaceholder || 'Select channel';
    const options = { permissions, includeAnnouncements, sort, placeholder };
    const channels = textChannels({ channels: channelList }, options);
    const hidden = field.querySelector('input[type="hidden"]');
    if (hidden) {
      // The initial list was unavailable. Replace just this field, not the
      // parent form, to make the recovered picker interactive.
      field.outerHTML = renderChannelSelectField(channels, hidden.name, field.querySelector('span')?.textContent || 'Channel', hidden.value, options);
    } else {
      const current = select.value;
      select.innerHTML = renderChannelOptions(channels, current, options);
      select.value = current;
    }
  }
}

export function guildRoles(server) {
  const roles = Array.isArray(server?.roles) ? server.roles : [];
  return roles
    .filter((role) => role && role.id && role.name && role.editable !== false && role.managed !== true)
    .map((role) => ({ id: String(role.id), name: String(role.name) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function roleSelectField(server, name, label, value) {
  const roles = guildRoles(server);
  if (!roles.length) return `<label class="dash-field"><span>${escapeHtml(label)}</span><select name="${escapeHtml(name)}" disabled><option>No editable roles available</option></select></label>`;
  return `<label class="dash-field"><span>${escapeHtml(label)}</span><select name="${escapeHtml(name)}"><option value="">Select role</option>${roles.map((role) => `<option value="${escapeHtml(role.id)}" ${role.id === String(value || '') ? 'selected' : ''}>@${escapeHtml(role.name)}</option>`).join('')}</select></label>`;
}
