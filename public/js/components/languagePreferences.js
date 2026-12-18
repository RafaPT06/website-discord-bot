import { setStoredLanguage, t } from './i18n.js';
import { showStatusToast } from '../toast.js';

let initialized = false;

export function initLanguagePreferences() {
  if (initialized) return;
  initialized = true;
  // A single delegate works for both native and enhanced language selectors.
  document.addEventListener('change', (event) => {
    const select = event.target.closest?.('[data-dashboard-settings] select[name="language"]');
    if (!select) return;
    setStoredLanguage(select.value);
    showStatusToast('success', t('Language updated'), t('Your language preference is now active across the website.'));
  });
}
