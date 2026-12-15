const { test, expect } = require('@playwright/test');

const rootPalette = {
  '--bg': '#080808',
  '--primary': '#a0a0a0',
  '--primary-2': '#bdbdbd',
  '--text': '#f2f2f2',
  '--muted': '#909090',
  '--success': '#39e58c',
  '--danger': '#ff5c7a',
};

function contrast(hexA, hexB) {
  function luminance(hex) {
    const channels = hex.slice(1).match(/../g).map(part => {
      const v = parseInt(part, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  }
  const values = [luminance(hexA), luminance(hexB)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

async function tokens(locator, keys) {
  return locator.evaluate((element, properties) => {
    const style = getComputedStyle(element);
    return Object.fromEntries(properties.map(key => [key, style.getPropertyValue(key).trim().toLowerCase()]));
  }, keys);
}

test('public homepage uses the shared monochrome palette', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#080808');
  expect(await tokens(page.locator('html'), Object.keys(rootPalette))).toEqual(rootPalette);
  expect(contrast(rootPalette['--text'], '#121212')).toBeGreaterThanOrEqual(4.5);
  expect(contrast(rootPalette['--muted'], '#121212')).toBeGreaterThanOrEqual(4.5);
  expect(contrast('#080808', rootPalette['--primary'])).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({ path: testInfo.outputPath('monochrome-home.png'), animations: 'disabled' });
});

test('demo dashboard inherits neutral design tokens and semantic colors', async ({ page }, testInfo) => {
  await page.goto('/demo/server/demo-souless');
  await expect(page.locator('.dash-shell')).toBeVisible();
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#080808');
  const expected = {
    '--mz-bg': '#080808',
    '--mz-rail': '#0e0e0e',
    '--mz-surface': '#121212',
    '--mz-raised': '#1c1c1c',
    '--mz-border': '#303030',
    '--mz-accent': '#a0a0a0',
    '--mz-accent-text': '#080808',
    '--primary': '#a0a0a0',
    '--success': '#39e58c',
    '--danger': '#ff5c7a',
  };
  expect(await tokens(page.locator('body'), Object.keys(expected))).toEqual(expected);
  if (page.viewportSize().width >= 981) {
    await expect(page.locator('body.dashboard-app-body .footer-card')).toHaveCSS('background-color', 'rgb(14, 14, 14)');
  }
  await page.screenshot({ path: testInfo.outputPath('monochrome-dashboard.png'), animations: 'disabled' });
});
