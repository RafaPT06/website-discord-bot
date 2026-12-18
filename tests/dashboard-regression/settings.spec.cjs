const { test, expect } = require('@playwright/test');

const user = { id: '123456789012345678', username: 'test_user', globalName: 'Test User', avatar: null };

async function fixture(page, { authenticated = false, isOwner = false, delayDirectory, unavailable = false, profile = user } = {}) {
  const calls = [], writes = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (url.pathname.startsWith('/api/')) {
      calls.push(url.pathname);
      if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) writes.push(url.pathname);
      if (url.pathname === '/api/me') return route.fulfill({ json: authenticated ? { authenticated, user: profile } : { authenticated } });
      if (url.pathname === '/api/dashboard/guilds') {
        if (delayDirectory) await delayDirectory;
        return unavailable ? route.fulfill({ status: 503, json: { error: 'Offline fixture' } })
          : route.fulfill({ json: { ok: true, isOwner, installed: [], available: [] } });
      }
      return route.fulfill({ status: 503, json: { error: 'Offline fixture' } });
    }
    if (url.pathname.startsWith('/auth/')) return route.fulfill({ status: 503, json: { error: 'Offline fixture' } });
    return route.continue();
  });
  return { calls, errors, writes };
}

const form = page => page.locator('[data-dashboard-settings]');
async function changeLanguage(page, lang) {
  const select = form(page).locator('select[name="language"]');
  const menu = form(page).locator('[data-meowz-select]');
  await menu.locator('[data-meowz-select-trigger]').click();
  await menu.locator(`[data-meowz-select-option][data-value="${lang}"]`).click();
  await expect(select).toHaveValue(lang);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
}

async function assertBounds(page) {
  expect(await form(page).evaluate(root => {
    const rect = root.getBoundingClientRect();
    return [...root.querySelectorAll('.settings-account-card, .settings-preference-card, .settings-control, .settings-account-actions, .meowz-select-trigger, .dash-owner-toggle button')].every(el => {
      const r = el.getBoundingClientRect();
      return r.left >= rect.left - 1 && r.right <= rect.right + 1 && el.scrollWidth <= el.clientWidth + 2;
    });
  })).toBe(true);
}

test('Guests can change language locally without accessing protected dashboard pages', async ({ page }, testInfo) => {
  const { calls, errors, writes } = await fixture(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('initial-settings-fixture')) {
      sessionStorage.setItem('initial-settings-fixture', '1');
      localStorage.setItem('meowzTheme', 'light');
      localStorage.setItem('meowzDashboardPreferences', JSON.stringify({ language: 'en', theme: 'light', compactCards: true }));
    }
  });
  await page.goto('/dashboard/settings');
  await expect(form(page)).toBeVisible();
  await expect(page.locator('[data-dashboard-guest]')).toBeHidden();
  await expect(form(page).locator('[data-owner-mode]')).toHaveCount(0);
  await expect(form(page).locator('[data-theme-toggle]')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await assertBounds(page);
  await page.screenshot({ path: testInfo.outputPath('guest-settings.png'), fullPage: true, animations: 'disabled' });
  await changeLanguage(page, 'pt');
  await expect(page.locator('.dash-page-title h1')).toHaveText('Definições');
  await expect(form(page).getByRole('combobox', { name: 'Idioma do painel' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('meowzDashboardPreferences')))).toEqual({ language: 'pt', compactCards: true });
  await page.reload();
  await expect(form(page).locator('select[name="language"]')).toHaveValue('pt');
  await changeLanguage(page, 'en');
  await expect(page.locator('.dash-page-title h1')).toHaveText('Settings');
  await expect(form(page).getByRole('combobox', { name: 'Dashboard language' })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.locator('[data-dashboard-guest]')).toBeVisible();
  await expect(page.locator('[data-dashboard]')).toBeHidden();
  await page.goto('/dashboard/server/123456789012345678');
  await expect(page.locator('[data-dashboard-guest]')).toBeVisible();
  await expect(page.locator('[data-dashboard]')).toBeHidden();
  expect(calls.filter(path => path.startsWith('/api/dashboard/'))).toEqual([]);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('Local language remains available during verified owner access loading', async ({ page }, testInfo) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const { calls, writes, errors } = await fixture(page, { authenticated: true, isOwner: true, delayDirectory: gate });
  await page.goto('/dashboard/settings');
  const card = form(page).locator('[data-settings-view-mode]');
  try {
    await expect(card).toContainText('Checking access');
    await expect(card.locator('[data-owner-mode]')).toHaveCount(0);
    await changeLanguage(page, 'pt');
    await changeLanguage(page, 'en');
  } finally { release(); }
  const owner = card.locator('[data-owner-mode="owner"]');
  await expect(owner).toBeVisible();
  await expect(card.locator('[data-owner-mode="user"]')).toHaveAttribute('aria-pressed', 'true');
  await owner.click();
  await expect(owner).toHaveAttribute('aria-pressed', 'true');
  await expect(owner).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('meowzDashboardViewMode'))).toBe('owner');
  expect(calls.filter(path => path === '/api/dashboard/guilds')).toHaveLength(1);
  await assertBounds(page);
  await page.screenshot({ path: testInfo.outputPath('owner-settings.png'), fullPage: true, animations: 'disabled' });
  await page.reload();
  await expect(card.locator('[data-owner-mode="owner"]')).toHaveAttribute('aria-pressed', 'true');
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('Non-owner and unavailable access never expose owner mode controls', async ({ page }) => {
  const { writes, errors } = await fixture(page, { authenticated: true });
  await page.goto('/dashboard/settings');
  await expect(form(page).locator('[data-settings-view-mode]')).toContainText('Owner View is only available to the bot owner.');
  await expect(form(page).locator('[data-owner-mode]')).toHaveCount(0);
  await page.route('**/api/dashboard/guilds?*', route => route.fulfill({ status: 503, json: { error: 'Offline fixture' } }));
  await page.reload();
  await expect(form(page).locator('[data-settings-view-mode]')).toContainText('Could not verify owner mode.');
  await expect(form(page).locator('[data-owner-mode]')).toHaveCount(0);
  await changeLanguage(page, 'de');
  await assertBounds(page);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('Demo view preference stays separate from the real account', async ({ page }, testInfo) => {
  const { writes, errors, calls } = await fixture(page);
  await page.addInitScript(() => {
    localStorage.setItem('meowzDashboardViewMode', 'user');
  });
  await page.goto('/demo/settings');
  const owner = form(page).locator('[data-owner-mode="owner"]');
  await expect(owner).toBeVisible();
  await owner.click();
  await expect(owner).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => [localStorage.getItem('meowzDashboardViewMode'), localStorage.getItem('meowzDemoDashboardViewMode')])).toEqual(['user', 'owner']);
  await changeLanguage(page, 'fr');
  await assertBounds(page);
  await page.screenshot({ path: testInfo.outputPath('demo-settings.png'), fullPage: true, animations: 'disabled' });
  await page.reload();
  await expect(owner).toHaveAttribute('aria-pressed', 'true');
  expect(calls.filter(path => path.startsWith('/api/dashboard/'))).toEqual([]);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('Signed-in profile uses a valid Discord image, retries same-origin, and falls back safely', async ({ page }, testInfo) => {
  const avatar = 'a'.repeat(32);
  const { errors, writes } = await fixture(page, { authenticated: true, isOwner: true, profile: { ...user, avatar, globalName: 'Profile Tester' } });
  // A tiny valid image keeps browser image loading deterministic without calling Discord.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRysAAAAASUVORK5CYII=', 'base64');
  let direct = true, proxy = true;
  const requestedSizes = [];
  await page.route('https://cdn.discordapp.com/avatars/**', route => {
    requestedSizes.push(new URL(route.request().url()).searchParams.get('size'));
    return direct ? route.fulfill({ contentType: 'image/png', body: png }) : route.abort();
  });
  await page.route('**/api/me/avatar?*', route => proxy
    ? route.fulfill({ contentType: 'image/png', body: png })
    : route.fulfill({ status: 404, body: '' }));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async value => { window.__copiedAccountId = value; }
    } });
  });
  await page.goto('/dashboard/settings');
  const account = form(page).locator('[data-settings-account]');
  await expect(account.locator('[data-settings-display-name]')).toHaveText('Profile Tester');
  await expect(account.locator('[data-settings-user-id]')).toHaveText(user.id);
  const picture = account.locator('[data-account-avatar-image]');
  await expect(picture).toHaveClass(/is-loaded/);
  expect(requestedSizes.length).toBeGreaterThan(0);
  expect(requestedSizes.every(size => ['64', '128', '256'].includes(size))).toBe(true);
  const mobile = await page.locator('[data-menu-toggle]').isVisible();
  if (mobile) await page.locator('[data-menu-toggle]').click();
  else await page.locator('[data-profile-toggle]').click();
  const nav = page.locator(mobile ? '[data-auth-scope="mobile"]' : '[data-auth-scope="desktop"]');
  const menuImages = nav.locator('[data-account-avatar-image]');
  await expect(menuImages).toHaveCount(mobile ? 1 : 2);
  for (const image of await menuImages.all()) await expect(image).toHaveClass(/is-loaded/);
  await page.keyboard.press('Escape');
  await account.locator('[data-copy-account-id]').click();
  expect(await page.evaluate(() => window.__copiedAccountId)).toBe(user.id);
  await expect(account.getByRole('link', { name: 'Logout' })).toHaveAttribute('href', '/auth/logout');
  direct = false;
  await page.reload();
  await expect(picture).toHaveClass(/is-loaded/);
  await expect(picture).toHaveAttribute('src', /\/api\/me\/avatar\?/);
  proxy = false;
  await page.reload();
  await expect(account.locator('[data-account-avatar-image]')).toHaveCount(0);
  await expect(account.locator('.account-avatar-initial')).toHaveText('P');
  await assertBounds(page);
  if (page.viewportSize().width === 390) {
    await page.setViewportSize({ width: 320, height: 800 });
    await assertBounds(page);
  }
  await page.screenshot({ path: testInfo.outputPath('account-settings.png'), fullPage: true, animations: 'disabled' });
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});
