const { test, expect } = require('@playwright/test');

test('custom channel select preserves an unavailable saved ID until explicitly changed', async ({ page }) => {
  await page.route('**/channel-options-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html><body></body></html>',
  }));
  await page.goto('/channel-options-fixture');
  await page.evaluate(async () => {
    const { renderChannelOptions, textChannels } = await import('/js/components/forms.js');
    const { initCustomSelects } = await import('/js/components/customSelect.js');
    const form = document.createElement('form');
    form.id = 'channel-test-form';
    form.innerHTML = '<input name="enabled" type="checkbox" checked><select name="channelId">' +
      renderChannelOptions(textChannels({ channels: [{id: 'live', name: 'general', type: 0}] }), 'saved') +
      '</select>';
    document.body.append(form);
    initCustomSelects();
  });
  const form = page.locator('#channel-test-form');
  const select = form.locator('select');
  await expect(select).toHaveValue('saved');
  await expect(form.locator('[data-meowz-select-value]')).toHaveText('Unavailable channel (saved)');
  await form.locator('input[name="enabled"]').uncheck();
  expect(await form.evaluate(node => new FormData(node).get('channelId'))).toBe('saved');
  await form.locator('[data-meowz-select-trigger]').evaluate(node => node.click());
  await form.locator('[data-meowz-select-option][data-value="live"]').evaluate(node => node.click());
  await expect(select).toHaveValue('live');
  await expect(form.locator('[data-meowz-select-value]')).toHaveText('#general');
  expect(await form.evaluate(node => new FormData(node).get('channelId'))).toBe('live');
});


test('feature-specific permission hints update with welcome style while preserving the selection', async ({ page }) => {
  await page.route('**/permission-options-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html><body></body></html>',
  }));
  await page.goto('/permission-options-fixture');
  await page.evaluate(async () => {
    const { channelSelectField } = await import('/js/components/forms.js');
    const { CHANNEL_PERMISSIONS } = await import('/js/components/channelPermissions.js');
    const { initCustomSelects } = await import('/js/components/customSelect.js');
    const { mountDashboardSettingsForm } = await import('/js/components/dashboardSettingsForm.js');
    const server = { channels: [
      { id: 'text', name: 'messages', type: 0, botPermissions: { ViewChannel: true, SendMessages: true, EmbedLinks: true, AttachFiles: false } },
      { id: 'unknown', name: 'unknown', type: 0 },
    ] };
    const form = document.createElement('form');
    form.id = 'permission-form';
    form.innerHTML = channelSelectField(server, 'welcomeChannelId', 'Welcome Channel', 'text', 'welcome', CHANNEL_PERMISSIONS.text) +
      '<label>Style<select name="welcomeStyle"><option>Text only</option><option>Custom Card (Modern)</option></select></label>';
    document.body.append(form);
    mountDashboardSettingsForm(form, { section: 'welcome', onDraft() {}, onSubmit() {} });
    initCustomSelects();
  });
  const form = page.locator('#permission-form');
  const field = form.locator('.dash-field');
  const select = field.locator('select');
  const feedback = field.locator('[data-channel-permission-feedback]');
  await expect(feedback).toBeHidden();
  await form.locator('select[name="welcomeStyle"]').evaluate(node => {
    node.value = 'Custom Card (Modern)';
    node.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(feedback).toContainText('Missing bot permissions: Attach Files');
  await expect(field.locator('[data-meowz-select-trigger]')).toHaveAttribute('aria-describedby', /channel-permissions/);
  await expect(field.locator('[data-meowz-select-value]')).toHaveText('#messages');
  expect(await form.evaluate(node => new FormData(node).get('welcomeChannelId'))).toBe('text');
  await field.locator('[data-meowz-select-trigger]').evaluate(node => node.click());
  await expect(field.locator('[data-meowz-select-option][data-value="text"]')).toContainText('Attach Files');
  await expect(field.locator('[data-meowz-select-option][data-value="unknown"]')).toContainText('Bot permissions unknown');
  await field.locator('[data-meowz-select-option][data-value="unknown"]').evaluate(node => node.click());
  await expect(select).toHaveValue('unknown');
  await expect(feedback).toContainText('Bot permissions unknown');
  await field.locator('[data-meowz-select-trigger]').evaluate(node => node.click());
  await field.locator('[data-meowz-select-option][data-value="text"]').evaluate(node => node.click());
  await form.locator('select[name="welcomeStyle"]').evaluate(node => {
    node.value = 'Text only';
    node.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(feedback).toBeHidden();
  await expect(select).toHaveValue('text');
});

test('channel refresh replaces only pickers, recovers unavailable lists and preserves drafts', async ({ page }) => {
  await page.route('**/refresh-options-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html><body></body></html>',
  }));
  await page.goto('/refresh-options-fixture');
  await page.evaluate(async () => {
    const { channelSelectField, renderChannelSelectField, refreshChannelSelectFields } = await import('/js/components/forms.js');
    const { CHANNEL_PERMISSIONS } = await import('/js/components/channelPermissions.js');
    const { initCustomSelects } = await import('/js/components/customSelect.js');
    const form = document.createElement('form');
    form.id = 'refresh-form';
    form.innerHTML = '<textarea name="message">unsaved draft</textarea>' +
      channelSelectField({}, 'unavailable', 'Unavailable list', 'saved', 'general', CHANNEL_PERMISSIONS.card) +
      renderChannelSelectField([{ id: 'old', name: 'old' }], 'removed', 'Removed channel', 'old', { includeAnnouncements: false, disabled: true });
    document.body.append(form);
    initCustomSelects();
    window.originalForm = form;
    window.originalTextarea = form.elements.message;
    window.changeCount = 0;
    form.addEventListener('change', () => window.changeCount++);
    refreshChannelSelectFields(form, [
      { id: 'saved', name: 'renamed', type: 0, botPermissions: { ViewChannel: true, SendMessages: true, EmbedLinks: true, AttachFiles: false } },
      { id: 'ann', name: 'news', type: 5 },
      { id: 'voice', name: 'voice', type: 2 },
    ]);
  });
  const form = page.locator('#refresh-form');
  const recovered = form.locator('select[name="unavailable"]');
  await expect(recovered).toHaveValue('saved');
  await expect(recovered).toBeEnabled();
  await expect(form.locator('[data-channel-permission-feedback]')).toContainText('Attach Files');
  await expect(recovered.locator('option[value="ann"]')).toHaveCount(1);
  await expect(recovered.locator('option[value="voice"]')).toHaveCount(0);
  const removed = form.locator('select[name="removed"]');
  await expect(removed).toHaveValue('old');
  await expect(removed).toBeDisabled();
  await expect(removed.locator('option[value="ann"]')).toHaveCount(0);
  await expect(form.locator('[data-meowz-select-value]').last()).toHaveText('Unavailable channel (old)');
  expect(await page.evaluate(() => ({
    sameForm: document.querySelector('#refresh-form') === window.originalForm,
    sameTextarea: document.querySelector('textarea') === window.originalTextarea,
    message: window.originalTextarea.value,
    changes: window.changeCount,
  }))).toEqual({ sameForm: true, sameTextarea: true, message: 'unsaved draft', changes: 0 });
});

test('authenticated channel refresh preserves the welcome draft and newer list across tabs', async ({ page }) => {
  const id = '111111111111111111', old = '222222222222222222', fresh = '333333333333333333';
  const server = { id, name: 'Refresh fixture', memberCount: 2, manageable: true, channelSource: 'bot-api', channels: [{ id: old, name: 'old', type: 0 }] };
  const writes = [], reads = [], errors = [];
  let refreshes = 0, fail = false, release;
  const gate = new Promise(resolve => { release = resolve; });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/auth/')) return route.continue();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && !url.pathname.startsWith('/api/dashboard/preview/')) writes.push(request.method() + ' ' + url.pathname);
    return route.fulfill({ status: 503, json: { error: 'Offline regression fixture' } });
  });
  await page.route('**/api/me', route => route.fulfill({ json: { authenticated: true, user: { id: '999999999999999999', username: 'Tester' } } }));
  await page.route(/\/api\/dashboard\/guilds(?:\?.*)?$/, route => route.fulfill({ json: { ok: true, installed: [server], available: [] } }));
  await page.route('**/api/dashboard/servers/' + id, route => { reads.push('server'); return route.fulfill({ json: { ok: true, server } }); });
  await page.route('**/api/dashboard/servers/' + id + '/welcome', route => { reads.push('welcome'); return route.fulfill({ json: { ok: true, settings: { welcomeEnabled: true, welcomeChannelId: old, welcomeMessage: 'Original', welcomeStyle: 'Text only' } } }); });
  await page.route('**/api/dashboard/servers/' + id + '/logs', route => { reads.push('logs'); return route.fulfill({ json: { ok: true, settings: { enabled: false, channelId: old } } }); });
  await page.route('**/api/dashboard/servers/' + id + '/channels', async route => {
    refreshes++;
    await gate;
    if (fail) return route.fulfill({ status: 503, json: { error: 'Unavailable fixture' } });
    return route.fulfill({ json: { ok: true, guildId: id, source: 'bot-api', channels: [{ id: fresh, name: 'new', type: 0, botPermissions: { ViewChannel: true, SendMessages: true, EmbedLinks: true, AttachFiles: false } }] } });
  });
  try {
    await page.goto('/dashboard/server/' + id + '#welcome');
    const form = page.locator('[data-settings-form="welcome"]');
    const button = page.locator('[data-refresh-channels]');
    const status = page.locator('[data-channel-refresh-status]');
    await expect(form).toBeVisible();
    await expect(button).toBeEnabled();
    await form.locator('textarea[name="welcomeMessage"]').fill('My unsaved draft');
    await form.locator('select[name="welcomeStyle"]').evaluate(node => {
      node.value = 'Custom Card (Modern)';
      node.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await form.evaluate(node => { window.originalChannelRefreshForm = node; });
    const before = reads.slice();
    await button.click();
    await expect(button).toBeDisabled();
    await form.locator('textarea[name="welcomeMessage"]').fill('Edited during request');
    release();
    await expect(status).toContainText('Channel list updated');
    expect(reads).toEqual(before);
    expect(refreshes).toBe(1);
    expect(await form.evaluate(node => node === window.originalChannelRefreshForm)).toBe(true);
    await expect(form.locator('textarea[name="welcomeMessage"]')).toHaveValue('Edited during request');
    await expect(form.locator('select[name="welcomeChannelId"]')).toHaveValue(old);
    await expect(form.locator('select[name="welcomeChannelId"] option[value="' + fresh + '"]')).toContainText('Attach Files');
    await expect(page.locator('[data-global-save-bar]')).toContainText('Welcome');
    await page.evaluate(() => { location.hash = 'logs'; });
    await expect(page.locator('[data-settings-form="logs"] select[name="channelId"] option[value="' + fresh + '"]')).toHaveCount(1);
    await page.evaluate(() => { location.hash = 'welcome'; });
    await expect(form.locator('textarea[name="welcomeMessage"]')).toHaveValue('Edited during request');
    await expect(form.locator('select[name="welcomeChannelId"]')).toHaveValue(old);
    fail = true;
    await button.click();
    await expect(status).toContainText('Previous list kept');
    await expect(form.locator('select[name="welcomeChannelId"] option[value="' + fresh + '"]')).toHaveCount(1);
    expect(refreshes).toBe(2);
    expect(errors).toEqual([]);
    expect(writes).toEqual([]);
  } finally { release(); }
  await page.goto('/demo/server/demo-souless#welcome');
  await expect(page.locator('[data-settings-form="welcome"]')).toBeVisible();
  await expect(page.locator('[data-refresh-channels]')).toHaveCount(0);
});
