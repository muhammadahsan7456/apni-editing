/**
 * Phase 12 project lifecycle: templates create editable layers; undo history survives a reload.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { clipsOf, newProjectWith, savedProject, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

test('a template sets the shape and adds editable text layers', async ({ page }) => {
  await page.goto('/app/new');
  await page.getByRole('button', { name: 'Template Reel with hook' }).click();
  await expect(page.getByRole('button', { name: /^9:16/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Create & open editor' }).click();
  await expect(page).toHaveURL(/\/app\/editor\//, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: /^text clip Wait for it/ })).toBeVisible();
  await waitSaved(page);
  const p = await savedProject(page);
  expect([p.settings.width, p.settings.height]).toEqual([1080, 1920]);
  const texts = clipsOf(p, 'text').sort((a: any, b: any) => a.start - b.start);
  expect(texts.map((t: any) => t.text)).toEqual(['Wait for it…', 'Follow for more']);
  expect(texts[1].start).toBeCloseTo(2.5);
});

test('undo works after reloading the editor', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.keyboard.press('s'); // split at 0? move first
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('s');
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video')).toHaveLength(2);
  await page.reload();
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(1);
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video')).toHaveLength(1);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(2);
});
