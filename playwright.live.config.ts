/**
 * Run the end-to-end specs against the deployed site:
 *   BASE_URL=https://apni-editing.vercel.app npx playwright test -c playwright.live.config.ts [spec…]
 * Uses HTTPS_PROXY when the machine needs one. No local server is started.
 */
import { defineConfig, devices } from '@playwright/test';

const server = process.env.HTTPS_PROXY || process.env.https_proxy;
const proxy = server ? { server, bypass: '127.0.0.1,localhost' } : undefined;

export default defineConfig({
  testDir: 'tests',
  testMatch: /(e2e|live)\/.*\.spec\.ts/,
  timeout: 240_000,
  fullyParallel: false,
  reporter: [['list']],
  use: { baseURL: process.env.BASE_URL ?? 'https://apni-editing.vercel.app', trace: 'retain-on-failure', acceptDownloads: true, proxy, ignoreHTTPSErrors: !!proxy },
  projects: [
    { name: 'live-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: /responsive|perf/ },
    { name: 'live-firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } }, testIgnore: /responsive|perf/ },
  ],
});
