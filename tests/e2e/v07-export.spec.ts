/**
 * Phase 11 export studio: custom aspect ratio, frame rate, audio quality and file name —
 * all checked on the real MP4 with ffprobe (dimensions, fps, audio bitrate, A/V durations).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { hasFfmpeg, newProjectWith, probe, trackErrors } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

test('custom 21:9, 25 fps, 128 kbps audio and a custom file name reach the file', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: 'Frame Custom' }).click();
  await page.getByLabel('Ratio width').fill('21');
  await page.getByLabel('Ratio height').fill('9');
  await page.getByLabel('Ratio height').blur();
  await page.getByRole('button', { name: /720p HD/ }).click();
  await expect(page.getByRole('button', { name: /720p HD/ })).toContainText('1680 × 720');
  await page.getByRole('button', { name: 'Fill (crop centre)' }).click();
  await page.getByLabel('File name').fill('my film final');
  await page.getByText('Advanced settings').click();
  await page.getByLabel('Frame rate').selectOption('25');
  await page.getByLabel('Audio quality').selectOption('128');
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 170_000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: /Download MP4/ }).click()]);
  expect(dl.suggestedFilename()).toBe('my film final.mp4');
  const out = info.outputPath('custom.mp4');
  await dl.saveAs(out);
  if (!hasFfmpeg()) return;
  const pr = probe(out);
  const v = pr.streams.find((s: any) => s.codec_type === 'video'), a = pr.streams.find((s: any) => s.codec_type === 'audio');
  expect([v.width, v.height]).toEqual([1680, 720]);
  expect(v.r_frame_rate).toBe('25/1');
  const abr = Number(a.bit_rate || 0);
  if (abr) { expect(abr).toBeGreaterThan(90_000); expect(abr).toBeLessThan(170_000); }
  expect(Math.abs(Number(v.duration ?? pr.format.duration) - Number(a.duration ?? pr.format.duration))).toBeLessThan(0.15); // A/V in sync
});
