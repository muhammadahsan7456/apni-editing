/** Deployed site: every route opens directly and after refresh, assets load, editor survives a reload. */
// 407 = the test machine's proxy asking for its login (Firefox), not the site.
import { test, expect } from '@playwright/test';

const ROUTES: [string, RegExp][] = [
  ['/', /Edit videos your way/], ['/app', /^Home$/], ['/app/new', /^New project$/],
  ['/app/projects', /^Projects$/], ['/app/settings', /^Settings$/], ['/features', /What Apni Editing can do today/],
];

test('routes open directly and after refresh', async ({ page }) => {
  const bad: string[] = [];
  page.on('response', (r) => { if (r.status() >= 400 && r.status() !== 407) bad.push(`${r.status()} ${r.url()}`); });
  for (const [r, re] of ROUTES) {
    const res = await page.goto(r);
    expect(res?.status(), r).toBeLessThan(400);
    await expect(page.getByRole('heading', { level: 1 }).filter({ hasText: re }).first(), r).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 }).filter({ hasText: re }).first(), `${r} after refresh`).toBeVisible();
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/settings$/);
  expect(bad).toEqual([]);
});
