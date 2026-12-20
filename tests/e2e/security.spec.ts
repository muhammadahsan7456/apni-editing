/** Verifies the local-first promise: importing, editing and exporting make no network requests off this origin. */
import { test, expect } from '@playwright/test';
import path from 'node:path';

test('no external or upload requests during import, edit and export', async ({ page, context, baseURL }) => {
  const offOrigin: string[] = [];
  const nonGet: string[] = [];
  context.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(baseURL!) && !u.startsWith('blob:') && !u.startsWith('data:')) offOrigin.push(u);
    if (r.method() !== 'GET') nonGet.push(`${r.method()} ${u}`);
  });
  await page.goto('/app/new');
  await page.locator('input[type=file]').setInputFiles([path.resolve('tests/fixtures/sample-vp9.webm'), path.resolve('tests/fixtures/music.ogg')]);
  await page.getByRole('button', { name: 'Create & open editor' }).click();
  await expect(page.getByRole('button', { name: /^video clip/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 120_000 });
  expect(offOrigin).toEqual([]);
  expect(nonGet).toEqual([]);
  // the production build ships a restrictive CSP
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content').catch(() => null);
  if (!baseURL!.includes(':5173')) expect(csp).toContain("default-src 'self'");
});
