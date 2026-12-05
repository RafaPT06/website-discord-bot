const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests/dashboard-regression',
  timeout: 30000,
  retries: 0,
  use: { baseURL: 'http://127.0.0.1:4173', browserName: 'chromium', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'tablet', use: { viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }
  ],
  webServer: {
    command: 'node tests/dashboard-regression/static-server.cjs',
    url: 'http://127.0.0.1:4173/demo/server/demo-souless',
    reuseExistingServer: false
  }
});
