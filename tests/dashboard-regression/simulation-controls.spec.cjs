const { test, expect } = require('@playwright/test');
const guildId = '111111111111111111';
const channelId = '222222222222222222';
const base = '/dashboard/server/' + guildId;
const server = {
  id: guildId, name: 'Simulation fixture', memberCount: 2, manageable: true,
  channels: [{ id: channelId, name: 'logs', type: 0 }],
};
const endpoint = '/api/dashboard/servers/' + guildId;

async function fixture(page, { holdSave = false, failSave = false } = {}) {
  const calls = [], errors = [];
  let release, rejectSave = failSave, saved = {
    enabled: true, channelId, messageEvents: true, memberEvents: true, moderationEvents: true, voiceEvents: true,
  };
  const gate = new Promise(resolve => { release = resolve; });
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url()), pathname = url.pathname;
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (pathname === '/api/me') return route.fulfill({ json: { authenticated: true, user: { id: '999999999999999999', username: 'Tester' } } });
    if (pathname === '/api/site-version') return route.fulfill({ json: { ok: true, version: 'fixture' } });
    if (pathname === '/api/dashboard/guilds') return route.fulfill({ json: { ok: true, installed: [server], available: [] } });
    if (pathname === endpoint) return route.fulfill({ json: { ok: true, server } });
    if (pathname === endpoint + '/logs') {
      if (route.request().method() === 'GET') return route.fulfill({ json: { ok: true, settings: saved } });
      calls.push('save');
      if (holdSave) await gate;
      if (rejectSave) return route.fulfill({ status: 503, json: { ok: false, error: 'Fixture save failure' } });
      saved = route.request().postDataJSON();
      return route.fulfill({ json: { ok: true, settings: saved } });
    }
    if (pathname.startsWith(endpoint + '/simulations/')) {
      calls.push('simulate:' + pathname.split('/').at(-1));
      return route.fulfill({ json: { ok: true, message: 'Fixture simulation sent' } });
    }
    if (pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: { ok: false, error: 'Offline fixture' } });
    return route.continue();
  });
  return { calls, errors, release, allowSave: () => { rejectSave = false; } };
}

async function changeLogSetting(page, key, value) {
  await page.locator(`[data-settings-form="logs"] input[name="${key}"]`).evaluate((input, checked) => {
    input.checked = checked;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

test('Shared simulation controller saves pending settings before sending one event', async ({ page }) => {
  const { calls, errors } = await fixture(page);
  await page.goto(base + '#logs');
  const button = page.locator('[data-simulation-event="log-member"]');
  const result = page.locator('[data-simulation-result]');
  const bar = page.locator('[data-global-save-bar]');
  await expect(button).toHaveText('Member Join');
  await changeLogSetting(page, 'messageEvents', false);
  await expect(button).toHaveText('Save & Member Join');
  await expect(bar).toBeVisible();
  await button.click();
  await expect(result).toHaveText('Fixture simulation sent');
  expect(calls).toEqual(['save', 'simulate:log-member']);
  await expect(bar).toHaveCount(0);
  await expect(button).toHaveText('Member Join');
  expect(errors).toEqual([]);

  const styles = await page.evaluate(() => Array.from(document.styleSheets).map(sheet => sheet.href || ''));
  for (const name of ['leveling-role-manager.css', 'leveling-role-actions.css']) {
    expect(styles.filter(href => href.endsWith('/dashboard/' + name))).toHaveLength(1);
    expect(styles.findIndex(href => href.endsWith('/dashboard/' + name))).toBeGreaterThan(styles.findIndex(href => href.endsWith('/components/site-shell.css')));
  }
  expect(await page.evaluate(() => {
    const grid = [...document.styleSheets].find(sheet => sheet.href?.endsWith('/dashboard/card-grid.css'));
    return [...grid.cssRules].some(rule => rule.href?.includes('leveling-role-manager.css'));
  })).toBe(false);
});

test('A failed save blocks simulation and retry uses the same draft', async ({ page }) => {
  const state = await fixture(page, { failSave: true });
  await page.goto(base + '#logs');
  const button = page.locator('[data-simulation-event="log-member"]');
  await expect(button).toHaveText('Member Join');
  await changeLogSetting(page, 'messageEvents', false);
  await button.click();
  await expect(page.locator('[data-simulation-result]')).toContainText('Settings could not be saved');
  expect(state.calls).toEqual(['save']);
  await expect(button).toHaveText('Save & Member Join');
  await expect(page.locator('[data-global-save-bar]')).toBeVisible();
  state.allowSave();
  await button.click();
  await expect(page.locator('[data-simulation-result]')).toHaveText('Fixture simulation sent');
  expect(state.calls).toEqual(['save', 'save', 'simulate:log-member']);
  expect(state.errors).toEqual([]);
});

test('Switching tabs during a pending save never sends a stale simulation', async ({ page }) => {
  const state = await fixture(page, { holdSave: true });
  try {
    await page.goto(base + '#logs');
    const button = page.locator('[data-simulation-event="log-member"]');
    await expect(button).toHaveText('Member Join');
    await changeLogSetting(page, 'messageEvents', false);
    await button.click();
    await expect.poll(() => state.calls).toEqual(['save']);
    await expect(button).toHaveText('Saving settings…');
    await page.evaluate(() => { location.hash = 'overview'; });
    await expect(page.locator('.dash-overview-page')).toBeVisible();
    state.release();
    await expect(page.locator('[data-global-save-bar]')).toHaveCount(0);
    await page.evaluate(() => { location.hash = 'logs'; });
    await expect(page.locator('[data-simulation-event="log-member"]')).toHaveText('Member Join');
    expect(state.calls).toEqual(['save']);
    expect(state.errors).toEqual([]);
  } finally { state.release(); }
});

test('Newer edits during a pending save prevent simulation of stale settings', async ({ page }) => {
  const state = await fixture(page, { holdSave: true });
  try {
    await page.goto(base + '#logs');
    const button = page.locator('[data-simulation-event="log-member"]');
    await expect(button).toHaveText('Member Join');
    await changeLogSetting(page, 'messageEvents', false);
    await button.click();
    await expect.poll(() => state.calls).toEqual(['save']);
    await changeLogSetting(page, 'memberEvents', false);
    state.release();
    await expect(page.locator('[data-simulation-result]')).toContainText('Newer changes remain unsaved');
    await expect(page.locator('[data-global-save-bar]')).toBeVisible();
    await expect(button).toHaveText('Save & Member Join');
    expect(state.calls).toEqual(['save']);
    expect(state.errors).toEqual([]);
  } finally { state.release(); }
});
