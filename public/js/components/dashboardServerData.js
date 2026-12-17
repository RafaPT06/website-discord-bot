const SETTINGS_SECTIONS = new Set(['welcome', 'leveling', 'logs', 'moderation']);

function mergeSection(server, entry) {
  return { ...server, ...entry, settings: { ...(server.settings || {}), ...(entry.settings || {}) } };
}

/** Cache full server details and independent core sections; never cache an error. */
export function createDashboardServerData({ getServer, getSettings, getLevelingResources }) {
  const servers = new Map(), pendingServers = new Map();
  const sections = new Map(), pendingSections = new Map();
  const sectionKey = (guildId, section) => JSON.stringify([String(guildId), section]);

  function readServer(guildId) {
    return servers.get(String(guildId))?.server || null;
  }
  function loadServer(guildId) {
    const id = String(guildId);
    if (servers.has(id)) return Promise.resolve(servers.get(id));
    if (pendingServers.has(id)) return pendingServers.get(id);
    const request = Promise.resolve().then(() => getServer(id)).then(payload => {
      if (payload?.ok === false || String(payload?.server?.id) !== id) throw new Error('Invalid server response.');
      servers.set(id, payload);
      return payload;
    }).finally(() => pendingServers.delete(id));
    pendingServers.set(id, request);
    return request;
  }

  async function fetchSection(server, section) {
    const entry = { settings: {} };
    if (SETTINGS_SECTIONS.has(section)) {
      try {
        const data = await getSettings(server.id, section);
        if (data?.ok === false || !data?.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) throw new Error('Invalid settings response from the bot.');
        entry.settings[section] = data.settings;
      } catch (error) {
        return { ...entry, settingsLoadError: error.message || 'Could not load saved settings.' };
      }
    }
    if (section === 'leveling') {
      entry.levelingResources = await getLevelingResources(server.id);
      entry.roles = entry.levelingResources.roles;
      entry.settings.levelRewards = entry.levelingResources.rewards;
    }
    return entry;
  }

  async function loadSection(server, section) {
    const key = sectionKey(server.id, section);
    if (sections.has(key)) return mergeSection(server, sections.get(key));
    let request = pendingSections.get(key);
    if (!request) {
      const attempt = { invalidated: false };
      attempt.promise = fetchSection(server, section).then(entry => {
        if (!attempt.invalidated && !entry.settingsLoadError &&
            !entry.levelingResources?.rolesError && !entry.levelingResources?.rewardsError) {
          sections.set(key, entry);
        }
        return entry;
      }).finally(() => {
        if (pendingSections.get(key) === attempt) pendingSections.delete(key);
      });
      pendingSections.set(key, attempt);
      request = attempt;
    }
    const entry = await request.promise;
    // A save or role mutation superseded the response while it was loading.
    // Resolve against the newer cache/read instead of restoring old settings.
    if (request.invalidated) return loadSection(server, section);
    return mergeSection(server, sections.get(key) || entry);
  }

  function invalidatePending(key) {
    const attempt = pendingSections.get(key);
    if (attempt) attempt.invalidated = true;
    pendingSections.delete(key);
  }

  function updateSettings(guildId, section, payload) {
    const key = sectionKey(guildId, section);
    const entry = sections.get(key);
    invalidatePending(key);
    // If the section wasn't fully loaded, the next visit must fetch it rather
    // than mistake a partial settings save for complete data.
    if (!entry) return;
    sections.set(key, {
      ...entry,
      settings: { ...entry.settings, [section]: { ...entry.settings[section], ...payload } },
    });
  }

  function updateLevelingResources(guildId, resources) {
    const key = sectionKey(guildId, 'leveling');
    const entry = sections.get(key);
    invalidatePending(key);
    if (!entry || resources.rolesError || resources.rewardsError) {
      sections.delete(key);
      return;
    }
    sections.set(key, { ...entry, roles: resources.roles, levelingResources: resources, settings: { ...entry.settings, levelRewards: resources.rewards } });
  }

  return { readServer, loadServer, loadSection, updateSettings, updateLevelingResources };
}
