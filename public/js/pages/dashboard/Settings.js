import { headingCopy, cardHeader } from '../../components/dashboardCards.js';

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

export function renderSettingsView(prefs, { authenticated, ...viewMode }) {
  const languageOptions = LANGUAGES.map(([value, label]) => `<option value="${value}" ${prefs.language === value ? 'selected' : ''}>${label}</option>`).join('');

  return `
    <section class="dash-page-title dash-heading-copy">${headingCopy('Account', 'Settings', 'Manage your website and dashboard preferences.')}</section>
    <section class="dash-settings-page" data-dashboard-settings aria-label="Settings">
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
