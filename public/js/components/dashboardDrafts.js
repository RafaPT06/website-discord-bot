import { escapeHtml, stableStringify } from '../utils.js';
import { payloadForSection } from './dashboardSettings.js';

/**
 * One coordinator for core settings and registered feature drafts.
 * Capture the submitted batch once; edits made while requests run remain pending.
 */
export function createDashboardDrafts({
  featureRegistry, sectionTitle, isDemo, saveSettings,
  notify = () => {}, onChange = () => {}, onSaved = () => {},
}) {
  const guilds = new Map();

  function state(guildId) {
    const key = String(guildId || 'unknown');
    if (!guilds.has(key)) {
      guilds.set(key, { originals: new Map(), drafts: new Map(), dirty: new Set(), errors: new Map(), saving: false });
    }
    return guilds.get(key);
  }

  function rememberOriginal(guildId, section, values) {
    const current = state(guildId);
    if (!current.originals.has(section)) current.originals.set(section, structuredClone(values || {}));
  }

  function currentDraft(guildId, section) {
    return state(guildId).drafts.get(section) || null;
  }

  function setDraft(guildId, section, values) {
    const current = state(guildId);
    const draft = structuredClone(values || {});
    current.drafts.set(section, draft);
    if (stableStringify(current.originals.get(section) || {}) === stableStringify(draft)) current.dirty.delete(section);
    else current.dirty.add(section);
    current.errors.delete(section);
    onChange(guildId);
  }

  function commit(guildId, section, submitted) {
    const current = state(guildId);
    const clean = structuredClone(submitted);
    current.originals.set(section, clean);
    const latest = current.drafts.get(section);
    if (latest && stableStringify(latest) !== stableStringify(clean)) current.dirty.add(section);
    else {
      current.drafts.delete(section);
      current.dirty.delete(section);
    }
    current.errors.delete(section);
    onChange(guildId);
  }

  function discard(guildId) {
    const current = state(guildId);
    if (current.saving || featureRegistry.isBusy(guildId)) return false;
    current.drafts.clear();
    current.dirty.clear();
    current.errors.clear();
    for (const feature of featureRegistry.dirty(guildId)) feature.discard(guildId);
    onChange(guildId);
    return true;
  }

  function status(guildId) {
    const current = state(guildId);
    return {
      pending: current.dirty.size > 0 || featureRegistry.dirty(guildId).length > 0,
      busy: current.saving || featureRegistry.isBusy(guildId),
    };
  }

  function renderBar(guildId) {
    const current = state(guildId);
    const sections = [...Array.from(current.dirty).map(sectionTitle), ...featureRegistry.dirty(guildId).map(feature => feature.label)];
    const count = sections.length;
    if (!count && !current.saving) return '';
    const names = sections.join(', ');
    const disabled = current.saving ? 'disabled' : '';
    return `<div class="dash-save-bar" data-global-save-bar data-guild-id="${escapeHtml(guildId)}"><div><strong>You have unsaved changes</strong><span>${count} section${count === 1 ? '' : 's'} changed${names ? `: ${escapeHtml(names)}` : ''}</span></div><div><button type="button" class="dash-secondary-btn" data-discard-drafts ${disabled}>Discard</button><button type="button" class="dash-save-btn" data-save-drafts ${disabled}>${current.saving ? 'Saving...' : 'Save Changes'}</button></div></div>`;
  }

  async function save(guildId) {
    const current = state(guildId);
    const dirty = [...current.dirty];
    const featureBatch = featureRegistry.capture(guildId);
    if (current.saving) return { ok: false, reason: 'busy', pending: status(guildId).pending };
    if (!dirty.length && !featureBatch.length) {
      return { ok: !featureRegistry.isBusy(guildId), reason: featureRegistry.isBusy(guildId) ? 'busy' : 'clean', pending: false };
    }
    if (isDemo()) {
      notify('info', 'Demo mode is read-only', 'Real changes are disabled in preview mode.');
      return { ok: false, reason: 'demo', pending: true };
    }
    if (!featureRegistry.begin(guildId)) {
      notify('info', 'Another action is running', 'Wait for it to finish before saving changes.');
      return { ok: false, reason: 'busy', pending: true };
    }
    current.saving = true;
    const failed = [];
    try {
      const batch = dirty.map(section => [section, payloadForSection(section, structuredClone(current.drafts.get(section) || {}))]);
      onChange(guildId);
      for (const [section, payload] of batch) {
        try {
          const result = await saveSettings(guildId, section, payload);
          if (result?.ok === false) throw new Error(result.error || 'Settings could not be saved.');
        } catch (error) {
          current.errors.set(section, error);
          failed.push(sectionTitle(section));
          continue;
        }
        // The API is authoritative. Cache/notification failures must not
        // cause duplicate mutations of settings already saved on the server.
        commit(guildId, section, payload);
        try {
          onSaved(guildId, section, payload);
        } catch (error) {
          console.warn('Settings saved, but local cache update failed:', error);
        }
      }
      for (const { label, error } of await featureRegistry.saveBatch(guildId, featureBatch)) {
        console.error(label + ' save failed:', error);
        failed.push(label + ': ' + (error?.message || 'Try again later.'));
      }
      const pending = status(guildId).pending;
      if (failed.length) notify('error', 'Some settings failed to save', failed.join(', '));
      else notify('success', 'Server settings saved', pending ? 'Newer edits remain unsaved.' : 'All pending changes were saved.');
      return { ok: failed.length === 0, reason: failed.length ? 'failed' : pending ? 'newer-edits' : 'saved', pending };
    } finally {
      current.saving = false;
      featureRegistry.end(guildId);
      onChange(guildId);
    }
  }

  return { state, status, rememberOriginal, currentDraft, setDraft, discard, renderBar, save };
}
