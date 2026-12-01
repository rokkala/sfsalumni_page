import { defineConfig } from '@playwright/test';

const baseURL = (process.env.SMOKE_BASE || 'https://www.sfsalumnis.com').replace(/\/$/, '');

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  retries: 0,
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});