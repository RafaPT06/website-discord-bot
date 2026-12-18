import { headingCopy, cardHeader } from '../../components/dashboardCards.js';
import { accountDisplayName, accountUsername, renderAccountAvatar } from '../../components/accountIdentity.js';
import { escapeHtml } from '../../utils.js';

const LANGUAGES = [
  ['en', 'English'], ['pt', 'Português'], ['es', 'Español'], ['de', 'Deutsch'], ['fr', 'Français'],
];

export function renderSettingsViewMode({ isOwner = false, accessPending = false, accessUnavailable = false, ownerToggle }) {
  const details = accessPending
    ? '<p class="settings-control-note" role="status">Checking access...</p>'
    : accessUnavailable
      ? '<p class="settings-control-note" role="status">Could not verify owner mode.</p>'
      : isOwner
        ? `${ownerToggle()}<p class="settings-control-note">Owner View shows every server Meowz is installed in. User View shows the same list a normal manager sees.</p>`
        : '<div class="settings-access-label">User View</div><p class="settings-control-note">Owner View is only available to the bot owner.</p>';

  return `<article class="dash-card settings-preference-card" data-settings-view-mode>
    ${cardHeader('', 'View mode', 'Choose how the dashboard lists servers.')}
    <div class="settings-control">${details}</div>
  </article>`;
}

function renderAccountCard({ authenticated, user, demo }) {
  if (!authenticated || !user) return `<article class="dash-card settings-account-card" data-settings-account>
    ${cardHeader('', 'Discord account', 'Connect your Discord account to manage servers.')}
    <div class="settings-account-actions"><a class="dash-primary-btn settings-account-link" href="/auth/discord">Login with Discord</a></div>
  </article>`;

  const id = String(user.id || '');
  const canCopy = !demo && /^\d{15,25}$/.test(id);
  const title = demo ? 'Demo account' : 'Discord account';
  return `<article class="dash-card settings-account-card" data-settings-account>
    ${cardHeader('', title, demo ? 'This profile uses sample data.' : 'Signed in with Discord.')}
    <div class="settings-account-content">
      <div class="settings-account-identity">
        ${renderAccountAvatar(user, 'settings-profile-avatar', 256)}
        <div><strong data-settings-display-name>${escapeHtml(accountDisplayName(user))}</strong><span>${escapeHtml(accountUsername(user))}</span></div>
      </div>
      ${canCopy ? `<div class="settings-account-id"><span>Discord user ID</span><strong data-settings-user-id>${escapeHtml(id)}</strong></div>` : ''}
      <div class="settings-account-actions">
        ${canCopy ? `<button class="dash-secondary-btn" type="button" data-copy-account-id="${escapeHtml(id)}">Copy user ID</button>` : ''}
        <a class="dash-secondary-btn settings-account-link" href="${demo ? '/' : '/auth/logout'}">${demo ? 'Exit Demo' : 'Logout'}</a>
      </div>
    </div>
  </article>`;
}

export function renderSettingsView(prefs, { authenticated, user = null, demo = false, ...viewMode }) {
  const languageOptions = LANGUAGES.map(([value, label]) => `<option value="${value}" ${prefs.language === value ? 'selected' : ''}>${label}</option>`).join('');

  return `
    <section class="dash-page-title dash-heading-copy">${headingCopy('Account', 'Settings', 'Manage your website and dashboard preferences.')}</section>
    <section class="dash-settings-page" data-dashboard-settings aria-label="Settings">
      ${renderAccountCard({ authenticated, user, demo })}
      <article class="dash-card settings-preference-card">
        ${cardHeader('', 'Language', 'Choose the language used across the Meowz website and dashboard.')}
        <div class="settings-control">
          <label class="dash-field"><span class="sr-only" id="settings-language-label">Dashboard language</span><select name="language" aria-labelledby="settings-language-label">${languageOptions}</select></label>
          <p class="settings-control-note">Language changes apply immediately and are saved on this browser.</p>
        </div>
      </article>
      ${authenticated ? renderSettingsViewMode(viewMode) : ''}
    </section>`;
}
