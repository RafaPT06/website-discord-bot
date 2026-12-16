import { escapeHtml } from '../utils.js';
import { cardHeader } from './dashboardCards.js';
import { emptyState } from './feedback.js';

export function userAccessForm(kind, title = 'Add user access') {
  return `<form class="dash-inline-form dash-user-search-form" data-access-form="${escapeHtml(kind)}" autocomplete="off"><label class="dash-field dash-user-search-field"><span>${escapeHtml(title)}</span><input name="userSearch" placeholder="Search username or paste Discord ID" data-user-search="${escapeHtml(kind)}" /><input type="hidden" name="userId" data-user-id="${escapeHtml(kind)}"/><div class="dash-user-search-results" data-user-search-results="${escapeHtml(kind)}" hidden></div></label><button class="dash-save-btn" type="submit">Add user</button></form>`;
}

export function renderAccessCard(kind, { title, description, loading = 'Loading access list...' }) {
  const marker = kind === 'moderation' ? 'data-moderation-access-list' : 'data-ai-access-list';
  return `<article class="dash-card dash-access-card" data-access-card="${escapeHtml(kind)}">
    ${cardHeader('', title, description)}
    ${userAccessForm(kind, 'Search user or paste ID')}
    <div ${marker} data-access-list="${escapeHtml(kind)}" aria-live="polite">${emptyState(loading, 'Please wait.')}</div>
  </article>`;
}

export function accessUserRow(user, removable = false, type = 'Manual', tag = 'Default') {
  const name = String(user.displayName || user.name || user.label || user.username || user.id || user.userId || 'Unknown user');
  const id = String(user.userId || user.id || '');
  const img = user.avatarUrl ? `<img src="${escapeHtml(user.avatarUrl)}" alt=""/>` : escapeHtml(name.slice(0,1).toUpperCase());
  const canRemove = removable && user.removable !== false && /^\d{15,25}$/.test(id);
  const action = canRemove ? `<button type="button" data-remove-ai-user="${escapeHtml(id)}" data-remove-ai-label="${escapeHtml(name)}">Remove</button>` : `<span class="dash-access-tag">${escapeHtml(tag)}</span>`;
  return `<div class="dash-access-row"><span class="dash-access-avatar">${img}</span><span class="dash-access-copy"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(type)}${user.username ? ` · ${escapeHtml(user.username)}` : (id ? ` · ${escapeHtml(id)}` : '')}</small></span>${action}</div>`;
}

export function normalizeAccessPayload(data = {}) {
  const defaultUsers = Array.isArray(data.defaultUsers) ? data.defaultUsers : [
    ...(data.owner ? [data.owner] : []),
    ...(Array.isArray(data.manageServerUsers) ? data.manageServerUsers : []),
    ...(Array.isArray(data.managers) ? data.managers : []),
  ];
  const manual = Array.isArray(data.allowedUsers) ? data.allowedUsers
    : Array.isArray(data.users) ? data.users
    : Array.isArray(data.trustedUsers) ? data.trustedUsers
    : Array.isArray(data.bypassUsers) ? data.bypassUsers
    : Array.isArray(data.members) ? data.members
    : [];
  return { defaultUsers: defaultUsers.filter(Boolean), manual: manual.filter(Boolean) };
}

export function renderAccessList(data = {}, manualEmpty = 'No manually added users.') {
  const { defaultUsers, manual } = normalizeAccessPayload(data);
  const owner = defaultUsers.filter(user => ['bot_owner', 'owner'].includes(String(user.source || user.type || '').toLowerCase()));
  const managers = defaultUsers.filter(user => !owner.includes(user));
  const limited = Boolean(data?.fallback);
  const fallbackNote = limited ? '<div class="dash-note dash-note-warning"><strong>Access list unavailable</strong><span>Displayed entries may be incomplete. Retry to verify the current users.</span></div>' : '';
  return `<div class="dash-access-list">${fallbackNote}
    <div class="dash-note"><strong>Default access</strong><span>Bot owner and users with Manage Server are included automatically and cannot be removed.</span></div>
    ${owner.map(user => accessUserRow(user, false, 'Bot Owner')).join('')}${managers.map(user => accessUserRow(user, false, 'Manage Server')).join('')}
    <h3>Manual access${limited ? '' : ` <span class="dash-access-count">${manual.length}</span>`}</h3>
    ${manual.length ? manual.map(user => accessUserRow(user, !limited, 'Manual', limited ? 'Unverified' : 'Protected')).join('') : limited ? emptyState('Manual access could not be verified.', 'Retry the access list.') : emptyState(manualEmpty, 'Search by username or paste a Discord ID to add someone.')}
  </div>`;
}

export function userSuggestionRow(user) {
  const name = user.displayName || user.username || user.userId || 'Unknown user';
  const username = user.username && user.username !== name ? user.username : user.userId;
  const avatar = user.avatarUrl ? `<img src="${escapeHtml(user.avatarUrl)}" alt=""/>` : escapeHtml(String(name).slice(0,1).toUpperCase());
  return `<button type="button" data-user-suggestion data-user-id="${escapeHtml(user.userId || user.id || '')}" data-user-label="${escapeHtml(name)}"><span class="dash-access-avatar">${avatar}</span><span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(username || '')}</small></span></button>`;
}
