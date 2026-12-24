const { test, expect } = require('@playwright/test');
const base = '/demo/server/demo-souless';

async function isolate(page) {
  const errors = [], writes = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
      // Rendering these three image previews uses POST for the input payload,
      // but does not mutate settings or Discord resources. Keep blocking the
      // request offline and record every other non-read method as a write.
      const imagePreview = request.method() === 'POST' &&
        /^\/api\/dashboard\/preview\/(welcome|goodbye|level-up)$/.test(url.pathname);
      if (!imagePreview && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
        writes.push(request.method() + ' ' + url.pathname);
      }
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Offline regression fixture' }) });
    }
    return route.continue();
  });
  return { errors, writes };
}

test('Logs renders and preview helper is available', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#logs');
  const form = page.locator('[data-settings-form="logs"]');
  await expect(form).toBeVisible();
  await expect(form.locator('.dash-log-status')).toHaveCount(4);
  const helper = await page.evaluate(async () => {
    const { logStatus } = await import('/js/pages/dashboard/Logs.js');
    return [logStatus('Test', true), logStatus('Test', false)];
  });
  expect(helper[0]).toContain('Enabled');
  expect(helper[1]).toContain('Disabled');
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Core tabs render without runtime errors', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#logs');
  await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
  for (const section of ['welcome', 'leveling', 'moderation', 'logs']) {
    await page.evaluate(section => { location.hash = section; }, section);
    await expect(page.locator('[data-settings-form="' + section + '"]')).toBeVisible();
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Extended demo tabs render with no API writes', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  for (const [section, marker] of [
    ['avatar-tracker', '[data-avatar-page]'],
    ['starboard', '[data-starboard-page]'],
    ['backups', '[data-backups-page]'],
    ['server-layout', '[data-server-layout-page]'],
    ['music-voice', '[data-music-voice-page]']
  ]) {
    await page.goto(base + '#' + section);
    await expect(page.locator(marker)).toBeVisible();
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Avatar Tracker demo controls are disabled', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#avatar-tracker');
  const root = page.locator('[data-avatar-page]');
  await expect(root).toBeVisible();
  await expect(root.locator('input[name="user"]')).toBeDisabled();
  const channels = root.locator('select[name="channelId"]');
  await expect(channels).toHaveCount(2);
  for (const select of await channels.all()) await expect(select).toBeDisabled();
  const triggers = root.locator('[data-meowz-select-trigger]');
  await expect(triggers).toHaveCount(2);
  for (const trigger of await triggers.all()) await expect(trigger).toBeDisabled();
  await expect(root.locator('[data-avatar-save]').first()).toBeDisabled();
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Shared dashboard styles and responsive card bounds', async ({ page }) => {
  await isolate(page);
  await page.goto(base + '#avatar-tracker');
  await expect(page.locator('[data-avatar-page]')).toBeVisible();
  const styles = await page.evaluate(() => Array.from(document.styleSheets).map(sheet => sheet.href || ''));
  for (const name of ['design-system', 'controls', 'surfaces', 'avatar-tracker']) {
    expect(styles.some(url => url.endsWith('/dashboard/' + name + '.css'))).toBeTruthy();
  }
  const bounds = await page.locator('[data-avatar-page]').evaluate(root => {
    const outer = root.getBoundingClientRect();
    return Array.from(root.querySelectorAll('.dash-card, .avatar-tracker-row')).every(card => {
      const rect = card.getBoundingClientRect();
      return rect.left >= outer.left - 1 && rect.right <= outer.right + 1;
    });
  });
  expect(bounds).toBeTruthy();
  await page.screenshot({ path: test.info().outputPath('avatar-tracker.png'), fullPage: true, animations: 'disabled' });
});

test('Server switcher uses fake demo servers and stays within the viewport', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#logs');
  await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
  const trigger = page.locator('[data-server-switcher-trigger]:visible').first();
  await expect(trigger).toBeVisible();
  await trigger.click();
  const menu = page.locator('[data-server-switcher-menu]:visible');
  await expect(menu.locator('[data-server-switcher-link]')).toHaveCount(3);
  await expect(menu.locator('[data-server-switcher-current]')).toContainText('#Souless');
  await expect(menu.locator('[data-server-id="demo-auu"]')).toBeVisible();
  const bounds = await menu.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(-1);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
  const search = menu.getByRole('searchbox', { name: 'Search servers' });
  await expect(search).toBeVisible();
  await search.fill('AUU');
  await expect(menu.locator('[data-server-switcher-link]:visible')).toHaveCount(1);
  await expect(menu.locator('[data-server-id="demo-auu"]')).toBeVisible();
  await expect(menu.locator('[data-server-switcher-current]')).toBeVisible();
  await search.fill('No matching server name');
  await expect(menu.locator('[data-server-switcher-link]:visible')).toHaveCount(0);
  await expect(menu.getByRole('status')).toHaveText('No matching servers.');
  await search.clear();
  await expect(menu.locator('[data-server-switcher-link]:visible')).toHaveCount(3);
  // Capture viewport-bound dialogs at the actual viewport size. A full-page
  // screenshot temporarily changes browser viewport geometry.
  await page.screenshot({ path: test.info().outputPath('server-switcher.png'), animations: 'disabled' });
  await expect(menu).toBeVisible();
  await menu.locator('[data-server-switcher-close]').click();
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Server picker protects unsaved settings and keeps the desktop popover anchored', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#logs');
  const field = page.locator('[data-settings-form="logs"] input[name="messageEvents"]');
  await expect(field).toBeAttached();
  await field.evaluate(el => {
    el.checked = !el.checked;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('[data-global-save-bar]')).toBeVisible();
  const trigger = page.locator('[data-server-switcher-trigger]:visible').first();
  await trigger.click();
  const menu = page.locator('[data-server-switcher-menu]:visible');
  await expect(menu).toBeVisible();
  if (page.viewportSize().width > 980) {
    expect(await menu.evaluate(el => el.matches(':modal'))).toBe(false);
    const [anchor, popover] = await Promise.all([trigger.boundingBox(), menu.boundingBox()]);
    expect(Math.abs(popover.x - anchor.x)).toBeLessThan(3);
    expect(popover.y).toBeGreaterThanOrEqual(anchor.y + anchor.height);
    await page.setViewportSize({ width: 1366, height: 768 });
    await expect(menu).toBeVisible();
    const resized = await menu.boundingBox();
    expect(resized.x + resized.width).toBeLessThanOrEqual(1366);
    expect(resized.y + resized.height).toBeLessThanOrEqual(768);
  }
  page.once('dialog', async confirmation => {
    expect(confirmation.message()).toContain('unsaved changes');
    await confirmation.dismiss();
  });
  await menu.locator('[data-server-id="demo-auu"]').click();
  await expect(page).toHaveURL(/demo\/server\/demo-souless#logs$/);
  await expect(menu).toBeVisible();
  await menu.locator('[data-server-switcher-close]').click();
  await expect(page.locator('[data-global-save-bar]')).toBeVisible();
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Compact mobile dashboard context keeps the server menu usable', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#logs');
  await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
  const context = page.locator('.dash-mobile-context');
  if (page.viewportSize().width > 980) {
    await expect(context).toBeHidden();
    return;
  }
  const breadcrumb = context.getByRole('navigation', { name: 'Dashboard breadcrumb' });
  const trigger = context.locator('[data-compact-server-switcher]');
  const check = async () => {
    await expect(context).toBeVisible();
    await expect(breadcrumb).toBeVisible();
    await expect(trigger).toBeVisible();
    const [crumbBounds, triggerBounds] = await Promise.all([breadcrumb.boundingBox(), trigger.boundingBox()]);
    expect(Math.abs((crumbBounds.y + crumbBounds.height / 2) - (triggerBounds.y + triggerBounds.height / 2))).toBeLessThan(2);
    expect(crumbBounds.x + crumbBounds.width).toBeLessThanOrEqual(triggerBounds.x + 1);
    expect(triggerBounds.height).toBeGreaterThanOrEqual(44);
    if (page.viewportSize().width <= 520) {
      await expect(breadcrumb.locator('[data-dashboard-server-crumb]')).toBeHidden();
      for (const crumb of [breadcrumb.getByRole('link', { name: 'Dashboard', exact: true }), breadcrumb.locator('[data-dashboard-active-crumb]')]) {
        await expect(crumb).toBeVisible();
        expect(await crumb.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      }
    }
    await trigger.click();
    const menu = page.locator('[data-server-switcher-menu]:visible');
    await expect(menu.locator('[data-server-switcher-link]')).toHaveCount(3);
    await expect(menu.locator('[data-server-switcher-current]')).toBeVisible();
    expect(await menu.evaluate(el => el.matches(':modal'))).toBe(true);
    await expect(menu).toHaveClass(/is-sheet/);
    const bounds = await menu.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(-1);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
    expect(bounds.width).toBeGreaterThan(triggerBounds.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
    expect(bounds.y + bounds.height).toBeGreaterThanOrEqual(page.viewportSize().height - 1);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.screenshot({ path: test.info().outputPath(`compact-server-menu-${page.viewportSize().width}.png`), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(menu).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(menu).toHaveCount(0);
  };
  await check();
  if (page.viewportSize().width <= 520) {
    await page.setViewportSize({ width: 320, height: 720 });
    await check();
  }
  await page.evaluate(() => { location.hash = 'overview'; });
  await expect(breadcrumb.locator('[data-dashboard-active-crumb]')).toBeHidden();
  await expect(breadcrumb.locator('[data-dashboard-server-crumb]')).toBeVisible();
  await page.evaluate(() => { location.hash = 'logs'; });
  await expect(breadcrumb.locator('[data-dashboard-active-crumb]')).toHaveText('Logs');
  await expect(breadcrumb.locator('[data-dashboard-active-crumb]')).toBeVisible();
  await trigger.click();
  await page.locator('[data-server-switcher-menu] [data-server-id="demo-auu"]').click();
  await expect(page).toHaveURL(/demo\/server\/demo-auu#overview$/);
  await expect(page.locator('[data-dashboard-server-shell="demo-auu"]')).toBeVisible();
  await page.goto('/demo/dashboard');
  await expect(context).toBeVisible();
  await expect(context.locator('[data-compact-server-switcher]')).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Mobile navigation surface has a bounded scroll area', async ({ page }) => {
  await isolate(page);
  await page.goto(base + '#logs');
  await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
  const toggle = page.locator('[data-menu-toggle]');
  if (!(await toggle.isVisible())) return;
  await toggle.click();
  const surface = page.locator('[data-mobile-nav-surface]');
  await expect(surface).toBeVisible();
  const bounds = await surface.boundingBox();
  expect(bounds.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
  await page.screenshot({ path: test.info().outputPath('navigation.png'), fullPage: true, animations: 'disabled' });
  await page.locator('[data-menu-close]').click();
  await expect(page.locator('[data-mobile-nav-dialog]')).not.toBeVisible();
});

test('Core dashboard cards fit their available content width', async ({ page }) => {
  await isolate(page);
  for (const [section, marker] of [
    ['overview', '.dash-grid.two'],
    ['welcome', '[data-settings-form="welcome"]'],
    ['leveling', '[data-settings-form="leveling"]'],
    ['moderation', '[data-moderation-page]'],
    ['logs', '[data-settings-form="logs"]'],
    ['ai-image-access', '[data-ai-page]']
  ]) {
    await page.goto(base + '#' + section);
    const host = page.locator('.dash-tab-content');
    await expect(host.locator(marker).first()).toBeVisible();
    await expect.poll(async () => host.evaluate(root => {
      const outer = root.getBoundingClientRect();
      return Array.from(root.querySelectorAll('.dash-card, .dash-preview, .dash-reward-editor'))
        .filter(el => el.getClientRects().length)
        .filter(el => { const r = el.getBoundingClientRect(); return r.left < outer.left - 2 || r.right > outer.right + 2; })
        .map(el => ({ className: el.className, left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right, hostLeft: outer.left, hostRight: outer.right }));
    }), { message: section + ' card bounds' }).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(section + '.png'), fullPage: true, animations: 'disabled' });
  }
});

test('Extended feature cards and controls fit the dashboard', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  for (const [section, marker] of [
    ['avatar-tracker', '[data-avatar-page]'],
    ['starboard', '[data-starboard-page]'],
    ['backups', '[data-backups-page]'],
    ['server-layout', '[data-server-layout-page]'],
    ['music-voice', '[data-music-voice-page]']
  ]) {
    await page.goto(base + '#' + section);
    const root = page.locator(marker);
    await expect(root).toBeVisible();
    await expect.poll(async () => root.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll('.dash-card, .avatar-tracker-row, .layout-hero, .layout-stats article, .music-voice-card, input:not([type=hidden]):not([type=checkbox]), select'))
        .filter(node => node.getClientRects().length && node.getBoundingClientRect().width > 0)
        .map(node => ({ tag: node.tagName, className: node.className, left: node.getBoundingClientRect().left, right: node.getBoundingClientRect().right }))
        .filter(rect => rect.left < bounds.left - 2 || rect.right > bounds.right + 2);
    }), { message: section + ' feature bounds' }).toEqual([]);
    if (section === 'backups') {
      await expect(root.locator('[data-run-backup]')).toBeDisabled();
      await expect(root.locator('.backup-timeline > div')).toHaveCount(4);
    }
    if (section === 'music-voice') {
      await expect(root.locator('.music-spotify-group')).toHaveCount(2);
      const fullWidth = await root.locator('.music-spotify-card').evaluate(card =>
        Math.abs(card.getBoundingClientRect().width - card.parentElement.getBoundingClientRect().width) <= 2);
      expect(fullWidth).toBe(true);
    }
    await page.screenshot({ path: test.info().outputPath(section + '-feature.png'), fullPage: true, animations: 'disabled' });
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Dashboard form help and music action rows stay aligned at compact widths', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const widths = page.viewportSize().width === 390 ? [390, 320] : [page.viewportSize().width];

  for (const width of widths) {
    await page.setViewportSize({ width, height: page.viewportSize().height });
    await page.goto(base + '#starboard');
    const fields = page.locator('[data-starboard-form] .dash-editor-fields');
    await expect(fields).toBeVisible();
    const geometry = await fields.evaluate(grid => {
      const [emoji, threshold] = [...grid.querySelectorAll('.dash-field')];
      const rect = element => element.getBoundingClientRect();
      return {
        aligned: Math.abs(rect(emoji).top - rect(threshold).top) <= 1,
        controlsAligned: Math.abs(rect(emoji.querySelector('input')).top - rect(threshold.querySelector('input')).top) <= 1,
        help: [...grid.querySelectorAll('.dash-field > small')].map(el => getComputedStyle(el).textAlign),
        ordered: rect(threshold).top >= rect(emoji).bottom - 1
      };
    });
    expect(geometry.help.every(value => ['start', 'left'].includes(value))).toBe(true);
    expect(geometry.aligned ? geometry.controlsAligned : geometry.ordered).toBe(true);

    await page.goto(base + '#welcome');
    const counter = page.locator('[data-count-for="welcomeMessage"]');
    await expect(counter).toBeVisible();
    expect(['end', 'right']).toContain(await counter.evaluate(el => getComputedStyle(el.parentElement).textAlign));

    await page.goto(base + '#music-voice');
    const music = page.locator('[data-music-voice-page]');
    await expect(music).toBeVisible();
    const layout = await music.evaluate(root => {
      const rect = el => el.getBoundingClientRect();
      const near = (a, b) => Math.abs(a - b) <= 2;
      const columns = el => getComputedStyle(el).gridTemplateColumns.split(' ').length;
      const playback = root.querySelector('.music-player-controls');
      const connection = root.querySelector('.music-connection-actions');
      const playerButtons = [...playback.querySelectorAll('button')];
      const voiceButtons = [...connection.querySelectorAll('button')];
      const playerRows = [...new Set(playerButtons.map(button => Math.round(rect(button).top)))];
      const evenlySized = playerButtons.every(button => near(rect(button).width, rect(playerButtons[0]).width));
      const refreshFull = near(rect(voiceButtons[2]).width, rect(connection).width);
      const searches = [...root.querySelectorAll('.music-spotify-search-row')].map(row => {
        const input = row.querySelector('input');
        const button = row.querySelector('button');
        const stacked = columns(row) === 1;
        return {
          stacked,
          good: stacked
            ? near(rect(input).width, rect(row).width) && near(rect(button).width, rect(row).width) && rect(button).top >= rect(input).bottom
            : rect(input).right <= rect(button).left && rect(input).width > rect(button).width
        };
      });
      const overflow = [...root.querySelectorAll('.dash-card, input:not([type=hidden]), button')].some(el => {
        const bounds = rect(el);
        return bounds.width > 0 && (bounds.left < rect(root).left - 2 || bounds.right > rect(root).right + 2);
      });
      return { playback: columns(playback), voice: columns(connection), playerRows: playerRows.length, evenlySized, refreshFull, searches, overflow };
    });
    expect([2, 4]).toContain(layout.playback);
    expect(layout.playerRows).toBe(4 / layout.playback);
    expect(layout.evenlySized).toBe(true);
    expect([2, 3]).toContain(layout.voice);
    if (layout.voice === 2) expect(layout.refreshFull).toBe(true);
    expect(layout.searches).toHaveLength(2);
    expect(layout.searches.every(search => search.good)).toBe(true);
    expect(layout.overflow).toBe(false);
    if (width <= 390) {
      expect(layout.playback).toBe(2);
      expect(layout.voice).toBe(2);
      expect(layout.searches.every(search => search.stacked)).toBe(true);
    }
    await page.screenshot({ path: test.info().outputPath(`music-voice-polish-${width}.png`), fullPage: true, animations: 'disabled' });
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Legacy light theme preference cannot change the dashboard theme', async ({ page }) => {
  await isolate(page);
  await page.addInitScript(() => {
    localStorage.setItem('meowzTheme', 'light');
    localStorage.setItem('meowzDashboardPreferences', JSON.stringify({ theme: 'light', language: 'en' }));
  });
  await page.goto(base + '#logs');
  await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => localStorage.getItem('meowzTheme'))).toBeNull();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('meowzDashboardPreferences')).theme)).toBeUndefined();
});

test('Homepage presents real status states and responsive feature links', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const validInvite = 'https://discord.com/oauth2/authorize?client_id=123&scope=bot';
  const fixture = { ok: true, botName: 'Meowz', botTag: 'Meowz#1234', online: true, servers: 12, users: 1234, commands: 84, ping: 18, uptime: '3d 7h', updatedAt: '2026-12-15T12:00:00.000Z', inviteUrl: validInvite };
  let response = { status: 503, json: { ok: false, error: 'Fixture: API unavailable' } };
  await page.route('**/api/bot-stats', route => route.fulfill(response));
  await page.goto('/');
  const pill = page.locator('.status-pill');
  const status = page.locator('[data-stat="status"]');
  const invite = page.locator('[data-invite-link]');
  const checkState = async (state, label, value, color) => {
    await expect(pill).toHaveAttribute('data-status-state', state);
    await expect(pill).toHaveText(label);
    await expect(status).toHaveText(value);
    await expect(pill.locator('.pulse')).toHaveCSS('background-color', color);
  };
  await checkState('unavailable', 'Bot status unavailable', 'Unavailable', 'rgb(251, 191, 36)');
  await expect(invite).toHaveAttribute('aria-disabled', 'true');
  await expect(invite).not.toHaveAttribute('href', /./);
  await expect(page.locator('[data-bot-tag]')).toHaveText('Live stats unavailable');
  const refresh = async (statusCode, body) => {
    response = { status: statusCode, json: body };
    // Expire the short API cache without waiting for the real polling interval.
    await page.evaluate(async () => {
      const previousNow = Date.now;
      Date.now = () => previousNow() + 31000;
      const { loadBotStats } = await import('/js/stats.js');
      await loadBotStats();
    });
  };
  await refresh(200, fixture);
  await checkState('online', 'Bot online', 'Live', 'rgb(57, 229, 140)');
  await expect(invite).toHaveAttribute('href', validInvite);
  await expect(invite).not.toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('[data-stat="users"]')).toHaveText('1,234');
  await expect(page.locator('.stats-grid .stat-card')).toHaveCount(6);
  const featureLinks = page.locator('.feature-grid .feature-link');
  await expect(featureLinks).toHaveCount(6);
  expect(await featureLinks.evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual([
    base + '#welcome', base + '#leveling', base + '#moderation',
    base + '#ai-image-access', base + '#avatar-tracker', '/docs',
  ]);
  await expect(page.getByRole('link', { name: 'Explore Demo' })).toHaveAttribute('href', '/demo/dashboard');
  await expect(page.getByRole('link', { name: 'Browse commands' })).toHaveAttribute('href', '/docs');
  const showcase = page.getByRole('link', { name: 'Open the read-only dashboard demo' });
  await expect(showcase).toHaveAttribute('href', base);
  await expect(showcase).toContainText('Read-only demo');
  await expect.poll(() => showcase.locator('img').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect.poll(() => showcase.locator('img').evaluate(img => new URL(img.currentSrc).pathname)).toBe(
    page.viewportSize().width <= 544 ? '/assets/images/dashboard-demo-mobile.webp' : '/assets/images/dashboard-demo.webp'
  );
  const hero = page.locator('.hero');
  const [copy, preview, stats] = await Promise.all([
    hero.locator('.hero-content').boundingBox(),
    showcase.boundingBox(),
    page.locator('.home-stats').boundingBox(),
  ]);
  if (page.viewportSize().width > 896) expect(copy.x + copy.width).toBeLessThanOrEqual(preview.x + 1);
  else expect(copy.y + copy.height).toBeLessThanOrEqual(preview.y + 1);
  expect(Math.max(copy.y + copy.height, preview.y + preview.height)).toBeLessThanOrEqual(stats.y + 1);
  const checkBounds = () => page.locator('main').evaluate(el => {
    const width = document.documentElement.clientWidth;
    return document.documentElement.scrollWidth <= width + 1 &&
      [...el.querySelectorAll('.hero-content, .home-showcase, .home-showcase img, .bot-card, .stat-card, .feature-card, .actions .btn')].every(node => {
        const r = node.getBoundingClientRect();
        return r.left >= -1 && r.right <= width + 1 && node.scrollWidth <= node.clientWidth + 2;
      });
  });
  expect(await checkBounds()).toBe(true);
  await page.screenshot({ path: test.info().outputPath('homepage-live-fixture.png'), fullPage: true, animations: 'disabled' });
  await refresh(200, { ...fixture, online: false });
  await checkState('offline', 'Bot offline', 'Offline', 'rgb(255, 92, 122)');
  await refresh(503, { ok: false, error: 'Fixture diagnostic' });
  await checkState('unavailable', 'Bot status unavailable', 'Unavailable', 'rgb(251, 191, 36)');
  await expect(page.locator('[data-stat="users"]')).toHaveText('—');
  await expect(invite).toHaveAttribute('href', validInvite);
  await expect(page.locator('[data-updated]')).toHaveText('Stats unavailable. Retrying automatically.');
  await refresh(200, fixture);
  await checkState('online', 'Bot online', 'Live', 'rgb(57, 229, 140)');
  if (page.viewportSize().width === 390) {
    await page.setViewportSize({ width: 320, height: 800 });
    await expect.poll(checkBounds).toBe(true);
    await expect.poll(() => page.locator('.hero .actions .btn').evaluateAll(buttons => {
      const [first, second] = buttons.map(button => button.getBoundingClientRect());
      return first.bottom <= second.top + 1 && Math.abs(first.width - second.width) <= 1 &&
        buttons.every(button => {
          const label = document.createRange();
          label.selectNodeContents(button);
          return label.getClientRects().length === 1;
        });
    })).toBe(true);
    await page.screenshot({ path: test.info().outputPath('homepage-narrow-320.png'), fullPage: true, animations: 'disabled' });
  }
  await showcase.click();
  await expect(page).toHaveURL(/\/demo\/server\/demo-souless/);
  await expect(page.locator('[data-overview-shortcut="welcome"]')).toBeVisible();
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Public pages and command details fit the viewport', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.route('**/api/bot-commands', route => route.fulfill({
    json: { ok: true, commands: [
      { name: 'ping', category: 'Utility', description: 'Check bot latency.', visibility: 'public', options: [] },
      { name: 'rank', category: 'Leveling', description: 'Show your server rank.', visibility: 'public', options: [{ name: 'member', description: 'Choose a member', required: false }] }
    ] }
  }));
  for (const [url, marker] of [['/', '.bot-card'], ['/docs', '.meowz-command-card[data-command-name]'], ['/changelog', '[data-changelog-list] .changelog-card:not(.skeleton-block)']]) {
    await page.goto(url);
    await expect(page.locator(marker).first()).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/public-site/);
    await expect.poll(async () => page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      return Array.from(document.querySelectorAll('.nav[data-global-navbar], .footer-card, .section, .bot-card, .meowz-command-card, .changelog-card'))
        .filter(el => el.getClientRects().length)
        .filter(el => { const r = el.getBoundingClientRect(); return r.left < -2 || r.right > width + 2; })
        .map(el => el.className);
    }), { message: url + ' public page bounds' }).toEqual([]);
    if (url === '/docs') {
      await page.locator('[data-command-search]').fill('rank');
      await expect(page.locator('.meowz-command-card')).toHaveCount(1);
      await page.locator('.meowz-command-card').click();
      await expect(page.locator('[data-command-detail]')).toBeVisible();
      await expect(page.locator('[data-command-detail] h3')).toHaveText('/rank');
      await page.screenshot({ path: test.info().outputPath('command-detail.png'), fullPage: true, animations: 'disabled' });
      await page.locator('[data-command-detail-close]').click();
      await expect(page.locator('[data-command-detail]')).not.toBeVisible();
    }
    await page.screenshot({ path: test.info().outputPath((url === '/' ? 'home' : url.slice(1)) + '-public.png'), fullPage: true, animations: 'disabled' });
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Documentation preserves browsing state across responsive command details', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const commands = Array.from({ length: 12 }, (_, i) => ({
    name: `command-${i + 1}`, category: i < 10 ? 'Utility' : 'Leveling',
    description: `Command ${i + 1} description`, visibility: 'public',
    options: [{ name: 'member', description: 'Choose a member', required: true }],
  }));
  Object.assign(commands[11], {
    description: 'Configure a member’s level, role, amount and optional notification in this server.',
    visibility: 'restricted',
    accessDescription: 'Only approved users can run this command.',
    options: [
      { name: 'member', description: 'Choose a member', required: true },
      { name: 'amount', description: 'Choose the amount', required: true },
      { name: 'role', description: 'Choose a role', required: false },
      { name: 'notification-channel', description: 'Select a destination', required: false },
      { name: 'reason', description: 'Describe the change', required: false },
    ],
  });
  let available = true;
  await page.route('**/api/bot-commands', route => route.fulfill(available
    ? { json: { ok: true, commands } }
    : { status: 503, json: { ok: false } }));
  await page.goto('/docs');
  const cards = page.locator('[data-command-name]');
  const detail = page.locator('[data-command-detail]');
  await expect(cards).toHaveCount(10);
  await expect(page.locator('[data-command-summary]')).toHaveText('1–10 of 12 commands · Page 1 of 2');
  await expect(page.locator('[data-category="all"] .category-count')).toHaveText('12');
  await expect(page.locator('[data-category="Utility"] .category-count')).toHaveText('10');
  await expect(page.locator('[data-category="Leveling"] .category-count')).toHaveText('2');
  const [sidebar, searchBox] = await Promise.all([
    page.locator('.command-category-panel').boundingBox(),
    page.locator('.search-box').boundingBox(),
  ]);
  if (page.viewportSize().width >= 1088) expect(sidebar.x + sidebar.width).toBeLessThanOrEqual(searchBox.x + 1);
  else expect(searchBox.y + searchBox.height).toBeLessThanOrEqual(sidebar.y + 1);
  const checkCatalogBounds = () => page.locator('.commands-section').evaluate(root => {
    const width = document.documentElement.clientWidth;
    return document.documentElement.scrollWidth <= width + 1 &&
      [...root.querySelectorAll('.command-category-panel, .search-box, .meowz-command-grid, .meowz-command-card, .meowz-command-copy, .meowz-command-meta, .command-detail-panel:not([hidden])')].every(node => {
        const rect = node.getBoundingClientRect();
        return rect.left >= -1 && rect.right <= width + 1 && node.scrollWidth <= node.clientWidth + 2;
      });
  });
  await expect.poll(checkCatalogBounds).toBe(true);
  await page.screenshot({ path: test.info().outputPath('documentation-catalog.png'), fullPage: true, animations: 'disabled' });
  await page.locator('[data-page="next"]').click();
  await expect(cards).toHaveCount(2);
  await page.locator('[data-command-name="command-12"]').click();
  await expect(detail.locator('h3')).toHaveText('/command-12');
  await expect(detail.locator('[data-copy-command]')).toHaveAttribute('data-copy-command', '/command-12 <member> <amount> [role] [notification-channel] [reason]');
  await expect(detail.locator('.detail-section code')).toHaveText('/command-12 <member> <amount> [role] [notification-channel] [reason]');
  await expect(detail.locator('.detail-option')).toHaveCount(5);
  await expect(detail.locator('.visibility-badge')).toHaveText('Restricted');
  await expect(detail.getByRole('heading', { name: 'Access' })).toBeVisible();
  await expect(detail.getByText('Only approved users can run this command.')).toBeVisible();
  await expect.poll(checkCatalogBounds).toBe(true);
  await expect(page).toHaveURL(/#command-command-12$/);
  if (page.viewportSize().width > 768) {
    const [list, panel] = await Promise.all([page.locator('.commands-table-panel').boundingBox(), detail.boundingBox()]);
    expect(list.x + list.width).toBeLessThanOrEqual(panel.x + 1);
    await expect(page.locator('[data-command-sheet-backdrop]')).toBeHidden();
  } else {
    await expect(detail).toHaveAttribute('aria-modal', 'true');
    await expect(page.locator('[data-command-sheet-backdrop]')).toBeVisible();
    await expect(detail.locator('[data-command-detail-close]')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(detail.locator('[data-copy-command]')).toBeFocused();
  }
  await page.screenshot({ path: test.info().outputPath('documentation-selected.png'), fullPage: true, animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  await expect(page.locator('[data-command-name="command-12"]')).toBeFocused();
  await expect(page).not.toHaveURL(/#command-/);
  await page.locator('[data-command-search]').fill('/command-12');
  await expect(cards).toHaveCount(1);
  await cards.click();
  await expect(detail).toBeVisible();
  await page.locator('[data-command-detail-close]').click();
  await page.locator('[data-command-search]').fill('not-a-real-command');
  await expect(page.locator('.meowz-command-empty')).toContainText('No commands found');
  await page.locator('[data-command-search]').fill('');
  await page.locator('[data-category="Utility"]').click();
  await expect(cards).toHaveCount(10);
  await expect(page.locator('[data-category="Utility"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(detail).toBeHidden();
  await page.goto('/docs?deep=1#command-command-12');
  await expect(detail.locator('h3')).toHaveText('/command-12');
  await expect(cards).toHaveCount(2);
  await page.goto('/docs?deep=2#%zz');
  // A malformed hash must not hide a successful command response.
  await expect(cards).toHaveCount(10);
  available = false;
  await page.goto('/docs?retry=fixture');
  await expect(page.locator('[data-command-retry]')).toBeVisible();
  available = true;
  await page.locator('[data-command-retry]').click();
  await expect(cards).toHaveCount(10);
  if (page.viewportSize().width === 390) {
    await page.setViewportSize({ width: 320, height: 800 });
    await expect.poll(checkCatalogBounds).toBe(true);
    await page.screenshot({ path: test.info().outputPath('documentation-narrow-320.png'), fullPage: true, animations: 'disabled' });
    await page.locator('[data-command-search]').fill('/command-12');
    await cards.click();
    await expect.poll(checkCatalogBounds).toBe(true);
    await page.screenshot({ path: test.info().outputPath('documentation-narrow-detail.png'), fullPage: false, animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Changelog merges all sources, filters months, paginates and retries', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const entries = Array.from({ length: 10 }, (_, i) => ({
    date: `2026-12-${String(i === 1 ? 15 : 15-i).padStart(2, '0')}`,
    title: `Release ${i + 1}`, items: [`Update ${i + 1} notes`],
  }));
  entries[1].items = [
    { type: 'New', text: 'Added a new release feature.' },
    { type: 'Fixed', text: 'Resolved an issue with the previous release.' },
  ];
  let hotfixAvailable = true;
  await page.route('**/data/changelog-latest.json', route => route.fulfill({ json: entries }));
  await page.route('**/data/changelog.json', route => route.fulfill({ json: [{ date: '2026-11-15', title: 'November release', items: ['Archive notes'] }] }));
  await page.route('**/data/changelog-foundation.json', route => route.fulfill({ json: [ { ...entries[0], items: ['Update 1 notes', 'Additional archived notes'] }, ] }));
  await page.route('**/data/changelog-hotfixes.json', route => route.fulfill(hotfixAvailable
    ? { json: [{ date: '2026-10-12', title: 'October hotfix', items: ['Hotfix notes'] }] }
    : { status: 503, json: { error: 'Offline' } }));
  const cards = page.locator('.changelog-card:not(.skeleton-block)');
  const summary = page.locator('[data-changelog-summary]');
  await page.goto('/changelog');
  await expect(summary).toHaveText('1–8 of 12 updates');
  await expect(cards).toHaveCount(8);
  await expect(cards.first().locator('h3')).toHaveText('Release 1');
  await expect(cards.first().locator('.change-list li')).toHaveCount(2);
  await expect(cards.first().locator('.change-type')).toHaveCount(0);
  const firstDay = page.locator('[data-changelog-day-group="2026-12-15"]');
  await expect(firstDay).toHaveCount(1);
  await expect(firstDay.locator('time')).toHaveCount(1);
  await expect(firstDay.locator('.changelog-card')).toHaveCount(2);
  await expect(firstDay.locator('.change-type')).toHaveText(['New', 'Fixed']);
  await expect(page.locator('[data-changelog-day-group]')).toHaveCount(7);
  const checkArchiveBounds = () => page.locator('.changelog-section').evaluate(root => {
    const width = document.documentElement.clientWidth;
    return document.documentElement.scrollWidth <= width + 1 &&
      [...root.querySelectorAll('.changelog-toolbar, .changelog-day-group, .changelog-day-entries, .changelog-card, .change-list li, .changelog-select-trigger, .changelog-select-menu:not([hidden])')].every(node => {
        const rect = node.getBoundingClientRect();
        return rect.left >= -1 && rect.right <= width + 1 && node.scrollWidth <= node.clientWidth + 2;
      });
  });
  await expect.poll(checkArchiveBounds).toBe(true);
  await expect(page.locator('[data-changelog-hotfixes]')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('changelog-archive.png'), fullPage: true, animations: 'disabled' });
  await page.locator('[data-changelog-page="next"]').click();
  await expect(summary).toHaveText('9–12 of 12 updates');
  await expect(cards).toHaveCount(4);
  await expect(cards.last().locator('h3')).toHaveText('October hotfix');
  await expect(page).toHaveURL(/page=2/);
  const picker = page.locator('[data-changelog-custom-trigger]');
  await picker.click();
  await expect(page.locator('[data-changelog-custom-menu]')).toBeVisible();
  await expect(page.locator('[data-changelog-custom-option][data-value="all"] .changelog-select-count')).toHaveText('12');
  await expect(page.locator('[data-changelog-custom-option][data-value="2026-12"] .changelog-select-count')).toHaveText('10');
  await expect(page.locator('[data-changelog-custom-option][data-value="2026-10"] .changelog-select-count')).toHaveText('1');
  await expect.poll(checkArchiveBounds).toBe(true);
  await page.screenshot({ path: test.info().outputPath('changelog-month-picker.png'), animations: 'disabled' });
  await page.locator('[data-changelog-custom-option][data-value="2026-10"]').click();
  await expect(summary).toHaveText('1–1 of 1 updates');
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('h3')).toHaveText('October hotfix');
  await expect(page).toHaveURL(/month=2026-10/);
  await expect(page).not.toHaveURL(/page=2/);
  await page.reload();
  await expect(cards.locator('h3')).toHaveText('October hotfix');
  hotfixAvailable = false;
  await page.goto('/changelog');
  await expect(page.locator('.changelog-source-note')).toBeVisible();
  await expect(summary).toHaveText('1–8 of 11 updates');
  hotfixAvailable = true;
  await page.locator('[data-changelog-retry]').click();
  await expect(summary).toHaveText('1–8 of 12 updates');
  await expect(page.locator('.changelog-source-note')).toHaveCount(0);
  if (page.viewportSize().width === 390) {
    await page.setViewportSize({ width: 320, height: 800 });
    await expect.poll(checkArchiveBounds).toBe(true);
    await page.screenshot({ path: test.info().outputPath('changelog-narrow-320.png'), fullPage: true, animations: 'disabled' });
    await picker.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-changelog-custom-option][data-value="all"]')).toBeFocused();
    await page.setViewportSize({ width: 320, height: 760 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(page.locator('[data-changelog-custom-menu]')).toBeVisible();
    await expect(page.locator('[data-changelog-custom-option][data-value="all"]')).toBeFocused();
    await page.keyboard.press('End');
    await expect(page.locator('[data-changelog-custom-option][data-value="2026-10"]')).toBeFocused();
    await expect.poll(checkArchiveBounds).toBe(true);
    await page.keyboard.press('Enter');
    await expect(summary).toHaveText('1–1 of 1 updates');
    await expect(picker).toBeFocused();
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Demo landing and settings remain responsive', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  for (const [url, name] of [['/demo/dashboard', 'demo-dashboard'], ['/demo/settings', 'demo-settings']]) {
    await page.goto(url);
    await expect(page.locator('.dashboard-app-root')).toBeVisible();
    await expect.poll(async () => page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      return [...document.querySelectorAll('.dashboard-app-root, .dash-card, .server-card, .dashboard-card')]
        .filter(el => el.getClientRects().length && el.getBoundingClientRect().width > 0)
        .filter(el => { const r = el.getBoundingClientRect(); return r.left < -2 || r.right > width + 2; })
        .map(el => el.className);
    }), { message: name + ' bounds' }).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(name + '.png'), fullPage: true, animations: 'disabled' });
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Refreshed dashboard chrome preserves view controls and responsive navigation', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto('/demo/dashboard');
  const heading = page.locator('.dash-landing-heading');
  await expect(heading).toBeVisible();
  await expect(heading.locator('[data-owner-mode="user"]')).toBeVisible();
  await expect(heading.locator('[data-owner-mode="user"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.dash-topbar')).toBeHidden();
  await expect(page.locator('.demo-banner')).toContainText('Real changes are disabled.');
  await expect(page.locator('.demo-banner')).toHaveCSS('background-image', 'none');
  await page.goto(base + '#overview');
  const serverHeading = page.locator('.dash-server-title');
  await expect(serverHeading).toBeVisible();
  expect(await serverHeading.evaluate(el => {
    const css = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return css.backgroundImage.includes('linear-gradient') &&
      rect.left >= 0 && rect.right <= document.documentElement.clientWidth + 1;
  })).toBe(true);
  if (page.viewportSize().width >= 981) {
    const current = page.locator('.dash-side-nav[data-server-feature-nav] a[aria-current="page"]');
    await expect(current).toBeVisible();
    expect(await current.evaluate(el => parseFloat(getComputedStyle(el, '::before').width))).toBeGreaterThan(0);
  } else {
    const current = page.locator('.dash-tabs a[aria-current="page"]');
    await expect(current).toBeVisible();
    expect(await current.evaluate(el => getComputedStyle(el).boxShadow)).not.toBe('none');
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Feature headings and grouped setting rows stay compact across persistent tabs', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#overview');
  const heading = page.locator('[data-server-heading]');
  await expect(heading.locator('h1')).toHaveText('#Souless');
  await expect(heading.locator('.dash-pills')).toBeVisible();
  await heading.evaluate(el => { el.dataset.retained = 'yes'; });

  await page.evaluate(() => { location.hash = 'logs'; });
  const form = page.locator('[data-settings-form="logs"]');
  await expect(form).toBeVisible();
  await expect(heading).toHaveAttribute('data-retained', 'yes');
  await expect(heading).toHaveAttribute('data-server-section', 'logs');
  await expect(heading.locator('h1')).toHaveText('Logs');
  await expect(heading.locator('.dash-heading-copy > span')).toHaveText('#Souless');
  await expect(heading.locator('.dash-pills')).toBeHidden();
  await expect(heading).toHaveCSS('background-image', 'none');
  const group = form.getByRole('group', { name: 'Log events' });
  await expect(group.locator('.dash-switch')).toHaveCount(4);
  const eventRow = group.locator('.dash-switch').first();
  const checkbox = eventRow.locator('input');
  expect(await eventRow.evaluate(el => {
    const label = el.querySelector('span').getBoundingClientRect();
    const track = el.querySelector('i').getBoundingClientRect();
    const row = el.getBoundingClientRect();
    return label.right <= track.left && track.right <= row.right + 1 && row.height >= 44;
  })).toBe(true);
  await checkbox.focus();
  await expect(eventRow.locator('input + i')).toHaveCSS('outline-style', 'solid');
  const statuses = form.locator('.dash-config-status-grid > .dash-config-status');
  await expect(statuses).toHaveCount(4);
  await expect(statuses.first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(statuses.first()).toHaveCSS('border-bottom-width', '1px');
  await page.evaluate(() => { location.hash = 'music-voice'; });
  await expect(page.locator('[data-music-voice-page]')).toBeVisible();
  await expect(heading.locator('h1')).toHaveText('Music & Voice');
  await expect(page.locator('.music-voice-header')).toHaveCount(0);
  await page.evaluate(() => { location.hash = 'server-layout'; });
  await expect(page.locator('[data-create-layout-snapshot]')).toBeDisabled();
  await expect(heading.locator('h1')).toHaveText('Server Layout');
  await expect(page.locator('.layout-stats article')).toHaveCount(4);
  await page.evaluate(() => { location.hash = 'overview'; });
  await expect(heading).toHaveAttribute('data-retained', 'yes');
  await expect(heading.locator('h1')).toHaveText('#Souless');
  await expect(heading.locator('.dash-pills')).toBeVisible();
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Desktop sidebar and main content occupy their intended columns', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Desktop grid only');
  await isolate(page);
  await page.goto(base + '#logs');
  await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
  await expect.poll(async () => page.locator('.dash-shell').evaluate(shell => {
    const rail = shell.querySelector(':scope > .dash-sidebar').getBoundingClientRect();
    const main = shell.querySelector(':scope > .dash-main').getBoundingClientRect();
    const banner = shell.querySelector(':scope > .demo-banner').getBoundingClientRect();
    const card = shell.querySelector('[data-settings-form="logs"]').getBoundingClientRect();
    return rail.left <= 2 && rail.right <= main.left + 2 && main.left >= banner.left - 32 &&
      main.top >= banner.bottom - 2 && card.top < window.innerHeight && rail.width < main.width;
  })).toBe(true);
  await page.screenshot({ path: test.info().outputPath('desktop-shell.png'), fullPage: true, animations: 'disabled' });
});

test('Enhanced dropdown reflects asynchronous native options', async ({ page }) => {
  await isolate(page);
  await page.goto(base + '#music-voice');
  const select = page.locator('[data-player-track]');
  await expect(select.locator('option[value="demo-song"]')).toHaveCount(1);
  const trigger = page.locator('[data-player-track] + [data-meowz-select] [data-meowz-select-trigger]');
  await expect(trigger).toBeVisible();
  await select.evaluate(el => { el.innerHTML = '<option value="">No tracks available</option>'; });
  await expect(trigger).toContainText('No tracks available');
  await select.evaluate(el => { el.innerHTML = '<option value="new">New track</option>'; });
  await expect(trigger).toContainText('New track');
});
test('Starboard uses the shared switch markup', async ({ page }) => {
  await isolate(page);
  await page.goto(base + '#starboard');
  const track = page.locator('[data-starboard-form] .dash-switch input + i');
  await expect(track).toBeVisible();
});

test('Open dropdown stays within the viewport', async ({ page }) => {
  await isolate(page);
  await page.goto(base + '#music-voice');
  const select = page.locator('[data-player-track]');
  await expect(select.locator('option[value="demo-song"]')).toHaveCount(1);
  await select.evaluate(el => {
    el.disabled = false;
    for (let i = 0; i < 20; i++) el.add(new Option('Track ' + i, 'track-' + i));
  });
  const root = page.locator('[data-player-track] + [data-meowz-select]');
  const trigger = root.locator('[data-meowz-select-trigger]');
  await expect(trigger).toBeEnabled();
  await trigger.evaluate(el => el.scrollIntoView({block:'end'}));
  await trigger.click();
  const menu = root.locator('[data-meowz-select-menu]');
  await expect(menu).toBeVisible();
  await expect.poll(() => menu.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.top >= -2 && r.bottom <= innerHeight + 2;
  })).toBe(true);
});

test('Enhanced select label opens the custom menu', async ({ page }) => {
  await isolate(page);
  await page.goto(base + '#welcome');
  const label = page.locator('label.dash-field').filter({ has: page.locator('select[data-meowz-select-ready="true"]') }).filter({ hasText: 'Welcome Style' }).first();
  await expect(label).toBeVisible();
  const select = label.locator('select');
  await select.evaluate(el => { el.disabled = false; });
  const trigger = label.locator('[data-meowz-select-trigger]');
  await expect(trigger).toBeEnabled();
  await label.getByText('Welcome Style', { exact: true }).click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(label.locator('[data-meowz-select-menu]')).toBeVisible();
  await trigger.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

test('Music primary action buttons retain rounded corners when enabled', async ({ page }) => {
  await isolate(page);
  await page.goto(base + '#music-voice');
  const primary = page.locator('[data-player-queue]');
  await expect(primary).toBeVisible();
  await primary.evaluate(el => { el.disabled = false; });
  const secondary = page.locator('[data-player-refresh]');
  const radius = el => getComputedStyle(el).borderTopLeftRadius;
  expect(parseFloat(await primary.evaluate(radius))).toBeGreaterThan(0);
  expect(await primary.evaluate(radius)).toBe(await secondary.evaluate(radius));
  await primary.evaluate(el => { el.disabled = true; });
  expect(await primary.evaluate(radius)).toBe(await secondary.evaluate(radius));
});

test('Channel fields normalize types and preserve missing or empty selections', async ({ page }) => {
  await isolate(page);
  await page.goto(base + '#welcome');
  const result = await page.evaluate(async () => {
    const { channelSelectField, textChannels } = await import('/js/components/forms.js');
    const server = { channels: [
      { id:'1', name:'general', type:'GuildText' },
      { id:'2', name:'news', type:5 },
      { id:'3', name:'voice', type:2 },
      { id:'4', name:'updates', typeName:'GuildAnnouncement' }
    ] };
    const field = value => {
      const host = document.createElement('div');
      host.innerHTML = channelSelectField(server, 'channelId', 'Channel', value);
      const select = host.querySelector('select');
      return { value:select.value, label:select.selectedOptions[0].textContent };
    };
    return { ids:textChannels(server).map(c=>c.id).sort(), saved:field('2'), missing:field('999'), empty:field('') };
  });
  expect(result.ids).toEqual(['1','2','4']);
  expect(result.saved).toEqual({value:'2',label:'#news'});
  expect(result.missing).toEqual({value:'999',label:'Unavailable channel (999)'});
  expect(result.empty.value).toBe('');
});

test('Account dashboard excludes server-only navigation', async ({ page }) => {
  await isolate(page);
  const links = '[data-starboard-tab], [data-backups-tab], [data-server-layout-tab], [data-music-voice-tab]';
  for (const url of ['/demo/dashboard', '/demo/settings#backups']) {
    await page.goto(url);
    await expect(page.locator('.dash-side-nav').first()).toBeAttached();
    await expect(page.locator(links)).toHaveCount(0);
  }
  await page.goto(base + '#starboard');
  await expect(page.locator('.dash-tabs [data-starboard-tab]')).toBeAttached();
  await expect(page.locator('.dash-tabs [data-backups-tab]')).toBeAttached();
  await expect(page.locator('.dash-tabs [data-server-layout-tab]')).toBeAttached();
  await expect(page.locator('.dash-tabs [data-music-voice-tab]')).toBeAttached();
});

test('Shared server menu renders all catalog sections consistently', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const sections = ['overview', 'welcome', 'leveling', 'ai-image-access', 'logs', 'moderation', 'avatar-tracker', 'starboard', 'backups', 'server-layout', 'music-voice'];
  await page.goto(base + '#music-voice');
  await expect(page.locator('[data-music-voice-page]')).toBeVisible();
  const sidebar = page.locator('.dash-side-nav[data-server-feature-nav]');
  const tabs = page.locator('.dash-tabs[data-server-feature-nav]');
  async function check(active) {
    const getMenu = group => group.locator('a').evaluateAll(links => links.map(link => ({ key: new URL(link.href).hash.slice(1), label: link.textContent.trim() })));
    const menu = await getMenu(sidebar);
    expect(menu.map(item => item.key)).toEqual(sections);
    expect(await getMenu(tabs)).toEqual(menu);
    for (const group of [sidebar, tabs]) {
      await expect(group.locator('a.is-active')).toHaveCount(1);
      await expect(group.locator('a[aria-current="page"]')).toHaveCount(1);
      await expect(group.locator('a[aria-current="page"]')).toHaveAttribute('href', new RegExp('#' + active + '$'));
    }
    await expect(page.locator('.dash-side-nav:not([data-server-feature-nav]) a[data-starboard-tab], .dash-side-nav:not([data-server-feature-nav]) a[data-avatar-tracker-tab]')).toHaveCount(0);
    await expect(page.locator('.dash-sidebar [data-dashboard-nav-group="Account"], .dash-sidebar a[href$="/settings"]')).toHaveCount(0);
  }
  await check('music-voice');
  await page.evaluate(() => { location.hash = 'logs'; });
  await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
  await check('logs');
  await page.evaluate(() => { location.hash = 'overview'; });
  await expect(page.locator('.dash-feature-grid .dash-feature-card')).toHaveCount(10);
  await check('overview');
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Dashboard directory search and overview shortcuts preserve demo navigation', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto('/demo/dashboard');
  const search = page.locator('[data-dashboard-server-search]');
  const rows = page.locator('[data-dashboard-server-row]:visible');
  const summary = page.locator('[data-dashboard-server-summary]');
  await expect(search).toBeVisible();
  await expect(rows).toHaveCount(4);
  await expect(summary).toHaveText('4 servers');
  const preview = page.locator('[data-dashboard-server-row][aria-disabled="true"]');
  await expect(preview).toContainText('Preview only');
  await expect(preview).not.toHaveAttribute('href', /./);
  await page.screenshot({ path: test.info().outputPath('server-directory.png'), fullPage: true, animations: 'disabled' });
  await search.fill('pErSoNaL');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Personal');
  await expect(summary).toHaveText('1 of 4 servers shown');
  await search.fill('demo-souless');
  await expect(rows).toHaveCount(0);
  await expect(page.locator('[data-server-no-match]:visible')).toHaveCount(2);
  await page.locator('[data-owner-mode="owner"]:visible').first().click();
  await expect(search).toHaveValue('demo-souless');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('#Souless');
  await expect(summary).toHaveText('1 of 5 servers shown');
  // The delegated toggle must remain usable after the shell is replaced.
  await expect(page.locator('[data-owner-mode="owner"]:visible').first()).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-owner-mode="user"]:visible').first().click();
  await expect(search).toHaveValue('demo-souless');
  await expect(rows).toHaveCount(0);
  await expect(page.locator('[data-owner-mode="user"]:visible').first()).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-owner-mode="owner"]:visible').first().click();
  await expect(rows).toHaveCount(1);
  await expect(summary).toHaveText('1 of 5 servers shown');
  await search.fill('');
  await expect(rows).toHaveCount(5);
  await page.locator('a[data-dashboard-server-row]').filter({ hasText: '#Souless' }).click();
  await expect(page).toHaveURL(/\/demo\/server\/demo-souless/);
  const links = page.locator('[data-overview-shortcut]');
  await expect(links).toHaveCount(10);
  await expect(page.locator('[data-overview-shortcut="welcome"]')).toHaveAttribute('href', '/demo/server/demo-souless#welcome');
  await expect(page.locator('[data-overview-shortcut="starboard"]')).toHaveAttribute('data-starboard-tab', 'true');
  const toolSearch = page.getByRole('searchbox', { name: 'Search tools' });
  await toolSearch.fill('XP');
  await expect(page.locator('[data-overview-shortcut]:visible')).toHaveCount(1);
  await expect(page.locator('[data-overview-shortcut="leveling"]')).toBeVisible();
  await toolSearch.fill('nothing-matches-test');
  await expect(page.locator('[data-overview-shortcut]:visible')).toHaveCount(0);
  await expect(page.locator('[data-overview-no-match]')).toBeVisible();
  await toolSearch.clear();
  await expect(page.locator('[data-overview-shortcut]:visible')).toHaveCount(10);
  await expect(page.locator('[data-overview-no-match]')).toBeHidden();
  await expect(page.locator('[data-setup-feature]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Run setup check' }).click();
  await expect(page.locator('[data-setup-feature]')).toHaveCount(5);
  await expect(page.locator('[data-setup-feature="moderation"] [data-setup-state]')).toHaveText('Disabled');
  await expect(page.locator('[data-setup-feature="welcome"] [data-setup-state]')).toHaveText('Enabled');
  await expect(page.locator('[data-setup-summary]')).toHaveText('No incomplete settings found');
  await page.screenshot({ path: test.info().outputPath('server-overview.png'), fullPage: true, animations: 'disabled' });
  expect(await links.evaluateAll(elements => elements.every(element => {
    const rect = element.getBoundingClientRect();
    return rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1 && element.scrollWidth <= element.clientWidth + 1;
  }))).toBe(true);
  await page.evaluate(() => { window.__overviewNavigationProbe = 'persistent'; });
  await page.locator('[data-overview-shortcut="welcome"]').click();
  await expect(page.locator('[data-settings-form="welcome"]')).toBeVisible();
  expect(await page.evaluate(() => window.__overviewNavigationProbe)).toBe('persistent');
  await page.evaluate(() => { location.hash = 'overview'; });
  await expect(links).toHaveCount(10);
  await page.locator('[data-overview-shortcut="starboard"]').click();
  await expect(page.locator('[data-starboard-page]')).toBeVisible();
  expect(await page.evaluate(() => window.__overviewNavigationProbe)).toBe('persistent');
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Server navigation highlights only the current feature', async ({ page }) => {
  await isolate(page);
  for (const section of ['server-layout','music-voice','starboard','backups','avatar-tracker','overview']) {
    await page.goto(base + '#' + section);
    const nav = page.locator('.dash-side-nav').filter({has:page.locator('a[href$="#overview"]')}).first();
    await expect(nav.locator('a.is-active')).toHaveCount(1);
    await expect(nav.locator('a.is-active')).toHaveAttribute('href', new RegExp('#' + section + '$'));
  }
});

test('Welcome editor updates both statuses and respects variable insertion limits', async ({ page }) => {
  await isolate(page);
  await page.goto(base + '#welcome');
  const form = page.locator('[data-settings-form="welcome"]');
  const goodbye = form.locator('[name="goodbyeEnabled"]');
  await expect(goodbye).toBeAttached();
  await goodbye.evaluate(el => { el.checked = true; el.dispatchEvent(new Event('change', {bubbles:true})); });
  await expect(goodbye.locator('xpath=ancestor::article').locator('.status')).toHaveText('Enabled');
  const textarea = form.locator('[name="welcomeMessage"]');
  const insert = form.locator('[data-insert-target="welcomeMessage"][data-insert-variable="{user}"]');
  await textarea.evaluate(el => { el.value = 'Hello'; el.setSelectionRange(0,0); });
  await insert.evaluate(el => el.click());
  await expect(textarea).toHaveValue('{user}Hello');
  await textarea.evaluate(el => { el.value = 'x'.repeat(el.maxLength); el.setSelectionRange(0,0); });
  await insert.evaluate(el => el.click());
  await expect(textarea).toHaveValue('x'.repeat(200));
});

test('API client rejects unsuccessful JSON and does not cache failures', async ({ page }) => {
  await isolate(page);
  await page.goto(base + '#welcome');
  const result = await page.evaluate(async () => {
    const { getBotCommands } = await import('/js/api.js');
    const original = window.fetch;
    let calls = 0;
    window.fetch = async (url, options) => {
      if (url !== '/api/bot-commands') return original(url, options);
      calls++;
      return new Response(JSON.stringify(calls === 1 ? {ok:false,error:'Fixture failure'} : {ok:true,commands:[]}), {status:200});
    };
    try {
      let error;
      try { await getBotCommands(); } catch (err) { error = err.message; }
      const recovered = await getBotCommands();
      await getBotCommands();
      return {error, recovered, calls};
    } finally { window.fetch = original; }
  });
  expect(result).toEqual({error:'Fixture failure', recovered:{ok:true,commands:[]},calls:2});
});


test('Starboard and Backups share one draft bar across dashboard tabs', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#starboard');
  const bar = page.locator('[data-global-save-bar]');
  const summary = bar.locator('strong + span');
  const starboard = page.locator('[data-starboard-form] input[name="enabled"]');
  const backups = page.locator('[data-backups-form] input[name="enabled"]');
  const setChecked = (locator, checked) => locator.evaluate((node, value) => {
    node.checked = value;
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }, checked);
  await expect(starboard).toBeChecked();
  await setChecked(starboard, false);
  await expect(summary).toHaveText('1 section changed: Starboard');
  await page.evaluate(() => { location.hash = 'backups'; });
  await expect(backups).toBeChecked();
  await expect(summary).toHaveText('1 section changed: Starboard');
  await setChecked(backups, false);
  await expect(bar).toHaveCount(1);
  await expect(summary).toContainText('2 sections changed');
  await expect(summary).toContainText('Starboard');
  await expect(summary).toContainText('Backups');
  await page.evaluate(() => { location.hash = 'starboard'; });
  await expect(starboard).not.toBeChecked();
  await setChecked(starboard, true);
  await expect(summary).toHaveText('1 section changed: Backups');
  await page.evaluate(() => { location.hash = 'logs'; });
  const logs = page.locator('[data-settings-form="logs"] input[type="checkbox"]').first();
  await expect(logs).toBeAttached();
  const original = await logs.isChecked();
  await setChecked(logs, !original);
  await expect(summary).toContainText('2 sections changed');
  await expect(summary).toContainText('Logs');
  await expect(summary).toContainText('Backups');
  await bar.locator('[data-save-drafts]').evaluate(node => node.click());
  await expect(summary).toContainText('2 sections changed');
  await bar.locator('[data-discard-drafts]').evaluate(node => node.click());
  await expect(bar).toHaveCount(0);
  await page.evaluate(() => { location.hash = 'backups'; });
  await expect(backups).toBeChecked();
  await page.evaluate(() => { location.hash = 'starboard'; });
  await expect(starboard).toBeChecked();
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});


test('Global settings save does not submit detached forms or lose edits made during save', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const id = '111111111111111111';
  const channelId = '222222222222222222';
  const server = { id, name: 'Fixture Server', memberCount: 2, manageable: true, channels: [{ id: channelId, name: 'logs', type: 0 }] };
  let saved = { enabled: true, channelId, messageEvents: true, memberEvents: true, moderationEvents: true, voiceEvents: true };
  const requests = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/dashboard/server/' + id, route => route.fulfill({ path: require('node:path').resolve(__dirname, '../../public/dashboard.html'), contentType: 'text/html' }));
  await page.route('**/api/me', route => route.fulfill({ json: { authenticated: true, user: { id: '999999999999999999', username: 'Tester' } } }));
  await page.route(/\/api\/dashboard\/guilds(?:\?.*)?$/, route => route.fulfill({ json: { ok: true, installed: [server], available: [] } }));
  await page.route('**/api/dashboard/servers/' + id, route => route.fulfill({ json: { ok: true, server } }));
  await page.route('**/api/dashboard/servers/' + id + '/logs', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { ok: true, settings: saved } });
    const data = route.request().postDataJSON();
    requests.push(data);
    if (requests.length === 1) await gate;
    saved = data;
    return route.fulfill({ json: { ok: true, settings: saved } });
  });
  const form = page.locator('[data-settings-form="logs"]');
  const bar = page.locator('[data-global-save-bar]');
  const change = (name, checked) => form.locator('input[name="' + name + '"]').evaluate((el, value) => {
    el.checked = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, checked);
  try {
    await page.goto('/dashboard/server/' + id + '#logs');
    await expect(form).toBeVisible();
    await expect(bar).toHaveCount(0);
    await form.evaluate(el => {
      window.__coreSubmitCount = 0;
      el.addEventListener('submit', () => window.__coreSubmitCount++);
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'meowzServerSettings') throw new DOMException('Storage quota reached', 'QuotaExceededError');
        return set.call(this, key, value);
      };
    });
    await change('messageEvents', false);
    await expect(bar).toContainText('1 section changed: Logs');
    await page.evaluate(() => { location.hash = 'overview'; });
    await expect(page.locator('.dash-overview-page')).toBeVisible();
    await expect(form).toHaveCount(0);
    await bar.locator('[data-save-drafts]').click();
    await expect.poll(() => requests.length).toBe(1);
    expect(await page.evaluate(() => window.__coreSubmitCount)).toBe(0);
    await expect(bar.locator('[data-save-drafts]')).toBeDisabled();
    await page.evaluate(() => { location.hash = 'logs'; });
    await expect(form).toBeVisible();
    await expect(form.locator('input[name="messageEvents"]')).not.toBeChecked();
    await change('memberEvents', false);
    release();
    await expect(bar.locator('[data-save-drafts]')).toBeEnabled();
    expect(requests[0]).toMatchObject({ messageEvents: false, memberEvents: true });
    await bar.locator('[data-save-drafts]').click();
    await expect(bar).toHaveCount(0);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({ messageEvents: false, memberEvents: false });
    await page.evaluate(() => { location.hash = 'overview'; });
    await expect(page.locator('.dash-overview-page')).toBeVisible();
    await page.evaluate(() => { location.hash = 'logs'; });
    await expect(form.locator('input[name="memberEvents"]')).not.toBeChecked();
    await expect(bar).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(writes).toEqual([]);
  } finally { release(); }
});

test('Shared feature navigation retains drafts through clicks and history', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#starboard');
  const starboard = page.locator('[data-starboard-form] input[name="enabled"]');
  await expect(starboard).toBeChecked();
  await starboard.evaluate(node => {
    node.checked = false;
    node.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const clickTab = section => page.locator('.dash-tabs [data-' + section + '-tab]').evaluate(node => node.click());
  await clickTab('backups');
  await expect(page.locator('[data-backups-page]')).toBeVisible();
  await expect(page.locator('[data-starboard-page]')).toHaveCount(0);
  await page.goBack();
  await expect(starboard).not.toBeChecked();
  await expect(page.locator('[data-backups-page]')).toHaveCount(0);
  await page.goForward();
  await expect(page.locator('[data-backups-page]')).toBeVisible();
  await page.evaluate(() => {
    location.hash = 'starboard';
    location.hash = 'backups';
    location.hash = 'starboard';
  });
  await expect(starboard).not.toBeChecked();
  await expect(page.locator('[data-backups-page]')).toHaveCount(0);
  await expect(page.locator('[data-global-save-bar]')).toHaveCount(1);
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});


test('One dashboard route owns the persistent host across duplicate history events', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#starboard');
  const host = page.locator('[data-server-tab-content]');
  await expect(page.locator('[data-starboard-page]')).toBeVisible();
  await expect(host).toHaveAttribute('data-server-ready', 'true');
  const initialRender = await host.getAttribute('data-server-render');
  await page.evaluate(() => {
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  await expect(host).toHaveAttribute('data-server-render', initialRender);
  await page.locator('.dash-tabs a[href$="#logs"]').evaluate(node => node.click());
  await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
  await expect(host).toHaveAttribute('data-active-section', 'logs');
  await expect(host).toHaveAttribute('data-server-render', String(Number(initialRender) + 1));
  await page.goBack();
  await expect(page.locator('[data-starboard-page]')).toBeVisible();
  await expect(host).toHaveAttribute('data-server-render', String(Number(initialRender) + 2));
  await expect(page.locator('.dash-tabs [aria-current="page"]')).toHaveCount(1);
  await expect(page.locator('.dash-tabs [data-starboard-tab]')).toHaveAttribute('aria-current', 'page');
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('All extended dashboard tabs use shared navigation and scoped refreshes', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#avatar-tracker');
  const sections = [
    ['avatar-tracker', '[data-avatar-page]'],
    ['server-layout', '[data-server-layout-page]'],
    ['music-voice', '[data-music-voice-page]'],
    ['starboard', '[data-starboard-page]'],
    ['backups', '[data-backups-page]'],
  ];
  const select = section => page.locator('.dash-tabs [data-' + section + '-tab]').evaluate(node => node.click());
  const marker = Object.fromEntries(sections);
  for (const [section, selector] of sections) {
    await select(section);
    await expect(page.locator(selector)).toBeVisible();
    await expect(page.locator('[data-server-tab-content]')).toHaveAttribute('data-active-section', section);
    for (const [other, otherSelector] of sections) {
      if (other !== section) await expect(page.locator(otherSelector)).toHaveCount(0);
    }
  }
  await select('server-layout');
  const layout = page.locator(marker['server-layout']);
  await expect(layout).toBeVisible();
  await layout.locator('[data-layout-snapshot]').first().click();
  await expect(layout.locator('[data-layout-diff-host]')).toBeVisible();
  await layout.locator('[data-refresh-layout]').click();
  await expect(layout).toBeVisible();
  await expect(layout.locator('[data-layout-diff-host]')).toBeHidden();
  await expect(layout.locator('[data-create-layout-snapshot]')).toBeDisabled();

  await select('music-voice');
  const music = page.locator(marker['music-voice']);
  await expect(music.locator('[data-player-current]')).toHaveText('Demo track');
  await music.locator('[data-music-voice-refresh]').click();
  await expect(music.locator('[data-player-current]')).toHaveText('Demo track');
  await music.locator('[data-player-refresh]').click();
  await expect(music.locator('[data-player-track] option[value="demo-song"]')).toHaveCount(1);
  await expect(music.locator('[data-music-voice-join]')).toBeDisabled();
  await page.goBack();
  await expect(layout).toBeVisible();
  await select('avatar-tracker');
  await expect(page.locator('[data-avatar-save]').first()).toBeDisabled();
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});


test('Server Layout exposes only interactive permission rows and identifies demo data', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#server-layout');
  const layout = page.locator('[data-server-layout-page]');
  await expect(layout).toBeVisible();
  await expect(layout.locator('.layout-structure-card .dash-card-head b')).toHaveText('Demo');
  await expect(layout.locator('div.layout-channel').first()).toBeVisible();
  const channel = layout.locator('button[data-layout-channel-permissions]').first();
  const panel = channel.locator('xpath=following-sibling::div[1]');
  await expect(panel).toBeHidden();
  await channel.click();
  await expect(channel).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Allow 1024');
  await channel.click();
  await expect(panel).toBeHidden();
  const roles = layout.locator('[data-role-permissions]');
  const detail = layout.locator('[data-role-permission-detail]');
  await roles.first().click();
  await expect(roles.first()).toHaveAttribute('aria-expanded', 'true');
  await expect(detail.locator('code')).toHaveText('8');
  await expect(detail.locator('strong')).toContainText('@Admin');
  await expect(roles.first().locator('xpath=../following-sibling::*[1]')).toHaveAttribute('data-role-permission-detail', '');
  await roles.nth(1).click();
  await expect(roles.first()).toHaveAttribute('aria-expanded', 'false');
  await expect(roles.nth(1)).toHaveAttribute('aria-expanded', 'true');
  await expect(detail.locator('strong')).toContainText('@Moderator');
  await expect(detail.locator('code')).toHaveText('1099511627776');
  await roles.nth(1).click();
  await expect(detail).toBeHidden();
  await expect(layout.getByRole('button', { name: 'Refresh server layout' })).toBeVisible();
  await expect(layout.locator('[data-create-layout-snapshot]')).toBeDisabled();
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Server Layout owns its restore preview and resets it with each comparison', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#server-layout');
  const layout = page.locator('[data-server-layout-page]');
  const compare = layout.locator('[data-layout-snapshot]').first();
  const preview = layout.locator('[data-restore-preview-shell]');
  await compare.click();
  await expect(preview).toHaveCount(1);
  await expect(preview.locator('.restore-preview-result')).toHaveClass(/is-merge/);
  await preview.locator('[data-restore-mode="replace"]').click();
  await expect(preview.locator('.restore-preview-result')).toHaveClass(/is-replace/);
  await expect(preview.getByRole('button', { name: 'Replace disabled' })).toBeDisabled();
  await preview.evaluate(root => {
    root.querySelector('[data-restore-mode="merge"]').click();
    root.querySelector('[data-restore-mode="replace"]').click();
    root.querySelector('[data-restore-mode="merge"]').click();
  });
  await expect(preview.locator('.restore-preview-result')).toHaveClass(/is-merge/);
  await expect(preview.getByRole('button', { name: 'Restore disabled' })).toBeDisabled();
  await layout.locator('[data-close-layout-diff]').click();
  await expect(preview).toHaveCount(0);
  await compare.click();
  await expect(preview).toHaveCount(1);
  await expect(preview.locator('.restore-preview-result')).toHaveClass(/is-merge/);
  await page.evaluate(() => { location.hash = 'avatar-tracker'; });
  await expect(page.locator('[data-avatar-page]')).toBeVisible();
  await expect(preview).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});


test('Dashboard cards share neutral surfaces, geometry and heading tokens', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  for (const [url, marker] of [
    [base + '#overview', '.dash-grid.two'],
    [base + '#leveling', '[data-settings-form="leveling"]'],
    [base + '#starboard', '[data-starboard-page]'],
    [base + '#backups', '[data-backups-page]'],
    ['/demo/settings', '.dash-settings-page']
  ]) {
    await page.goto(url);
    await expect(page.locator(marker).first()).toBeVisible();
    const result = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;visibility:hidden;padding:var(--mz-card-padding);border-radius:var(--mz-card-radius);font-size:var(--mz-card-title-size)';
      document.body.append(probe);
      const tokens = getComputedStyle(probe);
      const expected = {
        padding: tokens.paddingTop,
        radius: tokens.borderTopLeftRadius,
        fontSize: tokens.fontSize,
      };
      probe.remove();
      const cards = [...document.querySelectorAll('.dash-card:not(.dash-error):not(.dash-loading):not(.skeleton-panel)')]
        .filter(card => card.getClientRects().length);
      const mismatches = cards.flatMap(card => {
        const style = getComputedStyle(card);
        const actual = {
          padding: style.paddingTop,
          radius: style.borderTopLeftRadius,
          background: style.backgroundColor,
          image: style.backgroundImage,
          border: style.borderTopColor,
        };
        return actual.padding !== expected.padding || actual.radius !== expected.radius ||
          actual.background !== 'rgb(18, 18, 18)' || actual.image !== 'none' || actual.border !== 'rgb(48, 48, 48)'
          ? [{ card: card.className, ...actual }] : [];
      });
      const headings = [...document.querySelectorAll('.dash-card-head h2')]
        .filter(heading => heading.getClientRects().length);
      return {
        count: cards.length,
        expected,
        mismatches,
        mismatchedHeadings: headings.filter(heading => getComputedStyle(heading).fontSize !== expected.fontSize).map(heading => heading.textContent),
        headersAreGrid: [...document.querySelectorAll('.dash-card-head')].every(head => getComputedStyle(head).display === 'grid'),
      };
    });
    expect(result.count, url).toBeGreaterThan(0);
    expect(result.expected.radius, url).toBe('16px');
    expect(result.mismatches, url).toEqual([]);
    expect(result.mismatchedHeadings, url).toEqual([]);
    expect(result.headersAreGrid, url).toBe(true);
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Dashboard controls share geometry and monochrome interaction states', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const controlStyle = el => {
    const css = getComputedStyle(el);
    return {
      radius: css.borderTopLeftRadius,
      minHeight: css.minHeight,
      height: el.getBoundingClientRect().height,
      background: css.backgroundColor,
      image: css.backgroundImage,
      border: css.borderTopColor,
      cursor: css.cursor,
      outline: css.outlineStyle,
    };
  };
  const expectedHeight = () => page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'height:var(--mz-control-height);position:absolute;visibility:hidden';
    document.body.append(probe);
    const height = getComputedStyle(probe).height;
    probe.remove();
    return height;
  });
  const geometry = async (control, height) => {
    await expect(control).toBeVisible();
    const actual = await control.evaluate(controlStyle);
    expect(actual.radius).toBe('10px');
    expect(actual.minHeight).toBe(height);
    expect(actual.height).toBeGreaterThanOrEqual(parseFloat(height) - .5);
    expect(actual.image).toBe('none');
    return actual;
  };

  await page.goto(base + '#starboard');
  const field = page.locator('[data-starboard-form] input[name="emoji"]');
  const native = page.locator('[data-starboard-form] select[name="channelId"]');
  const trigger = page.locator('[data-starboard-form] [data-meowz-select-trigger]').first();
  const height = await expectedHeight();
  expect(height).toBe('44px');
  expect((await geometry(field, height)).background).toBe('rgb(24, 24, 24)');
  expect((await geometry(trigger, height)).background).toBe('rgb(24, 24, 24)');
  expect(await native.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(1);
  // Mouse hover and keyboard focus should use the shared monochrome tokens.
  await field.hover();
  await expect.poll(async () => (await field.evaluate(controlStyle)).border).toBe('rgb(95, 95, 95)');
  await field.focus();
  await expect.poll(async () => (await field.evaluate(controlStyle)).border).toBe('rgb(160, 160, 160)');
  await field.evaluate(el => el.blur());
  // One real draft bar, not a synthetic set of buttons.
  await page.locator('[data-starboard-form] input[name="enabled"]').evaluate(el => {
    el.checked = !el.checked;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const bar = page.locator('[data-global-save-bar]');
  const primary = bar.locator('[data-save-drafts]');
  const secondary = bar.locator('[data-discard-drafts]');
  await page.mouse.move(0, 0);
  expect((await geometry(primary, height)).background).toBe('rgb(160, 160, 160)');
  expect((await geometry(secondary, height)).background).toBe('rgb(28, 28, 28)');
  await primary.hover();
  await expect.poll(async () => (await primary.evaluate(controlStyle)).background).toBe('rgb(200, 200, 200)');
  await primary.evaluate(el => el.disabled = true);
  const disabled = await geometry(primary, height);
  expect(disabled.background).toBe('rgb(28, 28, 28)');
  expect(disabled.cursor).toBe('not-allowed');
  await secondary.evaluate(el => el.click());
  await expect(bar).toHaveCount(0);

  await page.goto(base + '#welcome');
  const textarea = page.locator('textarea[name="welcomeMessage"]');
  await expect(textarea).toBeVisible();
  expect(await textarea.evaluate(el => {
    const css = getComputedStyle(el);
    return [css.borderTopLeftRadius, css.minHeight, css.resize, css.backgroundColor];
  })).toEqual(['10px', page.viewportSize().width <= 720 ? '112px' : '128px', 'vertical', 'rgb(24, 24, 24)']);
  const variable = page.locator('.dash-variable-row button').first();
  await expect(variable).toBeVisible();
  expect((await variable.evaluate(controlStyle)).minHeight).toBe('32px');
  // Wait for the read-only preview POST to finish so that this assertion
  // exercises the offline fixture regardless of navigation timing.
  await expect(page.locator('[data-live-preview="welcome"]')).toContainText('Preview unavailable');

  await page.goto(base + '#music-voice');
  const musicPrimary = page.locator('[data-player-queue]');
  const musicSecondary = page.locator('[data-player-refresh]');
  await geometry(musicPrimary, height);
  await geometry(musicSecondary, height);
  expect((await geometry(page.locator('[data-player-track] + [data-meowz-select] [data-meowz-select-trigger]'), height)).background).toBe('rgb(24, 24, 24)');
  await page.goto(base + '#avatar-tracker');
  const disabledField = page.locator('[data-avatar-page] input[name="user"]');
  await expect(disabledField).toBeDisabled();
  expect((await geometry(disabledField, height)).cursor).toBe('not-allowed');
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Dashboard page and feature headings share responsive tokens and gutters', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const checkHeading = async (selector, feature = false, hasEyebrow = true) => {
    const heading = page.locator(selector);
    await expect(heading).toBeVisible();
    const result = await heading.evaluate((root, feature) => {
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;font-size:var(' +
        (feature ? '--mz-feature-title-size' : '--mz-page-title-size') + ');padding:var(--mz-card-gap)';
      document.body.append(probe);
      const expected = getComputedStyle(probe).fontSize;
      probe.remove();
      const title = root.querySelector(':scope > h1');
      const eyebrow = root.querySelector(':scope > span');
      const description = root.querySelector(':scope > p');
      const rect = root.getBoundingClientRect();
      return {
        titleSize: getComputedStyle(title).fontSize, expected,
        eyebrow: eyebrow ? getComputedStyle(eyebrow).color : null,
        description: getComputedStyle(description).color,
        fits: rect.left >= -1 && rect.right <= innerWidth + 1 &&
          title.scrollWidth <= title.clientWidth + 2 && description.scrollWidth <= description.clientWidth + 2,
      };
    }, feature);
    expect(result.titleSize).toBe(result.expected);
    expect(result.eyebrow).toBe(hasEyebrow ? 'rgb(160, 160, 160)' : null);
    expect(result.description).toBe('rgb(144, 144, 144)');
    expect(result.fits).toBeTruthy();
  };
  const checkGutter = async selector => {
    const layout = page.locator(selector).first();
    await expect(layout).toBeVisible();
    expect(await layout.evaluate(el => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;visibility:hidden;padding:var(--mz-card-gap)';
      document.body.append(probe);
      const expected = getComputedStyle(probe).paddingTop;
      probe.remove();
      return getComputedStyle(el).gap === expected;
    })).toBe(true);
  };
  await page.goto('/demo/dashboard');
  await checkHeading('.dash-page-title.dash-heading-copy', false, false);
  await checkGutter('#servers.dash-grid');
  await page.goto('/demo/settings');
  await checkHeading('.dash-page-title.dash-heading-copy');
  await checkGutter('.dash-settings-page');
  await page.goto(base + '#logs');
  await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
  await checkHeading('.dash-server-title > .dash-heading-copy', true);
  await checkGutter('[data-settings-form="logs"]');
  await page.evaluate(() => { location.hash = 'music-voice'; });
  await expect(page.locator('[data-server-heading] h1')).toHaveText('Music & Voice');
  await checkHeading('.dash-server-title > .dash-heading-copy', true);
  await checkGutter('.music-voice-grid');
  await page.evaluate(() => { location.hash = 'server-layout'; });
  await expect(page.locator('[data-server-heading] h1')).toHaveText('Server Layout');
  await checkHeading('.dash-server-title > .dash-heading-copy', true);
  await checkGutter('.server-layout-page');
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Dashboard badges have consistent geometry and initial or updated semantic states', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const inspectBadge = el => {
    const style = getComputedStyle(el);
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;min-height:var(--mz-badge-height);font-size:var(--mz-badge-size);border-radius:var(--mz-badge-radius)';
    document.body.append(probe);
    const expected = getComputedStyle(probe);
    const result = {
      geometry: style.minHeight === expected.minHeight &&
        style.fontSize === expected.fontSize &&
        style.borderTopLeftRadius === expected.borderTopLeftRadius,
      color: style.color,
      background: style.backgroundColor,
    };
    probe.remove();
    return result;
  };
  const check = async (badge, enabled) => {
    await expect(badge).toBeVisible();
    const style = await badge.evaluate(inspectBadge);
    expect(style.geometry).toBeTruthy();
    if (typeof enabled === 'boolean') {
      expect(style.color).toBe(enabled ? 'rgb(134, 239, 172)' : 'rgb(253, 164, 175)');
      await expect(badge).toHaveText(enabled ? 'Enabled' : 'Disabled');
    }
    return style;
  };
  const toggle = async (input, badge) => {
    const original = await input.isChecked();
    const state = await check(badge, original);
    await input.evaluate(el => {
      el.checked = !el.checked;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await check(badge, !original);
    await input.evaluate(el => {
      el.checked = !el.checked;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(await check(badge, original)).toEqual(state);
  };

  await page.goto(base + '#welcome');
  const input = page.locator('[data-settings-form="welcome"] input[name="goodbyeEnabled"]');
  await expect(input).toBeAttached();
  const badge = input.locator('xpath=ancestor::article').locator('.status');
  await toggle(input, badge);
  await page.evaluate(() => { location.hash = 'overview'; });
  await check(page.locator('.dash-pills > span:visible').first());
  await page.evaluate(() => { location.hash = 'starboard'; });
  const form = page.locator('[data-starboard-form]');
  await expect(form).toBeVisible();
  await toggle(form.locator('input[name="enabled"]'), form.locator('.status'));
  await page.evaluate(() => { location.hash = 'logs'; });
  const log = page.locator('.dash-log-status').first();
  await expect(log).toBeVisible();
  await check(log.locator('strong'), await log.evaluate(el => el.classList.contains('on')));
  await page.evaluate(() => { location.hash = 'music-voice'; });
  await check(page.locator('.music-voice-status').first());
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Message editors stay paired with independent previews and preserve formatting', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  // Preview generation is a read-only POST; return a local fixture without reaching the bot.
  await page.route('**/api/dashboard/preview/**', route => route.fulfill({
    contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAIAAAB/FOjAAAAAFklEQVR4nGMMCAhgIAUwkaR6VAORAAB7dwEAzm0RCwAAAABJRU5ErkJggg==', 'base64')
  }));
  await page.goto(base + '#welcome');
  const form = page.locator('[data-settings-form="welcome"]');
  await expect(form.locator('.dash-editor-pair')).toHaveCount(2);
  for (const kind of ['welcome', 'goodbye']) {
    const pair = form.locator('.dash-editor-pair').filter({ has: page.locator(`[data-message-editor="${kind}"]`) });
    await expect(pair.locator(`[data-welcome-preview="${kind}"]`)).toBeVisible();
    const [editor, preview] = await Promise.all([pair.locator('[data-message-editor]').boundingBox(), pair.locator('[data-welcome-preview]').boundingBox()]);
    const wide = await form.evaluate(el => el.closest('.dash-tab-content').clientWidth >= 52 * 16);
    if (wide) expect(editor.x + editor.width).toBeLessThanOrEqual(preview.x + 1);
    else expect(editor.y + editor.height).toBeLessThanOrEqual(preview.y + 1);
  }
  const welcome = form.locator('[data-welcome-preview="welcome"]');
  const goodbye = form.locator('[data-welcome-preview="goodbye"]');
  const image = welcome.locator('[data-live-preview="welcome"] img');
  await expect.poll(() => image.evaluate(el => !el.hidden && el.complete && el.naturalWidth === 16)).toBe(true);
  await welcome.locator('[data-live-preview="welcome"]').evaluate(el => el.dataset.retained = 'yes');
  await form.locator('textarea[name="welcomeMessage"]').fill('Hi {user}\n{server}\nCount: {memberCount}');
  await expect.poll(() => welcome.locator('[data-preview-message]').textContent()).toBe('Hi Demo User\n#Souless\nCount: 69');
  await expect(welcome.locator('[data-preview-message]')).toHaveCSS('white-space', 'pre-wrap');
  await expect(welcome.locator('[data-live-preview="welcome"]')).toHaveAttribute('data-retained', 'yes');
  await expect.poll(() => image.evaluate(el => !el.hidden && el.complete && el.naturalWidth === 16)).toBe(true);
  await form.locator('textarea[name="goodbyeMessage"]').fill('Bye {user}');
  await expect(goodbye.locator('[data-preview-message]')).toHaveText('Bye Demo User');
  const style = form.locator('select[name="welcomeStyle"]');
  await style.evaluate(el => { el.value = 'Text only'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect(welcome.locator('[data-live-preview]')).toHaveCount(0);
  await style.evaluate(el => { el.value = 'Custom Card (Modern)'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect(welcome.locator('[data-live-preview="welcome"]')).toBeAttached();
  await expect(page.locator('[data-global-save-bar]')).toBeVisible();
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Welcome preview returns to cached input without accepting an outdated response', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const original = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAIAAAB/FOjAAAAAEUlEQVR4nGMwIBEwjGqghQYAJMFIAXkAhzwAAAAASUVORK5CYII=', 'base64');
  const changed = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAICAIAAAAX52r4AAAAFElEQVR4nGPIozFgGLVg1ILBbwEASFRKEGH4s7YAAAAASUVORK5CYII=', 'base64');
  const calls = [];
  let release, finished;
  const gate = new Promise(resolve => { release = resolve; });
  const released = new Promise(resolve => { finished = resolve; });
  await page.route('**/api/dashboard/preview/welcome', async route => {
    const payload = route.request().postDataJSON();
    calls.push(payload);
    if (calls.length === 2) {
      await gate;
      try { await route.fulfill({ contentType: 'image/png', body: changed }); }
      catch { /* The browser may already have cancelled this superseded request. */ }
      finally { finished(); }
      return;
    }
    await route.fulfill({ contentType: 'image/png', body: payload.showMember ? original : changed });
  });
  const form = page.locator('[data-settings-form="welcome"]');
  const host = form.locator('[data-live-preview="welcome"]');
  const image = host.locator('img');
  const member = form.locator('input[name="showMember"]');
  const toggle = checked => member.evaluate((el, value) => {
    el.checked = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, checked);
  const width = () => image.evaluate(el => !el.hidden && el.complete ? el.naturalWidth : 0);
  try {
    await page.goto(base + '#welcome');
    await expect.poll(width).toBe(16);
    const originalUrl = await image.getAttribute('src');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ guildId: 'demo-souless', demo: true, showMember: true });
    await form.locator('textarea[name="welcomeMessage"]').fill('Updated text {user}');
    await expect(form.locator('[data-welcome-preview="welcome"] [data-preview-message]')).toHaveText('Updated text Demo User');
    await toggle(false);
    await expect.poll(() => calls.length).toBe(2);
    expect(calls[1].showMember).toBe(false);
    await toggle(true);
    await expect(host).not.toHaveClass(/is-loading/);
    await expect(image).toHaveAttribute('src', originalUrl);
    release();
    await released;
    await expect.poll(width).toBe(16);
    expect(calls).toHaveLength(2);
    await toggle(false);
    await expect.poll(width).toBe(32);
    expect(calls).toHaveLength(3);
    await page.evaluate(() => { location.hash = 'logs'; });
    await expect(form).toHaveCount(0);
    await page.evaluate(() => { location.hash = 'welcome'; });
    await expect.poll(width).toBe(32);
    expect(calls).toHaveLength(3);
    expect(errors).toEqual([]);
    expect(writes).toEqual([]);
  } finally { release(); }
});

test('Leveling uses separate preview and reward cards without changing demo controls', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.route('**/api/dashboard/preview/**', route => route.fulfill({ status: 503, json: { error: 'Offline preview fixture' } }));
  await page.goto(base + '#leveling');
  const form = page.locator('[data-settings-form="leveling"]');
  await expect(form.locator('.dash-editor-pair')).toHaveCount(2);
  const preview = form.locator('[data-level-preview-card]');
  const reward = form.locator('.dash-reward-card');
  await expect(preview.locator('[data-level-preview-meta]')).toBeVisible();
  await expect(preview.locator('[data-level-rewards]')).toHaveCount(0);
  await expect(reward.locator('[data-level-reward-count]')).toHaveText('3 configured');
  await expect(reward.locator('[data-create-guild-role]')).toBeDisabled();
  await expect(reward.locator('[data-level-reward-list] .dash-role-row')).toHaveCount(3);
  await form.locator('input[name="xpPerMessage"]').fill('23');
  await expect(page.locator('[data-global-save-bar]')).toBeVisible();
  await page.evaluate(() => { location.hash = 'logs'; });
  await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
  await page.evaluate(() => { location.hash = 'leveling'; });
  await expect(form.locator('input[name="xpPerMessage"]')).toHaveValue('23');
  await expect(reward.locator('[data-level-reward-count]')).toHaveText('3 configured');
  await reward.locator('[data-add-level-reward]').evaluate(el => el.click());
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Configuration summaries follow draft master switches, destinations and blocked words', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const setSwitch = (form, name, checked) => form.locator('input[name="' + name + '"]').evaluate((el, state) => {
    el.checked = state;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, checked);
  const status = name => page.locator('[data-setting-status="' + name + '"] > strong');
  await page.goto(base + '#logs');
  const logs = page.locator('[data-settings-form="logs"]');
  await expect(logs).toBeVisible();
  await setSwitch(logs, 'enabled', true);
  await setSwitch(logs, 'messageEvents', true);
  const channel = logs.locator('select[name="channelId"]');
  await channel.evaluate(el => {
    el.value = '';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(status('messageEvents')).toHaveText('Disabled');
  await channel.evaluate(el => {
    el.value = Array.from(el.options).find(option => option.value).value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(status('messageEvents')).toHaveText('Enabled');
  await setSwitch(logs, 'enabled', false);
  await expect(status('messageEvents')).toHaveText('Disabled');
  await page.evaluate(() => { location.hash = 'moderation'; });
  const mod = page.locator('[data-settings-form="moderation"]');
  await expect(mod).toBeVisible();
  await setSwitch(mod, 'enabled', true);
  await setSwitch(mod, 'automodEnabled', true);
  await mod.locator('[name="blockedWords"]').fill('');
  await expect(status('automodEnabled')).toHaveText('Disabled');
  await mod.locator('[name="blockedWords"]').fill('one, two');
  await expect(status('automodEnabled')).toHaveText('Enabled');
  await setSwitch(mod, 'enabled', false);
  await expect(status('automodEnabled')).toHaveText('Disabled');
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Both shared access editors show protected defaults and keep demo actions read-only', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  for (const [tab, kind] of [['ai-image-access', 'ai'], ['moderation', 'moderation']]) {
    await page.goto(base + '#' + tab);
    const card = page.locator('[data-access-card="' + kind + '"]');
    await expect(card).toBeVisible();
    await expect(card.locator('.dash-access-tag')).toHaveCount(2);
    await expect(card.locator('[data-remove-ai-user]')).toHaveCount(1);
    await card.locator('[data-user-search]').fill('Trusted');
    await expect(card.locator('[data-user-suggestion]').first()).toBeVisible();
    await card.locator('[data-user-suggestion]').first().click();
    await card.locator('button[type="submit"]').click();
    await expect(card.locator('[data-remove-ai-user]')).toHaveCount(1);
    await card.locator('[data-remove-ai-user]').click();
    await expect(card.locator('[data-remove-ai-user]')).toHaveCount(1);
  }
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Access controller retries a failed load and completes asynchronous add and remove', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#ai-image-access');
  await expect(page.locator('[data-ai-page]')).toBeVisible();
  await page.evaluate(async () => {
    const { renderAccessCard } = await import('/js/components/accessList.js');
    const { mountAccessManager } = await import('/js/components/accessController.js');
    const root = document.createElement('section');
    root.dataset.testAccessFixture = '';
    root.innerHTML = renderAccessCard('ai', { title: 'Test fixture' });
    document.body.append(root);
    let users = [], loads = 0;
    const searchCalls = [];
    window.__accessSearchCalls = searchCalls;
    mountAccessManager(root, {
      kind: 'ai', guildId: 'fixture', 
      loadUsers: async (id, { force }) => (++loads === 1 || !force) ? { fallback: true } : { users },
      addUser: async (id, userId) => {
        await new Promise(resolve => setTimeout(resolve, 30));
        users = [{ userId, displayName: 'Added fixture' }];
      },
      removeUser: async () => {
        await new Promise(resolve => setTimeout(resolve, 30));
        users = [];
      },
      searchUsers: async (id, query) => {
        searchCalls.push(query);
        await new Promise(resolve => setTimeout(resolve, query === 'old' ? 600 : 20));
        return { users: [{ userId: '222222222222222222', displayName: query }] };
      },
      notify: () => {}, confirmRemoval: () => true,
    });
  });
  const root = page.locator('[data-test-access-fixture]');
  await expect(root.locator('[data-retry-access]')).toBeVisible();
  await root.locator('[data-retry-access]').click();
  await expect(root.locator('[data-retry-access]')).toHaveCount(0);
  const search = root.locator('[data-user-search]');
  await search.fill('old');
  await expect.poll(() => page.evaluate(() => window.__accessSearchCalls.includes('old'))).toBe(true);
  await search.fill('new');
  await expect(root.locator('[data-user-suggestion]')).toContainText('new');
  await page.waitForTimeout(650);
  await expect(root.locator('[data-user-suggestion]')).toContainText('new');
  await root.locator('[data-user-suggestion]').click();
  await root.locator('button[type="submit"]').click();
  await expect(root.locator('[data-remove-ai-user]')).toHaveCount(1);
  await expect(search).toHaveValue('');
  await root.locator('[data-remove-ai-user]').click();
  await expect(root.locator('[data-remove-ai-user]')).toHaveCount(0);
  await expect(root).toContainText('No manually added users.');
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Starboard preview reflects the real embed and available destination', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  await page.goto(base + '#starboard');
  const form = page.locator('[data-starboard-form]');
  const preview = page.locator('[data-starboard-preview]');
  const status = preview.locator('[data-setting-status="starboardPosting"] > strong');
  await expect(status).toHaveText('Enabled');
  await form.locator('input[name="emoji"]').fill('<a:party:123456789012345678>');
  await form.locator('input[name="threshold"]').fill('7');
  await expect(preview.locator('.starboard-preview-title')).toContainText('party Starboard');
  await expect(preview.locator('.starboard-preview-meta')).toContainText('Jump to message');
  await expect(preview.locator('.starboard-preview-meta')).toContainText('7');
  await form.locator('select[name="channelId"]').evaluate(el => {
    el.value = '';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(status).toHaveText('Disabled');
  await form.locator('input[name="enabled"]').evaluate(el => {
    el.checked = false;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(form.locator('input[name="emoji"]')).toBeDisabled();
  await expect(form.locator('[data-starboard-disabled-note]')).toBeVisible();
  await page.locator('[data-discard-drafts]').evaluate(el => el.click());
  await expect(status).toHaveText('Enabled');
  await expect(form.locator('input[name="emoji"]')).toHaveValue('⭐');
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Avatar Tracker preserves independent drafts and prevents overlapping fake mutations', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const id = '111111111111111111';
  const channelId = '222222222222222222';
  const server = { id, name: 'Fixture Server', memberCount: 2, manageable: true, channels: [{ id: channelId, name: 'avatar-updates', type: 0 }, { id: '333333333333333333', name: 'other', type: 0 }, { id: '444444444444444444', name: 'news', type: 5 }] };
  const deletedChannelId = '555555555555555555';
  let trackers = [{ userId: '1234', username: 'FirstUser', channelId: deletedChannelId, enabled: true }, { userId: '5678', username: 'SecondUser', channelId, enabled: true }];
  let requests = 0;
  let loads = 0;
  let releaseMutation;
  const mutationGate = new Promise(resolve => { releaseMutation = resolve; });
  await page.route('**/dashboard/server/' + id, route => route.fulfill({ path: require('node:path').resolve(__dirname, '../../public/dashboard.html'), contentType: 'text/html' }));
  await page.route('**/api/me', route => route.fulfill({ json: { authenticated: true, user: { id: '999999999999999999', username: 'Tester' } } }));
  await page.route(/\/api\/dashboard\/guilds(?:\?.*)?$/, route => route.fulfill({ json: { ok: true, installed: [server], available: [] } }));
  await page.route('**/api/dashboard/servers/' + id, route => route.fulfill({ json: { ok: true, server } }));
  await page.route('**/api/dashboard/servers/' + id + '/avatar-trackers**', async route => {
    if (route.request().method() === 'GET') {
      loads++;
      return route.fulfill({ json: { ok: true, trackers } });
    }
    requests++;
    const userId = new URL(route.request().url()).pathname.split('/').pop();
    const update = route.request().postDataJSON();
    await mutationGate;
    trackers = trackers.map(t => t.userId === userId ? { ...t, ...update } : t);
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/dashboard/server/' + id + '#avatar-tracker');
  const root = page.locator('[data-avatar-page]');
  const first = root.locator('[data-avatar-user="1234"]');
  const second = root.locator('[data-avatar-user="5678"]');
  await expect(first).toBeVisible();
  const pageInstance = await root.elementHandle();
  await expect(first.locator('[data-avatar-save]')).toBeDisabled();
  await expect(first.locator('[data-avatar-channel]')).toHaveValue(deletedChannelId);
  await expect(first.locator('[data-meowz-select-value]')).toContainText('Unavailable channel');
  await expect(root.locator('option[value="444444444444444444"]')).toHaveCount(0);
  const initialLoads = loads;
  const toggle = row => row.locator('input[name="enabled"]').evaluate(el => { el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await toggle(first);
  await toggle(second);
  await root.locator('input[name="user"]').fill('PendingUser');
  await expect(first.locator('[data-avatar-dirty]')).toBeVisible();
  expect(await pageInstance.evaluate(el => el.isConnected)).toBe(true);
  await page.evaluate(() => { location.hash = 'overview'; });
  await expect(root).toHaveCount(0);
  await page.evaluate(() => { location.hash = 'avatar-tracker'; });
  await expect(first.locator('input[name="enabled"]')).not.toBeChecked();
  await expect(second.locator('input[name="enabled"]')).not.toBeChecked();
  await expect(root.locator('input[name="user"]')).toHaveValue('PendingUser');
  expect(loads).toBe(initialLoads);
  await first.locator('[data-avatar-save]').click();
  await expect.poll(() => requests).toBe(1);
  await expect(second.locator('[data-avatar-save]')).toBeDisabled();
  releaseMutation();
  await expect(first.locator('.status')).toHaveText('Disabled');
  expect(trackers[0].channelId).toBe(deletedChannelId);
  await expect(second.locator('[data-avatar-dirty]')).toBeVisible();
  await expect(second.locator('[data-avatar-save]')).toBeEnabled();
  await expect(root.locator('input[name="user"]')).toHaveValue('PendingUser');
  expect(requests).toBe(1);
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test('Music and Voice keeps unavailable controls disabled and ignores superseded playlist details', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const id = '111111111111111111';
  const channelId = '222222222222222222';
  const server = { id, name: 'Fixture Server', manageable: true, memberCount: 2, channels: [] };
  const playlistA = 'AAAAAAAAAAAAAAAAAAAAAA', playlistB = 'BBBBBBBBBBBBBBBBBBBBBB';
  let releaseJoin, releaseFirstPlaylist, joinRequests = 0, firstPlaylistRequests = 0;
  const joinGate = new Promise(resolve => { releaseJoin = resolve; });
  const firstPlaylistGate = new Promise(resolve => { releaseFirstPlaylist = resolve; });
  await page.route('**/dashboard/server/' + id, route => route.fulfill({ path: require('node:path').resolve(__dirname, '../../public/dashboard.html'), contentType: 'text/html' }));
  await page.route('**/api/me', route => route.fulfill({ json: { authenticated: true, user: { id: '999999999999999999', username: 'Tester' } } }));
  await page.route(/\/api\/dashboard\/guilds(?:\?.*)?$/, route => route.fulfill({ json: { ok: true, installed: [server], available: [] } }));
  await page.route('**/api/dashboard/servers/' + id, route => route.fulfill({ json: { ok: true, server } }));
  await page.route('**/api/dashboard/servers/' + id + '/music/voice', route => route.fulfill({ json: {
    channels: [{ id: channelId, name: 'General', joinable: true, full: false }, { id: 'unavailable', name: 'Full channel', joinable: true, full: true }],
    voice: { connected: false, channelId: null },
  } }));
  await page.route('**/api/dashboard/servers/' + id + '/music/player', route => route.fulfill({ json: {
    music: { status: 'idle', current: null, queue: [], tracks: [{ id: 'track-id', title: 'Fixture track' }] },
  } }));
  await page.route('**/api/dashboard/servers/' + id + '/music/voice/join', async route => {
    joinRequests++;
    await joinGate;
    return route.fulfill({ status: 403, json: { ok: false, error: 'Missing voice permissions' } });
  });
  await page.route('**/api/music/spotify/playlists/search?*', route => route.fulfill({ json: { playlists: [
    { id: playlistA, name: 'First playlist', owner: 'Tester', totalTracks: 1 },
    { id: playlistB, name: 'Second playlist', owner: 'Tester', totalTracks: 1 },
  ] } }));
  await page.route('**/api/music/spotify/playlists/' + playlistA + '/tracks', async route => {
    firstPlaylistRequests++;
    await firstPlaylistGate;
    return route.fulfill({ json: { tracks: [{ title: 'Old result', artists: ['Artist'] }], total: 1 } });
  });
  await page.route('**/api/music/spotify/playlists/' + playlistB + '/tracks', route => route.fulfill({
    json: { tracks: [{ title: 'Current result', artists: ['Artist'] }], total: 1 },
  }));

  try {
    await page.goto('/dashboard/server/' + id + '#music-voice');
    const root = page.locator('[data-music-voice-page]');
    await expect(root).toBeVisible();
    await expect(root.locator('[data-player-track] option[value="track-id"]')).toHaveCount(1);
    const join = root.locator('[data-music-voice-join]');
    const leave = root.locator('[data-music-voice-leave]');
    const queue = root.locator('[data-player-queue]');
    const search = root.locator('[data-spotify-playlist-form] button[type="submit"]');
    await expect(leave).toBeDisabled();
    await expect(root.locator('[data-music-voice-select] option[value="unavailable"]')).toBeDisabled();
    await root.locator('[data-music-voice-select]').evaluate((select, value) => {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }, channelId);
    await join.click();
    await expect.poll(() => joinRequests).toBe(1);
    await expect(queue).toBeDisabled();
    await expect(search).toBeEnabled();
    releaseJoin();
    await expect(root.locator('[data-music-voice-message]')).toContainText('Missing voice permissions');
    await expect(join).toBeEnabled();
    await expect(leave).toBeDisabled();
    await expect(queue).toBeEnabled();
    await root.locator('[data-spotify-playlist-query]').fill('Fixture playlists');
    await search.click();
    const first = root.locator('[data-spotify-playlist-id="' + playlistA + '"]');
    const second = root.locator('[data-spotify-playlist-id="' + playlistB + '"]');
    const details = root.locator('[data-spotify-playlist-tracks]');
    await first.click();
    await expect.poll(() => firstPlaylistRequests).toBe(1);
    await second.click();
    await expect(details).toContainText('Current result');
    releaseFirstPlaylist();
    await expect(first).toBeEnabled();
    await expect(details).toContainText('Current result');
    await expect(details).not.toContainText('Old result');
    expect(errors).toEqual([]);
    expect(writes).toEqual([]);
  } finally {
    releaseJoin();
    releaseFirstPlaylist();
  }
});

test('Leveling reward operations have one owner and preserve settings drafts', async ({ page }) => {
  const { errors } = await isolate(page);
  const id = '111111111111111111';
  const channelId = '222222222222222222';
  const firstRole = '333333333333333333', otherRole = '444444444444444444', newRole = '555555555555555555';
  const server = { id, name: 'Fixture Server', memberCount: 2, manageable: true, channels: [{ id: channelId, name: 'levels', type: 0 }] };
  let roles = [{ id: firstRole, name: 'Same' }, { id: otherRole, name: 'Same' }];
  let rewards = [{ level: 5, roleId: firstRole, roleName: 'Same' }, { level: 10, roleId: otherRole, roleName: 'Same' }];
  const mutations = [];
  let failing = true;
  await page.route('**/dashboard/server/' + id, route => route.fulfill({ path: require('node:path').resolve(__dirname, '../../public/dashboard.html'), contentType: 'text/html' }));
  await page.route('**/api/me', route => route.fulfill({ json: { authenticated: true, user: { id: '999999999999999999', username: 'Tester' } } }));
  await page.route(/\/api\/dashboard\/guilds(?:\?.*)?$/, route => route.fulfill({ json: { ok: true, installed: [server], available: [] } }));
  await page.route('**/api/dashboard/servers/' + id, route => route.fulfill({ json: { ok: true, server } }));
  await page.route('**/api/dashboard/servers/' + id + '/leveling', route => route.fulfill({ json: { ok: true, settings: { enabled: true, xpPerMessage: 15, cooldownSeconds: 60, channelId, stackRoles: true } } }));
  await page.route('**/api/dashboard/servers/' + id + '/roles', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { ok: true, roles } });
    mutations.push('create');
    const role = { id: newRole, name: route.request().postDataJSON().name };
    roles.push(role);
    return route.fulfill({ json: { ok: true, created: true, role } });
  });
  await page.route('**/api/dashboard/servers/' + id + '/roles/' + firstRole, async route => {
    mutations.push('delete-role');
    expect(route.request().postDataJSON()).toEqual({ expectedName: 'Same' });
    roles = roles.filter(role => role.id !== firstRole);
    rewards = rewards.filter(reward => reward.roleId !== firstRole);
    return route.fulfill({ json: { ok: true, removedRewardLevels: [5] } });
  });
  await page.route('**/api/dashboard/servers/' + id + '/level-rewards', async route => {
    if (route.request().method() === 'GET') return failing
      ? route.fulfill({ status: 503, json: { error: 'Rewards temporarily offline' } })
      : route.fulfill({ json: { ok: true, rewards } });
    mutations.push('save');
    const { level, roleId } = route.request().postDataJSON();
    rewards.push({ level, roleId, roleName: roles.find(role => role.id === roleId).name });
    return route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/dashboard/servers/' + id + '/level-rewards/15', async route => {
    mutations.push('remove');
    rewards = rewards.filter(reward => reward.level !== 15);
    return route.fulfill({ json: { ok: true } });
  });
  const form = page.locator('[data-settings-form="leveling"]');
  const dialog = page.locator('[data-dashboard-action-dialog]');
  const rewardSelect = form.locator('select[name="rewardRoleId"]');
  await page.goto('/dashboard/server/' + id + '#leveling');
  await expect(form.locator('[data-level-resource-state]')).toContainText('Rewards temporarily offline');
  await expect(form.locator('[data-add-level-reward]')).toBeDisabled();
  failing = false;
  await form.locator('[data-retry-level-resources]').click();
  await expect(form.locator('[data-level-reward-count]')).toHaveText('2 configured');
  await form.locator('input[name="xpPerMessage"]').fill('23');
  await form.locator('input[name="rewardLevel"]').fill('15');
  await form.locator('[data-new-role-name]').fill('New reward');
  await form.locator('[data-create-guild-role]').click();
  await expect(rewardSelect).toHaveValue(newRole);
  await form.locator('[data-add-level-reward]').evaluate(button => { button.click(); button.click(); });
  await expect(form.locator('[data-level-reward-count]')).toHaveText('3 configured');
  await form.locator('[data-remove-level-reward="15"]').click();
  await expect(dialog).toBeVisible();
  expect(mutations).toEqual(['create', 'save']);
  await dialog.locator('[data-action-submit]').click();
  await expect(form.locator('[data-level-reward-count]')).toHaveText('2 configured');
  await rewardSelect.evaluate((el, role) => {
    el.value = role;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, firstRole);
  await form.locator('[data-delete-selected-role]').click();
  await expect(dialog.locator('[data-action-impact]')).toContainText('Level 5');
  await expect(dialog.locator('[data-action-impact]')).not.toContainText('Level 10');
  await expect(dialog.locator('[data-action-submit]')).toBeDisabled();
  await dialog.locator('[data-action-confirm-input]').fill('Same');
  await dialog.locator('[data-action-submit]').click();
  await expect(form.locator('[data-level-reward-count]')).toHaveText('1 configured');
  await expect(form.locator('input[name="xpPerMessage"]')).toHaveValue('23');
  await expect(page.locator('[data-global-save-bar]')).toBeVisible();
  expect(mutations).toEqual(['create', 'save', 'remove', 'delete-role']);
  expect(errors).toEqual([]);
});

test('Server detail does not truncate the cached directory and empty refresh is authoritative', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const id = '111111111111111111';
  const userId = '999999999999999999';
  const server = { id, name: 'First fixture', memberCount: 2, manageable: true, channels: [] };
  const other = { id: '222222222222222222', name: 'Second fixture', memberCount: 3, manageable: true };
  const dashboardFile = require('node:path').resolve(__dirname, '../../public/dashboard.html');
  let directoryReads = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/dashboard', route => route.fulfill({ path: dashboardFile, contentType: 'text/html' }));
  await page.route('**/dashboard/server/' + id, route => route.fulfill({ path: dashboardFile, contentType: 'text/html' }));
  await page.route('**/api/me', route => route.fulfill({ json: { authenticated: true, user: { id: userId, username: 'Tester' } } }));
  await page.route(/\/api\/dashboard\/guilds(?:\?.*)?$/, async route => {
    directoryReads++;
    if (directoryReads === 1) return route.fulfill({ json: { ok: true, installed: [server, other], available: [] } });
    await gate;
    return route.fulfill({ json: { ok: true, installed: [], available: [] } });
  });
  await page.route('**/api/dashboard/servers/' + id, route => route.fulfill({ json: { ok: true, server } }));
  await page.route('**/api/dashboard/servers/' + id + '/logs', route => route.fulfill({ json: { ok: true, settings: { enabled: true, messageEvents: true } } }));
  try {
    await page.goto('/dashboard');
    await expect(page.getByText('Second fixture', { exact: true })).toBeVisible();
    await page.goto('/dashboard/server/' + id + '#logs');
    await expect(page.locator('[data-settings-form="logs"]')).toBeVisible();
    await page.locator('[data-server-switcher-trigger]:visible').first().click();
    const menu = page.locator('[data-server-switcher-menu]:visible');
    await expect(menu.locator('[data-server-switcher-link]')).toHaveCount(1);
    await expect(menu.locator('[data-server-switcher-current]')).toContainText('First fixture');
    await expect(menu.locator('[data-server-id="' + other.id + '"]')).toBeVisible();
    await expect.poll(() => directoryReads).toBe(2);
    release();
    await expect(menu.locator('[data-server-switcher-link]')).toHaveCount(0);
    await expect(menu).toContainText('No other servers available');
    expect(directoryReads).toBe(2);
    expect(errors).toEqual([]);
    expect(writes).toEqual([]);
  } finally { release(); }
});

test('Dashboard request cache cannot restore a role read started before deletion', async ({ page }) => {
  const { errors } = await isolate(page);
  const id = '111111111111111111', roleId = '333333333333333333';
  const server = { id, name: 'Cache fixture', memberCount: 2, manageable: true, channels: [] };
  const rolesUrl = '/api/dashboard/servers/' + id + '/roles';
  let reads = 0, deletes = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/dashboard/server/' + id, route => route.fulfill({ path: require('node:path').resolve(__dirname, '../../public/dashboard.html'), contentType: 'text/html' }));
  await page.route('**/api/me', route => route.fulfill({ json: { authenticated: true, user: { id: '999999999999999999', username: 'Tester' } } }));
  await page.route(/\/api\/dashboard\/guilds(?:\?.*)?$/, route => route.fulfill({ json: { ok: true, installed: [server], available: [] } }));
  await page.route('**/api/dashboard/servers/' + id, route => route.fulfill({ json: { ok: true, server } }));
  await page.route('**' + rolesUrl, async route => {
    reads++;
    if (reads === 1) {
      await gate;
      return route.fulfill({ json: { ok: true, roles: [{ id: roleId, name: 'Old role' }] } });
    }
    return route.fulfill({ json: { ok: true, roles: [] } });
  });
  await page.route('**' + rolesUrl + '/' + roleId, route => {
    deletes++;
    return route.fulfill({ json: { ok: true } });
  });
  try {
    await page.goto('/dashboard/server/' + id + '#overview');
    await expect(page.locator('[data-server-tab-content]')).toBeVisible();
    await page.evaluate(async guildId => {
      const { getGuildRoles } = await import('/js/api.js');
      window.__staleRoleRead = getGuildRoles(guildId);
      window.__duplicateRoleRead = getGuildRoles(guildId);
    }, id);
    await expect.poll(() => reads).toBe(1);
    const fresh = await page.evaluate(async ({ id, roleId }) => {
      const { deleteGuildRole } = await import('/js/components/roleApi.js');
      const { getGuildRoles } = await import('/js/api.js');
      await deleteGuildRole(id, roleId, 'Old role');
      return getGuildRoles(id);
    }, { id, roleId });
    expect(fresh.roles).toEqual([]);
    expect(reads).toBe(2);
    expect(deletes).toBe(1);
    release();
    const result = await page.evaluate(async guildId => {
      const { getGuildRoles } = await import('/js/api.js');
      await Promise.all([window.__staleRoleRead, window.__duplicateRoleRead]);
      return { data: await getGuildRoles(guildId), fetchName: window.fetch.name };
    }, id);
    expect(result.data.roles).toEqual([]);
    expect(result.fetchName).not.toBe('meowzDashboardFetch');
    expect(reads).toBe(2);
    expect(errors).toEqual([]);
  } finally { release(); }
});

test('Setup check loads saved configuration only on demand and preserves pending edits', async ({ page }) => {
  const { errors, writes } = await isolate(page);
  const id = '111111111111111111';
  const channelId = '222222222222222222';
  const server = { id, name: 'Setup fixture', memberCount: 2, manageable: true, channels: [{ id: channelId, name: 'welcome', type: 0 }] };
  const reads = [];
  const saved = {
    welcome: { welcomeEnabled: true, goodbyeEnabled: false, welcomeChannelId: channelId },
    leveling: { enabled: false },
    logs: { enabled: true, channelId: null, messageEvents: true, memberEvents: false, moderationEvents: false, voiceEvents: false },
    moderation: { enabled: false },
  };
  let failModeration = true;
  await page.route('**/api/me', route => route.fulfill({ json: { authenticated: true, user: { id: '999999999999999999', username: 'Tester' } } }));
  await page.route(/\/api\/dashboard\/guilds(?:\?.*)?$/, route => route.fulfill({ json: { ok: true, installed: [server], available: [] } }));
  await page.route('**/api/dashboard/servers/' + id, route => route.fulfill({ json: { ok: true, server } }));
  await page.route(new RegExp('/api/dashboard/servers/' + id + '/(welcome|leveling|logs|moderation)$'), route => {
    const section = new URL(route.request().url()).pathname.split('/').pop();
    if (route.request().method() !== 'GET') {
      writes.push(route.request().method() + ' ' + section);
      return route.fulfill({ status: 405, json: { error: 'Unexpected write' } });
    }
    reads.push(section);
    if (section === 'moderation' && failModeration) return route.fulfill({ status: 503, json: { error: 'Unavailable fixture' } });
    return route.fulfill({ json: { ok: true, guildId: id, settings: saved[section] } });
  });
  await page.goto('/dashboard/server/' + id + '#overview');
  const button = page.locator('[data-run-setup-check]');
  await expect(button).toBeVisible();
  expect(reads).toEqual([]);
  await button.click();
  const status = key => page.locator('[data-setup-feature="' + key + '"] [data-setup-state]');
  await expect(status('welcome')).toHaveText('Enabled');
  await expect(status('goodbye')).toHaveText('Disabled');
  await expect(status('logs')).toHaveText('Review');
  await expect(status('moderation')).toHaveText('Unavailable');
  await expect(page.locator('[data-setup-summary]')).toHaveText('1 to review · 1 unavailable');
  expect(reads.slice().sort()).toEqual(['leveling','logs','moderation','welcome']);
  await page.getByRole('link', { name: 'Edit Logging' }).click();
  const form = page.locator('[data-settings-form="logs"]');
  await expect(form).toBeVisible();
  await form.locator('input[name="enabled"]').evaluate(el => { el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect(page.locator('[data-global-save-bar]')).toContainText('Logs');
  await page.evaluate(() => { location.hash = 'overview'; });
  await expect(button).toBeVisible();
  failModeration = false;
  await button.click();
  await expect(status('logs')).toHaveText('Review');
  await expect(status('moderation')).toHaveText('Disabled');
  await expect(page.locator('[data-setup-summary]')).toHaveText('1 to review');
  await page.getByRole('link', { name: 'Edit Logging' }).click();
  await expect(form.locator('input[name="enabled"]')).not.toBeChecked();
  await expect(page.locator('[data-global-save-bar]')).toContainText('Logs');
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
