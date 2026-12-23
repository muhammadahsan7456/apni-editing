/**
 * Phase 4 effects studio: searchable effects, effects stack with enable/disable/remove/reset,
 * grayscale + glow checked on preview pixels and in the exported MP4, blur transition option.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import { clipsOf, exportVideo, framePixel, hasFfmpeg, newProjectWith, previewMean, previewPixel, probe, savedProject, seek, tab, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

const spread = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b);
/** Highest colour spread over a row of preview pixels (the sample has colour bars). */
async function colourfulness(page: Page) {
  let m = 0;
  for (const x of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]) m = Math.max(m, spread(await previewPixel(page, x, 0.3)));
  return m;
}

test('effects studio: search, add, disable, enable, remove, reset — preview and export follow', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('navigation', { name: 'Editor tools' }).getByRole('button', { name: 'Effects', exact: true }).click();
  await seek(page, 1);
  const colour0 = await colourfulness(page);
  expect(colour0).toBeGreaterThan(80);

  // search by keyword
  await page.getByRole('searchbox', { name: 'Search effects' }).fill('black white');
  await expect(page.getByRole('button', { name: /^Add / })).toHaveCount(1);
  await page.getByRole('button', { name: 'Add Grayscale' }).click();
  await expect.poll(() => colourfulness(page), { timeout: 8000 }).toBeLessThan(12);

  await page.getByRole('button', { name: 'Disable Grayscale' }).click();
  await expect.poll(() => colourfulness(page), { timeout: 8000 }).toBeGreaterThan(80);
  await waitSaved(page);
  let p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].adjustments.grayscale).toBe(100); // setting kept while disabled
  expect(clipsOf(p, 'video')[0].adjustments.disabled).toEqual(['grayscale']);
  await page.getByRole('button', { name: 'Enable Grayscale' }).click();
  await expect.poll(() => colourfulness(page), { timeout: 8000 }).toBeLessThan(12);

  // glow brightens the picture
  await page.getByRole('searchbox', { name: 'Search effects' }).fill('');
  const l0 = (await previewMean(page)).luma;
  await page.getByRole('button', { name: 'Add Glow' }).click();
  await expect.poll(async () => (await previewMean(page)).luma, { timeout: 8000 }).toBeGreaterThan(l0 + 4);

  // export keeps grayscale + glow
  if (hasFfmpeg()) {
    const out = await exportVideo(page, info, 'effects.mp4');
    const s = probe(out).streams.find((x: any) => x.codec_type === 'video');
    let m = 0;
    for (const x of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]) m = Math.max(m, spread(framePixel(out, 1, x, 0.3, s.width, s.height)));
    expect(m).toBeLessThan(16);
    await page.keyboard.press('Escape');
  }

  // remove one, then reset all; undo restores
  await page.getByRole('button', { name: 'Remove Glow' }).click();
  await expect(page.getByRole('button', { name: 'Add Glow' })).toBeVisible();
  await page.getByRole('button', { name: /Reset all/ }).click();
  await expect.poll(() => colourfulness(page), { timeout: 8000 }).toBeGreaterThan(80);
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].adjustments.grayscale).toBe(0);
  await page.keyboard.press('Control+z');
  await expect.poll(() => colourfulness(page), { timeout: 8000 }).toBeLessThan(12);
});

test('blur transition is offered and saved', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await tab(page, 'Animate');
  await page.getByRole('button', { name: 'Blur', exact: true }).first().click();
  await waitSaved(page);
  const c = clipsOf(await savedProject(page), 'video')[0];
  expect([c.transitionIn?.type, c.transitionOut?.type]).toContain('blur');
});
