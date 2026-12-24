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
