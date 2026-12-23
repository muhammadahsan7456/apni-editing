/**
 * Phase 10 masks and chroma key: ellipse mask with invert, green-screen keying — preview pixels
 * and exported frames.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { clipsOf, exportVideo, framePixel, hasFfmpeg, newProjectWith, previewPixel, probe, savedProject, seek, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

const dark = ([r, g, b]: number[]) => r < 30 && g < 30 && b < 30;

test('ellipse mask hides the corners; invert hides the centre; export matches', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await seek(page, 1);
  expect(dark(await previewPixel(page, 0.03, 0.05))).toBe(false);
  await page.getByRole('group', { name: 'Mask shape' }).getByRole('button', { name: 'Ellipse' }).click();
  await expect.poll(async () => dark(await previewPixel(page, 0.03, 0.05)), { timeout: 8000 }).toBe(true);
  expect(dark(await previewPixel(page, 0.5, 0.5))).toBe(false);
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video')[0].mask).toMatchObject({ shape: 'ellipse', invert: false });

  if (hasFfmpeg()) {
    const out = await exportVideo(page, info, 'mask.mp4');
    const s = probe(out).streams.find((x: any) => x.codec_type === 'video');
    expect(dark(framePixel(out, 1, 0.03, 0.05, s.width, s.height))).toBe(true);
    expect(dark(framePixel(out, 1, 0.5, 0.5, s.width, s.height))).toBe(false);
    await page.keyboard.press('Escape');
  }
  await page.getByRole('checkbox', { name: 'Invert mask' }).check();
  await expect.poll(async () => dark(await previewPixel(page, 0.5, 0.5)), { timeout: 8000 }).toBe(true);
  expect(dark(await previewPixel(page, 0.03, 0.05))).toBe(false);
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.poll(async () => dark(await previewPixel(page, 0.5, 0.5)), { timeout: 8000 }).toBe(false);
});

test('chroma key removes the green screen and keeps the subject', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['greenscreen.png']); // green with a red box in the middle
  await page.getByRole('button', { name: /^image clip/ }).click();
  await seek(page, 1);
  const g0 = await previewPixel(page, 0.1, 0.1);
  expect(g0[1]).toBeGreaterThan(200);
  await page.getByRole('checkbox', { name: 'Chroma key' }).check();
  await expect.poll(async () => dark(await previewPixel(page, 0.1, 0.1)), { timeout: 8000 }).toBe(true); // black project background shows
  const [r, g, b] = await previewPixel(page, 0.5, 0.5);
  expect(r).toBeGreaterThan(180); expect(g).toBeLessThan(70); expect(b).toBeLessThan(70);
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'image')[0].chroma).toMatchObject({ color: '#00ff00' });
  if (!hasFfmpeg()) return;
  const out = await exportVideo(page, info, 'chroma.mp4');
  const s = probe(out).streams.find((x: any) => x.codec_type === 'video');
  expect(dark(framePixel(out, 1, 0.1, 0.1, s.width, s.height))).toBe(true);
  const c = framePixel(out, 1, 0.5, 0.5, s.width, s.height);
  expect(c[0]).toBeGreaterThan(160); expect(c[1]).toBeLessThan(80);
});
