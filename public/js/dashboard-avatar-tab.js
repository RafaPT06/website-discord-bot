import { dashboardChannels, CHANNELS_REFRESHED } from './components/dashboardChannelRefresh.js';
import { getServerGuildId } from './utils.js';
import { isDemoRoute } from './demoData.js';
import { getAvatarTrackerData, addAvatarTracker, updateAvatarTracker, removeAvatarTracker } from './api.js';
import { mountFeaturePage } from './components/featureLifecycle.js';
import { showStatusToast } from './toast.js';
import { trackerValues, sameTrackerValues, trackerChannels, createTrackerDrafts, renderAvatarTrackerPage } from './pages/dashboard/AvatarTracker.js';

const drafts = createTrackerDrafts();
const SECTION = 'avatar-tracker';
const rowValues = row => ({
  channelId: row.querySelector('[data-avatar-channel]').value,
  enabled: row.querySelector('input[name="enabled"]').checked,
});
const savedValues = row => ({ channelId: row.dataset.savedChannel, enabled: row.dataset.savedEnabled === 'true' });
function activeRoot(id) {
  const root = document.querySelector('[data-avatar-page]');
  return location.hash.toLowerCase() === '#avatar-tracker' && getServerGuildId() === id && root?.dataset.guildId === id ? root : null;
}

function renderPage(host, id, data) {
  dashboardChannels.apply(id, data.server?.server);
  const draft = drafts.forGuild(id);
  const users = new Map((data.trackers?.trackers || []).map(t => [String(t.userId), trackerValues(t)]));
  for (const [user, values] of draft.rows) {
    if (!users.has(user) || sameTrackerValues(users.get(user), values)) draft.rows.delete(user);
  }
  const readOnly = isDemoRoute();
  host.innerHTML = renderAvatarTrackerPage(id, data, draft, { demo: readOnly });
  const root = host.querySelector('[data-avatar-page]');
  const form = root.querySelector('[data-avatar-add]');
  let validChannels = new Set(trackerChannels(data).map(channel => channel.id));
  // Existing unavailable destinations may be paused without replacing them.
  const canSaveTracker = (row, current) => validChannels.has(current.channelId)
    || (!current.enabled && Boolean(current.channelId) && current.channelId === savedValues(row).channelId);
  function sync() {
    const locked = draft.busy || readOnly;
    root.querySelector('[data-avatar-pending]').hidden = !draft.busy;
    root.setAttribute('aria-busy', String(draft.busy));
    const setDisabled = (control, value) => { if (control.disabled !== value) control.disabled = value; };
    for (const control of root.querySelectorAll('input[name="user"], select, input[name="enabled"], [data-avatar-refresh], [data-avatar-remove]')) {
      setDisabled(control, locked);
    }
    setDisabled(form.querySelector('button[type="submit"]'), locked || !form.elements.user.value.trim() || !validChannels.has(form.elements.channelId.value));
    for (const row of root.querySelectorAll('[data-avatar-user]')) {
      const current = rowValues(row);
      const dirty = !sameTrackerValues(savedValues(row), current);
      row.querySelector('[data-avatar-dirty]').hidden = !dirty;
      setDisabled(row.querySelector('[data-avatar-save]'), locked || !dirty || !canSaveTracker(row, current));
    }
  }
  root.addEventListener(CHANNELS_REFRESHED, () => {
    dashboardChannels.apply(id, data.server?.server);
    validChannels = new Set(trackerChannels(data).map(channel => channel.id));
    root.querySelector('[data-avatar-no-channels]').hidden = Boolean(validChannels.size);
    sync();
  });
  root.addEventListener('input', capture);
  root.addEventListener('change', capture);
  function capture(event) {
    if (readOnly || draft.busy || !event.target.matches('input[name="user"], select, input[name="enabled"]')) return;
    const row = event.target.closest('[data-avatar-user]');
    if (row) {
      const current = rowValues(row);
      if (sameTrackerValues(savedValues(row), current)) draft.rows.delete(row.dataset.avatarUser);
      else draft.rows.set(row.dataset.avatarUser, current);
    } else if (form.contains(event.target)) {
      draft.add = { user: form.elements.user.value, channelId: form.elements.channelId.value };
    }
    sync();
  }
  async function mutate(action, operation, commit) {
    if (readOnly || draft.busy || !root.isConnected) return;
    draft.busy = true;
    sync();
    try {
      await operation();
      commit();
      showStatusToast('success', 'Avatar Tracker', action);
    } catch (error) {
      showStatusToast('error', 'Avatar Tracker', error.message || 'Try again later.');
      return;
    } finally {
      draft.busy = false;
      // A different mount can have rendered while this request was pending.
      activeRoot(id)?.dispatchEvent(new Event('avatar-busy-change'));
    }
    await feature.reload(id);
  }
  root.addEventListener('avatar-busy-change', sync);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (readOnly || draft.busy) return;
    const user = form.elements.user.value.trim();
    const channelId = form.elements.channelId.value;
    if (!user || !validChannels.has(channelId)) return;
    void mutate('Tracker added.', () => addAvatarTracker(id, user, channelId), () => { draft.add = { user: '', channelId: '' }; });
  });
  root.addEventListener('click', event => {
    if (readOnly || draft.busy) return;
    if (event.target.closest('[data-avatar-refresh]')) { void feature.reload(id); return; }
    const row = event.target.closest('[data-avatar-user]');
    if (!row) return;
    const userId = row.dataset.avatarUser;
    if (event.target.closest('[data-avatar-remove]')) {
      if (!window.confirm('Remove this tracked user?')) return;
      void mutate('Tracker removed.', () => removeAvatarTracker(id, userId), () => draft.rows.delete(userId));
    } else if (event.target.closest('[data-avatar-save]')) {
      const { channelId, enabled } = rowValues(row);
      if (!canSaveTracker(row, { channelId, enabled }) || sameTrackerValues(savedValues(row), { channelId, enabled })) return;
      void mutate('Tracker saved.', () => updateAvatarTracker(id, userId, channelId, enabled), () => draft.rows.delete(userId));
    }
  });
  sync();
}

const feature = mountFeaturePage({
  section: SECTION,
  pageSelector: '[data-avatar-page]',
  loadingTitle: 'Loading Avatar Tracker…',
  loadingMessage: 'Fetching tracked users and notification channels.',
  errorTitle: 'Could not load Avatar Tracker',
  load: getAvatarTrackerData,
  cacheData: true,
  render: renderPage,
});
