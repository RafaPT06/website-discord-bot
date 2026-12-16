import { renderAccessList, userSuggestionRow } from './accessList.js';
import { emptyState } from './feedback.js';
import { escapeHtml } from '../utils.js';
import { showStatusToast } from '../toast.js';

const validUserId = value => /^\d{15,25}$/.test(String(value || '').trim());

/** One lifecycle for both access editors. The calling page supplies its own API. */
export function mountAccessManager(page, {
  kind, guildId, loadUsers, addUser, removeUser, searchUsers, readOnly = false,
  manualEmpty = 'No manually added users.', notify = showStatusToast,
  confirmRemoval = message => window.confirm(message),
}) {
  const form = page?.querySelector(`[data-access-form="${kind}"]`);
  const holder = page?.querySelector(`[data-access-list="${kind}"]`);
  const input = form?.querySelector('[data-user-search]');
  const selected = form?.querySelector('[data-user-id]');
  const results = form?.querySelector('[data-user-search-results]');
  const submit = form?.querySelector('button[type="submit"]');
  if (!form || !holder || !input || !selected || !results || !submit || form.dataset.accessMounted) return;
  form.dataset.accessMounted = 'true';

  let timer = null, searchVersion = 0, loading = false, mutating = false;
  const connected = () => page.isConnected && form.isConnected && holder.isConnected;
  const label = kind === 'moderation' ? 'Moderation bypass' : 'Access';
  const syncSubmit = () => { submit.disabled = loading || mutating; };
  const hideResults = () => {
    searchVersion++;
    clearTimeout(timer);
    results.hidden = true;
    results.innerHTML = '';
  };
  const readOnlyNotice = () => notify('info', 'Demo mode is read-only', 'Real changes are disabled in preview mode.');

  async function refresh(force = false) {
    if (!connected() || loading) return;
    loading = true;
    syncSubmit();
    holder.innerHTML = emptyState(kind === 'moderation' ? 'Loading bypass list...' : 'Loading access list...', 'Please wait.');
    let data;
    try {
      data = await loadUsers(guildId, { force });
    } catch (error) {
      data = { fallback: true, error: error.message };
    } finally {
      loading = false;
      syncSubmit();
    }
    if (!connected()) return;
    holder.innerHTML = renderAccessList(data || { fallback: true }, manualEmpty);
    if (!data || data.fallback) {
      holder.insertAdjacentHTML('beforeend', '<button type="button" class="dash-secondary-btn" data-retry-access>Retry access list</button>');
      if (force) notify('error', 'Could not verify access', data?.error || 'Try again later.');
    } else if (force && !mutating) {
      notify('success', 'Access list refreshed', 'The current users are up to date.');
    }
  }

  input.addEventListener('input', () => {
    hideResults();
    const query = input.value.trim();
    selected.value = validUserId(query) ? query : '';
    if (query.length < 2) return;
    const version = searchVersion;
    timer = setTimeout(async () => {
      if (!connected() || version !== searchVersion) return;
      try {
        const data = await searchUsers(guildId, query, 8);
        if (!connected() || version !== searchVersion || input.value.trim() !== query) return;
        const users = Array.isArray(data?.users) ? data.users : [];
        results.innerHTML = users.length ? users.map(userSuggestionRow).join('') : '<div class="dash-user-search-empty">No users found. You can paste a Discord ID manually.</div>';
      } catch (error) {
        if (!connected() || version !== searchVersion || input.value.trim() !== query) return;
        results.innerHTML = `<div class="dash-user-search-empty">${escapeHtml(error.message || 'Search failed.')}</div>`;
      }
      results.hidden = false;
    }, 220);
  });
  form.addEventListener('focusout', event => { if (!form.contains(event.relatedTarget)) hideResults(); });
  form.addEventListener('keydown', event => { if (event.key === 'Escape') hideResults(); });
  results.addEventListener('click', event => {
    const button = event.target.closest('[data-user-suggestion]');
    if (!button || !validUserId(button.dataset.userId)) return;
    selected.value = button.dataset.userId;
    input.value = button.dataset.userLabel ? `${button.dataset.userLabel} (${selected.value})` : selected.value;
    hideResults();
  });

  async function mutate(action, userId, button, originalInput = '') {
    if (!connected() || mutating || loading) return;
    if (readOnly) return readOnlyNotice();
    mutating = true;
    syncSubmit();
    button.disabled = true;
    const original = button.textContent;
    button.textContent = action === 'add' ? 'Adding...' : 'Removing...';
    try {
      await (action === 'add' ? addUser : removeUser)(guildId, userId);
      if (!connected()) return;
      if (action === 'add' && input.value === originalInput) {
        form.reset();
        selected.value = '';
        hideResults();
      }
      notify('success', `${label} updated`, action === 'add' ? 'User was added.' : 'User was removed.');
      await refresh(true);
    } catch (error) {
      if (connected()) notify('error', action === 'add' ? 'Could not add user' : 'Could not remove user', error.message || 'Try again later.');
    } finally {
      mutating = false;
      button.disabled = false;
      button.textContent = original;
      syncSubmit();
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (readOnly) return readOnlyNotice();
    const raw = String(selected.value || input.value).trim();
    if (!validUserId(raw)) return notify('error', 'Invalid user ID', 'Search a user or paste a valid Discord user ID.');
    void mutate('add', raw, submit, input.value);
  });
  holder.addEventListener('click', event => {
    if (event.target.closest('[data-retry-access]')) {
      if (!mutating) void refresh(true);
      return;
    }
    const button = event.target.closest('[data-remove-ai-user]');
    if (!button || loading || mutating) return;
    if (readOnly) return readOnlyNotice();
    const userId = button.dataset.removeAiUser;
    if (!validUserId(userId) || !confirmRemoval(`Remove ${kind === 'moderation' ? 'moderation bypass' : 'access'} from ${button.dataset.removeAiLabel || userId}?`)) return;
    void mutate('remove', userId, button);
  });
  void refresh();
}
