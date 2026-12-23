const { test, expect } = require('@playwright/test');

test('Logs panel activity is opt-in, responsive and read-only in demo mode', async ({ page }) => {
  const calls = [], writes = [], errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
      if (url.pathname.endsWith('/panel-activity')) calls.push(url.pathname);
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) writes.push(req.method() + ' ' + url.pathname);
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Offline fixture' }) });
    }
    return route.continue();
  });
  await page.goto('/demo/server/demo-souless#logs');
  const card = page.locator('[data-panel-activity]');
  await expect(card).toBeVisible();
  await expect(card.locator('[data-activity-row]')).toHaveCount(0);
  await card.getByRole('button', { name: 'Load activity' }).click();
  await expect(card.locator('[data-activity-row]')).toHaveCount(9);
  await expect(card.locator('[data-activity-row="commands"]').first()).toContainText('/help');
  await expect(card.locator('[data-activity-row="latency"]').first()).toContainText('Max 520 ms');
  await expect(card.locator('[data-activity-row="events"]').first()).toContainText('Feed test sent');
  expect(await card.evaluate(el => el.closest('form'))).toBeNull();
  await expect(card.locator('[data-activity-summary]')).toContainText('Demo results');
  const overflow = await card.evaluate(el => el.scrollWidth > el.clientWidth + 2);
  expect(overflow).toBe(false);
  await card.getByRole('button', { name: 'Refresh activity' }).click();
  await expect(card.locator('[data-activity-row]')).toHaveCount(9);
  expect(calls).toEqual([]);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
