import { dashboardChannels, CHANNELS_REFRESHED } from './dashboardChannelRefresh.js';
import { escapeHtml } from '../utils.js';
import { CHANNEL_PERMISSIONS } from './channelPermissions.js';
import { renderChannelSelectField, textChannels } from './forms.js';
import { updateSystemDestination } from '../api.js';

// Independent per-field drafts survive a dashboard tab switch or diagnostics
// refresh without overwriting the newly loaded saved values of other fields.
const drafts = new Map();
const draftKey = (guildId, key) => String(guildId) + ':' + key;
function remember(key, value) {
  drafts.set(key, value);
  if (drafts.size > 200) drafts.delete(drafts.keys().next().value);
}
function restoreDraft(row, server) {
  const key = row.dataset.systemSetting;
  for (const [field, select] of [[key, row.querySelector('[data-system-channel]')], ...(key === 'feed' ? [['feed-level', row.querySelector('[data-system-feed-level]')]] : [])]) {
    const value = drafts.get(draftKey(server.id, field));
    if (value === undefined || !select || select.disabled) continue;
    if (![...select.options].some(option => option.value === value)) {
      if (field === 'feed-level') continue;
      const option = new Option('Unavailable channel (' + value + ')', value);
      select.add(option);
    }
    select.value = value;
    row.querySelector('[data-system-feedback]').textContent = 'Unsaved selection restored.';
  }
}

export function renderSystemDestinationEditorRow(server, row, feedback = '') {
  const available = row.status !== 'unavailable';
  const channels = textChannels(server, { includeAnnouncements: row.key !== 'feed' });
  const editable = available && channels.length > 0 && !server.demo;
  const levelEditable = available && Boolean(row.channelId) && [1, 2, 3].includes(row.level) && !server.demo;
  return `<section class="dash-system-editor-row" data-system-setting="${escapeHtml(row.key)}" data-system-available="${available}">
    ${renderChannelSelectField(channels, 'system-channel-' + row.key, row.label, row.channelId || '', { placeholder: 'Not configured (reset)', disabled: !editable, hook: 'system-channel', permissions: server.demo ? null : CHANNEL_PERMISSIONS.embed, includeAnnouncements: row.key !== 'feed' })}
    <button type="button" class="dash-secondary-btn" data-system-save="${escapeHtml(row.key)}"${editable ? '' : ' disabled'}>Save channel</button>
    ${row.key === 'feed' ? `<label class="dash-field"><span>Feed level</span><select data-system-feed-level${levelEditable ? '' : ' disabled'}>${[1, 2, 3].map((level, i) => `<option value="${level}"${level === (row.level || 2) ? ' selected' : ''}>${['1 · Critical', '2 · System', '3 · Activity'][i]}</option>`).join('')}</select></label>
    <button type="button" class="dash-secondary-btn" data-system-save="feed-level"${levelEditable ? '' : ' disabled'}>Save level</button>` : ''}
    <div class="dash-system-feedback" role="status" data-system-feedback>${escapeHtml(feedback || (!available ? 'Saved setting unavailable. Run diagnostics again.' : !channels.length ? 'Channel list unavailable.' : ''))}</div>
  </section>`;
}

export function renderSystemDestinationEditor(server, rows) {
  return `<section class="dash-system-editor" data-system-editor>
    <h3>Manage system channels</h3>
    <p class="preview-note">${server.demo ? 'Demo preview only. Changes are disabled.' : 'Save one destination at a time. Select Not configured to reset a channel. Bot and Discord command permissions are checked again on save.'}</p>
    <div class="dash-grid two">${rows.map(row => renderSystemDestinationEditorRow(server, row)).join('')}</div>
  </section>`;
}

export function mountSystemDestinationEditor(results, server, { normalize, renderDiagnosticRow, refreshButton, onSaved = () => {}, update = updateSystemDestination }) {
  const editor = results.querySelector?.('[data-system-editor]');
  if (!editor || server.demo) return;
  let pending = false;
  let refreshNeeded = false;
  function syncChannelAvailability() {
    if (pending) { refreshNeeded = true; return; }
    refreshNeeded = false;
    for (const row of editor.querySelectorAll('[data-system-setting]')) {
      const editable = row.dataset.systemAvailable === 'true' && textChannels(server, { includeAnnouncements: row.dataset.systemSetting !== 'feed' }).length > 0;
      row.querySelector('[data-system-channel]').disabled = !editable;
      row.querySelector('[data-system-save]').disabled = !editable;
      if (editable) restoreDraft(row, server);
    }
  }
  editor.addEventListener(CHANNELS_REFRESHED, () => {
    dashboardChannels.apply(server.id, server);
    syncChannelAvailability();
  });
  editor.querySelectorAll('[data-system-setting]').forEach(row => restoreDraft(row, server));
  editor.addEventListener('change', event => {
    const select = event.target;
    if (!select.matches('[data-system-channel], [data-system-feed-level]')) return;
    const row = select.closest('[data-system-setting]');
    const key = select.matches('[data-system-feed-level]') ? 'feed-level' : row.dataset.systemSetting;
    remember(draftKey(server.id, key), select.value);
    row.querySelector('[data-system-feedback]').textContent = 'Unsaved selection.';
  });
  editor.addEventListener('click', async event => {
    const button = event.target.closest('[data-system-save]');
    if (!button || pending || button.disabled) return;
    const rowEl = button.closest('[data-system-setting]');
    const key = button.dataset.systemSave;
    const destKey = rowEl.dataset.systemSetting;
    const feedback = rowEl.querySelector('[data-system-feedback]');
    const channelId = rowEl.querySelector('[data-system-channel]').value || null;
    const level = Number(rowEl.querySelector('[data-system-feed-level]')?.value);
    const payload = key === 'feed-level' ? { level } : { channelId };
    pending = true;
    const previous = [...editor.querySelectorAll('button, select')].map(control => [control, control.disabled]);
    for (const [control] of previous) control.disabled = true;
    refreshButton.disabled = true;
    feedback.textContent = 'Saving…';
    try {
      const data = await update(server.id, key, payload);
      if (data?.ok !== true || String(data.guildId) !== String(server.id)) throw new Error('Could not confirm this change. Run diagnostics again.');
      drafts.delete(draftKey(server.id, key));
      if (!editor.isConnected) return;
      onSaved();
      const saved = data.destination?.key === destKey && data.destination.state !== 'unavailable'
        ? normalize(server, { ok: true, guildId: server.id, destinations: [data.destination] }).destinations.find(row => row.key === destKey)
        : null;
      if (!saved) {
        feedback.textContent = 'Saved. Run diagnostics again to confirm the setting.';
        // Avoid another mutation based on an unconfirmed snapshot.
        rowEl.dataset.systemAvailable = 'false';
        rowEl.querySelectorAll('select, button').forEach(control => { control.disabled = true; });
        previous.splice(0, previous.length, ...previous.filter(([control]) => !rowEl.contains(control)));
      } else {
        const diagnostic = results.querySelector('[data-panel-row="' + destKey + '"]');
        if (diagnostic) diagnostic.outerHTML = renderDiagnosticRow(saved);
        rowEl.outerHTML = renderSystemDestinationEditorRow(server, saved, data.auditRecorded
          ? 'Saved.' : 'Saved. Change history could not be recorded.');
        const replacement = editor.querySelector('[data-system-setting="' + destKey + '"]');
        if (replacement) restoreDraft(replacement, server);
      }
    } catch (err) {
      if (editor.isConnected) feedback.textContent = err.message || 'Could not save. Run diagnostics again before retrying.';
    } finally {
      if (editor.isConnected) {
        for (const [control, disabled] of previous) if (control.isConnected) control.disabled = disabled;
        refreshButton.disabled = false;
      }
      pending = false;
      if (refreshNeeded && editor.isConnected) syncChannelAvailability();
    }
  });
}
