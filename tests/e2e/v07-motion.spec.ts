/**
 * Phase 3 motion: keyframed effect properties (brightness) with a bezier ease, checked in the
 * preview and in the exported MP4; speed ramp that splits a clip into grouped speed steps and
 * changes the exported duration.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { clipsOf, exportVideo, hasFfmpeg, newProjectWith, previewMean, probe, savedProject, seek, setRangeValue, tab, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

function frameLuma(file: string, t: number) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=32:18', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  return buf.reduce((a, b) => a + b, 0) / buf.length;
}

test('brightness keyframes with a bezier ease animate the preview and the export', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await tab(page, 'Animate');
  await seek(page, 0);
  await page.getByRole('button', { name: 'Add Brightness keyframe' }).click();
  await setRangeValue(page, 'Brightness', -90);
  await page.getByLabel('Brightness keyframe easing').selectOption('smooth');
  await seek(page, 3);
  await setRangeValue(page, 'Brightness', 0); // animated property: changing it adds a key here
  await waitSaved(page);
  const p = await savedProject(page);
  const kf = clipsOf(p, 'video')[0].keyframes.brightness;
  expect(kf).toHaveLength(2);
  expect(kf[0]).toMatchObject({ t: 0, v: -90, ease: 'smooth' });
  expect(kf[1].v).toBe(0);

  await seek(page, 0);
  const dark = (await previewMean(page)).luma;
  await seek(page, 3);
  // the preview redraws once the video element has seeked (slower in Firefox)
  await expect.poll(async () => (await previewMean(page)).luma, { timeout: 8000 }).toBeGreaterThan(dark * 2);

  if (!hasFfmpeg()) return;
  const out = await exportVideo(page, info, 'brightness-keys.mp4');
  const l0 = frameLuma(out, 0.05), l3 = frameLuma(out, 3.0);
  expect(l3).toBeGreaterThan(l0 * 2);
});

test('speed ramp splits a clip into grouped speed steps; preview and export use them', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['sample-vp9.webm']);
  let p = await savedProject(page);
  const orig = clipsOf(p, 'video')[0];
  const origDur = (orig.out - orig.in) / orig.speed;
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('button', { name: 'Speed ramp…' }).click();
  const ramp = page.getByRole('group', { name: 'Speed ramp' });
  await ramp.getByRole('textbox', { name: 'Ramp to value' }).fill('0.5');
  await ramp.getByRole('textbox', { name: 'Ramp to value' }).press('Enter');
  await ramp.getByLabel('Ramp steps').selectOption('4');
  await ramp.getByLabel('Ramp curve').selectOption('linear');
  await ramp.getByRole('button', { name: 'Apply ramp' }).click();
  await waitSaved(page);
  p = await savedProject(page);
  const segs = clipsOf(p, 'video').sort((a: any, b: any) => a.start - b.start);
  expect(segs.map((s: any) => s.speed)).toEqual([1, 0.83, 0.67, 0.5]);
  expect(new Set(segs.map((s: any) => s.groupId)).size).toBe(1);
  const total = segs.reduce((a: number, s: any) => a + (s.out - s.in) / s.speed, 0);
  expect(total).toBeGreaterThan(origDur * 1.3);
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(4);

  // undo brings back the single clip
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video')).toHaveLength(1);
  await page.keyboard.press('Control+Shift+z');
  await waitSaved(page);

  if (!hasFfmpeg()) return;
  const out = await exportVideo(page, info, 'speed-ramp.mp4');
  const dur = Number(probe(out).format.duration);
  expect(Math.abs(dur - total)).toBeLessThan(0.25);
});
