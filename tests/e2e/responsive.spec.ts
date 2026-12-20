import { test, expect } from '@playwright/test';

test('mobile: home navigation menu and editor layout work', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('navigation', { name: 'Mobile' }).getByRole('link', { name: 'Pricing' }).click();
  await expect(page.getByRole('heading', { name: /Free during early access/ })).toBeVisible();
  await page.goto('/app');
  await page.getByRole('button', { name: /9:16/ }).click();
  await expect(page).toHaveURL(/editor/);
  await expect(page.getByRole('button', { name: /Edit selected/ })).toBeVisible();
  await expect(page.getByLabel('Video preview')).toBeVisible();
});
