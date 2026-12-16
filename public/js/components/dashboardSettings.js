export function getFormValues(form) {
  const values = {};
  new FormData(form).forEach((value, key) => { values[key] = value; });
  form.querySelectorAll('input[type="checkbox"]').forEach(input => { values[input.name] = input.checked; });
  return values;
}

export function payloadForSection(section, values) {
  if (section === 'welcome') {
    return {
      welcomeEnabled: Boolean(values.welcomeEnabled),
      goodbyeEnabled: Boolean(values.goodbyeEnabled),
      welcomeChannelId: values.welcomeChannelId || null,
      goodbyeChannelId: values.goodbyeChannelId || null,
      welcomeMessage: values.welcomeMessage || '',
      goodbyeMessage: values.goodbyeMessage || '',
      welcomeStyle: values.welcomeStyle || 'Custom Card (Modern)',
      goodbyeStyle: values.goodbyeStyle || 'Text only',
      showMember: Boolean(values.showMember),
      showAvatar: Boolean(values.showAvatar),
    };
  }
  if (section === 'leveling') {
    return {
      enabled: Boolean(values.enabled),
      channelId: values.channelId || null,
      xpPerMessage: Number(values.xpPerMessage || values.xp || 15),
      cooldownSeconds: Number(values.cooldownSeconds || values.cooldown || 60),
      stackRoles: Boolean(values.stackRoles),
    };
  }
  if (section === 'logs') {
    return {
      enabled: Boolean(values.enabled),
      channelId: values.channelId || null,
      messageEvents: Boolean(values.messageEvents),
      memberEvents: Boolean(values.memberEvents),
      moderationEvents: Boolean(values.moderationEvents),
      voiceEvents: Boolean(values.voiceEvents),
    };
  }
  if (section === 'moderation') {
    return {
      enabled: Boolean(values.enabled),
      warningsEnabled: Boolean(values.warningsEnabled),
      automodEnabled: Boolean(values.automodEnabled),
      antiSpam: Boolean(values.antiSpam),
      linkFilter: Boolean(values.linkFilter),
      inviteFilter: Boolean(values.inviteFilter),
      modLogChannelId: values.modLogChannelId || null,
      blockedWords: values.blockedWords || '',
    };
  }
  return values;
}

const SETTINGS_STORAGE_KEY = 'meowzServerSettings';

// Local storage is an optional cache, not the authority for a server save.
function storedSettings(storage) {
  try {
    const value = JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function readStoredSettings(storage, guildId, section) {
  return storedSettings(storage)[guildId]?.[section] || {};
}

export function writeStoredSettings(storage, guildId, section, values) {
  try {
    const all = storedSettings(storage);
    all[guildId] = { ...all[guildId], [section]: { ...all[guildId]?.[section], ...values } };
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}
