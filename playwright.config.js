const { defineConfig } = require('@playwright/test');

const port = process.env.PORT ?? '4010';
const baseURL = `http://127.0.0.1:${port}`;

module.exports = defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['junit', { outputFile: 'test-results/junit-results.xml' }],
  ],
  use: { baseURL },
  webServer: {
    command: 'node app/mock-reinsurance-api.js',
    url: `${baseURL}/health`,
    reuseExistingServer: false,
    timeout: 15_000,
  },
});
