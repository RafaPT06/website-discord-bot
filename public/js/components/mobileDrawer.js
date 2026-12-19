import { renderBrandImage } from './brand.js';
import { MAIN_NAV_ITEMS, renderMainNavLink } from './navConfig.js';

export function renderMobileNavDialog({ demo = false, initialAuthHtml = '' } = {}) {
  const primaryItems = MAIN_NAV_ITEMS.filter((item) => item.route !== '/dashboard/settings');
  const settings = MAIN_NAV_ITEMS.find(item => item.route === '/dashboard/settings');

  return `
    <dialog class="mobile-nav-dialog" id="mobile-nav" data-mobile-nav-dialog aria-labelledby="mobile-nav-title">
      <div class="mobile-nav-surface" data-mobile-nav-surface>
        <div class="mobile-nav-head">
          <a class="mobile-nav-brand" href="${demo ? '/demo/dashboard' : '/'}" aria-label="Meowz home">
            ${renderBrandImage('brand-icon')}
            <strong id="mobile-nav-title" data-bot-name-short>Meowz</strong>
          </a>
          <button class="mobile-nav-close" type="button" data-menu-close aria-label="Close navigation">
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div class="mobile-nav-body">
          <section class="mobile-nav-section" aria-labelledby="mobile-nav-main-label">
            <small id="mobile-nav-main-label">Navigation</small>
            <div class="mobile-nav-list">
              ${primaryItems.map((item) => renderMainNavLink(item, { demo, className: 'mobile-nav-link' })).join('')}
            </div>
          </section>

          <section class="mobile-nav-section mobile-nav-account" aria-labelledby="mobile-nav-account-label">
            <small id="mobile-nav-account-label">Account</small>
            ${renderMainNavLink(settings, { demo, className: 'mobile-nav-link' })}
            ${initialAuthHtml}
          </section>
        </div>
      </div>
    </dialog>`;
}
