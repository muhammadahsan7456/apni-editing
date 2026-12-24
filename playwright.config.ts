import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  fullyParallel: false,
  reporter: [['list']],
  use: { baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:4173', trace: 'retain-on-failure', acceptDownloads: true },
  webServer: process.env.PW_NO_SERVER ? undefined : { command: 'npm run build && npx vite preview --port 4173 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 120_000 },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: /responsive/ },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] }, testMatch: /responsive/ },
    // Optional: `npx playwright install firefox` then `npx playwright test --project=desktop-firefox`
    { name: 'desktop-firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 }, launchOptions: { firefoxUserPrefs: { 'network.proxy.type': 0 } } }, testMatch: /editor\.spec|site\.spec|security\.spec|v02-features\.spec|subtitles\.spec|v03-editing\.spec|v05-effects-audio\.spec|v06-export\.spec|v06-backup\.spec|responsive\.spec|v07-|v08-/ },
  ],
});
