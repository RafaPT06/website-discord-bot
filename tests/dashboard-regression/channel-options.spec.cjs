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
