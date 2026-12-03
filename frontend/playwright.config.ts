import { defineConfig } from '@playwright/test';

// scripts/run_e2e.py starts the local stack and sets this address.
const baseURL = process.env.E2E_BASE_URL;
if (!baseURL) {
  throw new Error('E2E_BASE_URL is not set: start the browser tests with scripts/run_e2e.py');
}

export default defineConfig({
  testDir: './e2e',
  // One database behind all tests: stock and orders are shared state.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL,
    // The shops' customers and shopkeepers use phones.
    viewport: { width: 390, height: 844 },
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH || undefined },
  },
});
