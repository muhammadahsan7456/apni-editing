import { test, expect } from '@playwright/test';

const routes = ['/', '/features', '/ai-tools', '/pricing', '/about', '/help', '/contact', '/privacy', '/terms', '/login', '/register', '/app', '/app/projects', '/app/new', '/app/settings', '/does-not-exist'];

for (const r of routes) {
  test(`page ${r} renders without console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(r);
    await expect(page.locator('h1').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}
