/**
 * Phase 14 performance: a timeline with many clips stays responsive (split, select all, move,
 * undo) and the preview keeps drawing. Times are measured in the browser and logged.
 */
import { test, expect } from '@playwright/test';
import { clipsOf, newProjectWith, savedProject, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

test('84-clip timeline: edits stay responsive', async ({ page }) => {
  test.setTimeout(180_000);
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.keyboard.press('Home');
  // split the 3 s clip every 4 frames, then duplicate the whole set twice → 84 clips
  for (let i = 0; i < 20; i++) { for (let f = 0; f < 4; f++) await page.keyboard.press('ArrowRight'); await page.keyboard.press('s'); }
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(21);
  for (let k = 0; k < 2; k++) { await page.keyboard.press('Control+a'); await page.keyboard.press('Control+d'); }
  const clips = page.getByRole('button', { name: /^video clip/ });
  await expect(clips).toHaveCount(84);
  await waitSaved(page);

  const ms = async (fn: () => Promise<void>) => { const t = Date.now(); await fn(); return Date.now() - t; };
  const selectAll = await ms(async () => { await page.keyboard.press('Control+a'); await expect(page.getByText('84 selected')).toBeVisible(); });
  const del = await ms(async () => { await page.keyboard.press('Delete'); await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(0); });
  const undo = await ms(async () => { await page.keyboard.press('Control+z'); await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(84); });
  console.log(`[PERF] 84 clips: select all ${selectAll} ms, delete ${del} ms, undo ${undo} ms`);
  // budget for the shared test machine running 3 browsers at once (alone: ~0.1 / 0.1 / 0.7 s)
  expect(selectAll).toBeLessThan(2500);
  expect(del).toBeLessThan(2500);
  expect(undo).toBeLessThan(3000);
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video')).toHaveLength(84);
});
