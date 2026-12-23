const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const BASE_URL = (process.env.MONITOR_URL || 'https://meowz.up.railway.app').replace(/\/$/, '');
const ARTIFACT_DIR = path.join(process.cwd(), 'test-results', 'website-monitor');
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function artifactName(route) {
  const clean = route === '/' ? 'home' : route.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-');
  return `${clean || 'page'}.png`;
}

async function openAndCheck(page, route, expectedText) {
  const consoleErrors = [];
  const failedRequests = [];

  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });

  page.on('requestfailed', (request) => {
    failedRequests.push(`${request.method()} ${request.url()} ${request.failure()?.errorText || ''}`);
  });

  page.on('response', (response) => {
    const status = response.status();
    if (status >= 400) {
      const url = response.url();
      const isExpectedAuthProbe = url.includes('/api/auth/me') && [401, 403].includes(status);
      if (!isExpectedAuthProbe) {
        failedRequests.push(`${status} ${url}`);
      }
    }
  });

  const url = `${BASE_URL}${route}`;
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  expect(response, `${route} should return a response`).toBeTruthy();
  expect(response.status(), `${route} should not be 404/500`).toBeLessThan(400);

  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});

  await expect(page.locator('body')).toContainText(expectedText, { timeout: 15000 });

  const bodyText = await page.locator('body').innerText();
  expect(bodyText, `${route} should not stay stuck on login loading`).not.toMatch(/Checking login\.\.\./i);
  expect(bodyText, `${route} should not show a generic 404 page`).not.toMatch(/Cannot GET|404 Not Found/i);

  const realMissingAssets = failedRequests.filter((entry) => !entry.includes('/favicon.ico'));
  expect(realMissingAssets, `${route} should not have missing API/assets`).toEqual([]);

  const severeConsoleErrors = consoleErrors.filter((entry) => !/favicon|ResizeObserver/i.test(entry));
  expect(severeConsoleErrors, `${route} should not log console errors`).toEqual([]);
  const screenshotPath = path.join(ARTIFACT_DIR, artifactName(route));
  try {
    await page.screenshot({ path: screenshotPath, fullPage: true, timeout: 5000 });
  } catch {
    // Screenshot capture is supplemental evidence, not the availability check.
    await page.screenshot({ path: screenshotPath, timeout: 3000 }).catch(() => console.warn(`Could not capture ${route} screenshot`));
  }
}

test.describe('Meowz public website monitor', () => {
  test.setTimeout(60000);
  test('bot readiness is online without internal diagnostics', async ({ request }) => {
    await expect.poll(async () => {
      const response = await request.get(BASE_URL + '/api/bot-stats/diagnostics');
      if (response.status() !== 200) return false;
      const data = await response.json();
      expect(data.diagnostics).toEqual({ service: 'bot', reachable: true, online: true });
      expect(response.headers()['cache-control']).toContain('no-store');
      return data.ok === true;
    }, { timeout: 45000 }).toBe(true);
  });

  test('public stylesheet is delivered compressed and revalidated', async ({ request }) => {
    const response = await request.get(BASE_URL + '/css/main.css', { headers: { 'Accept-Encoding': 'br, gzip' } });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-encoding']).toMatch(/^(?:br|gzip)$/);
    expect(response.headers()['vary']).toMatch(/accept-encoding/i);
    expect(response.headers()['cache-control']).toContain('max-age=0');
    expect(response.headers()['content-type']).toContain('text/css');
    expect((await response.text()).length).toBeGreaterThan(10000);
  });

  test('protected server diagnostics reject anonymous users', async ({ request }) => {
    const response = await request.get(BASE_URL + '/api/dashboard/servers/111111111111111111/panel-diagnostics');
    expect(response.status()).toBe(401);
    expect(response.headers()['cache-control']).toContain('no-store');
    expect((await response.json()).ok).toBe(false);
  });

  test('homepage loads bot status and live stats', async ({ page }) => {
    await openAndCheck(page, '/', 'Meowz');
    await expect(page.locator('body')).toContainText(/Bot online|Live|Checking bot status/i, { timeout: 15000 });
  });

  test('documentation loads slash command reference', async ({ page }) => {
    await openAndCheck(page, '/docs', 'Find slash commands');
    await expect(page.getByRole('heading', { name: 'Documentation', exact: true })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Search commands' })).toBeVisible();
    await expect(page.locator('[data-command-summary]')).toHaveText(/\bof [1-9]\d* commands\b/i, { timeout: 15000 });
    await expect(page.locator('[data-commands-body] .meowz-command-card:not(.skeleton-block)').first()).toBeVisible();
  });

  test('changelog loads', async ({ page }) => {
    await openAndCheck(page, '/changelog', 'Changelog');
  });

  test('demo entry loads with banner and fake user', async ({ page }) => {
    await openAndCheck(page, '/demo', 'Demo Mode');
    await expect(page.locator('body')).toContainText(/Demo|Preview/i);
  });

  test('demo dashboard loads without real auth', async ({ page }) => {
    await openAndCheck(page, '/demo/dashboard', 'Demo Mode');
    await expect(page.locator('body')).toContainText(/Owner View|User View|server/i);
    await expect(page.locator('body')).not.toContainText(/Login with Discord|required/i);
  });

  test('demo settings loads without real auth', async ({ page }) => {
    await openAndCheck(page, '/demo/settings', 'Demo Mode');
    await expect(page.locator('body')).toContainText(/Settings|Theme|Language/i);
    await expect(page.locator('body')).not.toContainText(/Login with Discord|required/i);
  });
});
