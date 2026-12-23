const { test, expect } = require('@playwright/test');

const cases = [
  { route: '/', marker: '[data-status-pill]', expected: 'Bot online' },
  { route: '/docs', marker: '[data-command-summary]', expected: /of 1 commands?/i },
  { route: '/changelog', marker: '[data-changelog-summary]', expected: /updates?/i },
];

for (const item of cases) {
  test(`Public content at ${item.route} loads before session status resolves`, async ({ page }) => {
    let release, authStarted = false, authFinished = false;
    const pending = new Promise(resolve => { release = resolve; });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
      if (url.pathname === '/api/me') {
        authStarted = true;
        await pending;
        authFinished = true;
        return route.fulfill({ json: { authenticated: false, user: null } });
      }
      if (url.pathname === '/api/bot-stats') return route.fulfill({ json: { ok: true, online: true, botName: 'Meowz', servers: 10, users: 100, commands: 1, ping: 20 } });
      if (url.pathname === '/api/bot-commands') return route.fulfill({ json: { ok: true, commands: [{ name: 'ping', category: 'Utility', description: 'Check latency.', visibility: 'public', options: [] }] } });
      if (url.pathname === '/api/site-version') return route.fulfill({ json: { ok: true, version: 'fixture' } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: { ok: false } });
      return route.continue();
    });
    try {
      await page.goto(item.route, { waitUntil: 'domcontentloaded' });
      await expect.poll(() => authStarted).toBe(true);
      await expect(page.locator(item.marker)).toContainText(item.expected, { timeout: 5000 });
      expect(authFinished).toBe(false);
    } finally { release(); }
    await expect(page.locator('body')).toHaveClass(/dashboard-signed-out/);
    expect(errors).toEqual([]);
  });
}

test('Protected dashboard remains gated while auth is pending', async ({ page }) => {
  let release, authStarted = false;
  const pending = new Promise(resolve => { release = resolve; });
  let protectedRequests = 0;
  await page.route('**/api/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/me') {
      authStarted = true;
      await pending;
      return route.fulfill({ json: { authenticated: false, user: null } });
    }
    if (pathname.startsWith('/api/dashboard/')) protectedRequests++;
    if (pathname === '/api/site-version') return route.fulfill({ json: { ok: true, version: 'fixture' } });
    return route.fulfill({ status: 503, json: { ok: false } });
  });
  try {
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await expect.poll(() => authStarted).toBe(true);
    await expect(page.locator('[data-dashboard]')).toBeHidden();
    expect(protectedRequests).toBe(0);
  } finally { release(); }
  await expect(page.locator('[data-dashboard-guest]')).toBeVisible();
  expect(protectedRequests).toBe(0);
});
