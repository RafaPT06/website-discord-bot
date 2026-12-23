const { test, expect } = require('@playwright/test');

test('Overview panel diagnostics is opt-in, responsive and read-only in demo mode', async ({ page }) => {
  const calls = [], writes = [], errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
      if (url.pathname.endsWith('/panel-diagnostics')) calls.push(url.pathname);
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) writes.push(req.method() + ' ' + url.pathname);
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Offline fixture' }) });
    }
    return route.continue();
  });
  await page.goto('/demo/server/demo-souless#overview');
  const card = page.locator('[data-panel-diagnostics]');
  await expect(card).toBeVisible();
  await expect(card.locator('[data-panel-row]')).toHaveCount(0);
  await card.getByRole('button', { name: 'Run diagnostics' }).click();
  await expect(card.locator('[data-panel-row]')).toHaveCount(9);
  await expect(card.locator('[data-panel-row="ManageChannels"]')).toContainText('Missing');
  await expect(card.locator('[data-panel-row="feed"]')).toContainText('#general · Level 2');
  await expect(card.locator('[data-panel-row="roblox"]')).toContainText('Not configured');
  await expect(card.locator('[data-panel-summary]')).toContainText('Demo results');
  await expect(card.locator('[data-system-editor]')).toContainText('Demo preview only');
  await expect(card.locator('[data-system-save="deploy"]')).toBeDisabled();
  await expect(card.locator('[data-system-save="feed-level"]')).toBeDisabled();
  const overflow = await card.evaluate(el => el.scrollWidth > el.clientWidth + 2);
  expect(overflow).toBe(false);
  await card.getByRole('button', { name: 'Run again' }).click();
  await expect(card.locator('[data-panel-row]')).toHaveCount(9);
  expect(calls).toEqual([]);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
