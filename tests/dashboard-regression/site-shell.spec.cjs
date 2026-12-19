const { test, expect } = require('@playwright/test');

const user = { id: '123456789012345678', username: 'test_user', globalName: 'A very long example Discord account name', avatar: null };

async function fixture(page, authenticated = false, gate = null) {
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (url.pathname === '/api/me') {
      if (gate) await gate;
      return route.fulfill({ json: authenticated ? { authenticated, user } : { authenticated } });
    }
    if (/^\/(api|auth)\//.test(url.pathname)) return route.fulfill({ status: 503, json: { error: 'Offline fixture' } });
    return route.continue();
  });
  return errors;
}

test('Guest navigation preserves settings, current route and public footer', async ({ page }, testInfo) => {
  const errors = await fixture(page);
  await page.goto('/docs');
  const menuToggle = page.locator('[data-menu-toggle]');
  const mobile = await menuToggle.isVisible();
  if (mobile) await menuToggle.click();
  const host = page.locator(mobile ? '[data-mobile-nav-dialog]' : '[data-global-navbar]');
  const brand = host.locator('img.meowz-brand-image');
  await expect(brand).toBeVisible();
  await expect(brand).toHaveAttribute('src', '/assets/icons/meowz-mark.png');
  await expect.poll(() => brand.evaluate(img => img.naturalWidth)).toBe(128);
  await expect(host.getByRole('link', { name: 'Login with Discord' })).toHaveAttribute('href', '/auth/discord');
  await expect(host.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/dashboard/settings');
  await expect(host.getByRole('link', { name: 'Documentation' })).toHaveAttribute('aria-current', 'page');
  await expect(host.getByRole('link', { name: 'Dashboard', exact: true })).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('guest-navigation.png'), animations: 'disabled' });
  if (mobile) {
    await page.keyboard.press('Escape');
    await expect(menuToggle).toBeFocused();
    await expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
  }
  await expect(page.locator('.site-footer-links a[href="/demo/dashboard"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Authenticated account layout, delayed auth and focus behavior', async ({ page }, testInfo) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const errors = await fixture(page, true, gate);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const toggle = page.locator('[data-menu-toggle]');
  const mobile = await toggle.isVisible();
  try {
    if (mobile) {
      await toggle.click();
      await expect(page.locator('body')).toHaveClass(/menu-open/);
      await expect(page.locator('[data-menu-close]')).toBeFocused();
      await expect(page.locator('[data-mobile-nav-dialog] a[href="/dashboard/settings"]')).toBeVisible();
    }
  } finally { release(); }
  const account = page.locator(mobile ? '[data-auth-scope="mobile"]' : '[data-auth-scope="desktop"]');
  if (mobile) {
    await expect(account.locator('.site-account-header')).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/menu-open/);
  } else {
    const profile = account.locator('[data-profile-toggle]');
    await expect(profile).toBeVisible();
    await profile.click();
    await expect(profile).toHaveAttribute('aria-expanded', 'true');
    await expect(account.locator('[data-profile-menu]')).toBeVisible();
  }
  await expect((mobile ? page.locator('[data-mobile-nav-dialog]') : account).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/dashboard/settings');
  await expect(account.getByRole('link', { name: 'Logout' })).toHaveAttribute('href', '/auth/logout');
  await expect(page.locator('#nav-profile-panel')).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('signed-in-navigation.png'), animations: 'disabled' });
  if (mobile) {
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(page.locator('body')).not.toHaveClass(/menu-open/);
    await toggle.click();
    await page.setViewportSize({ width: 1100, height: 800 });
    await expect(page.locator('[data-mobile-nav-dialog]')).toBeHidden();
    await expect(page.locator('body')).not.toHaveClass(/menu-open/);
  } else {
    await page.keyboard.press('Escape');
    await expect(account.locator('[data-profile-toggle]')).toBeFocused();
    await expect(account.locator('[data-profile-menu]')).toBeHidden();
  }
  expect(errors).toEqual([]);
});

test('Demo account has its own routes and no real logout', async ({ page }, testInfo) => {
  const errors = await fixture(page);
  await page.goto('/demo/dashboard');
  const toggle = page.locator('[data-menu-toggle]');
  const mobile = await toggle.isVisible();
  if (mobile) await toggle.click();
  const account = page.locator(mobile ? '[data-auth-scope="mobile"]' : '[data-auth-scope="desktop"]');
  if (!mobile) await account.locator('[data-profile-toggle]').click();
  await expect((mobile ? page.locator('[data-mobile-nav-dialog]') : account).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/demo/settings');
  await expect(account.getByRole('link', { name: 'Exit Demo' })).toHaveAttribute('href', '/');
  await expect(account.locator('a[href="/auth/logout"]')).toHaveCount(0);
  await expect(page.locator(mobile ? '[data-mobile-nav-dialog] [data-route="/dashboard"]' : '.desktop-nav-links [data-route="/dashboard"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.site-footer-links')).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('demo-navigation.png'), animations: 'disabled' });
  expect(errors).toEqual([]);
});

test('Brand assets and homepage fallback stay consistent when Discord is unavailable', async ({ page }) => {
  const errors = await fixture(page);
  await page.goto('/');
  const brand = page.locator('[data-global-navbar] img.meowz-brand-image');
  await expect.poll(() => brand.evaluate(img => img.naturalWidth)).toBe(128);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/assets/icons/meowz-mark.png');
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://meowz.up.railway.app/assets/images/meowz-share.png');
  await expect(page.locator('[data-stat="status"]')).toHaveText('Unavailable');
  await expect(page.locator('[data-bot-avatar]')).toHaveCSS('background-image', /meowz-mark\.png/);
  const preview = await page.request.get('/assets/images/meowz-share.png');
  expect(preview.ok()).toBeTruthy();
  const png = await preview.body();
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);
  const legacy = await page.request.get('/preview.png');
  expect(legacy.ok()).toBeTruthy();
  expect(Buffer.compare(png, await legacy.body())).toBe(0);
  expect(errors).toEqual([]);
});
