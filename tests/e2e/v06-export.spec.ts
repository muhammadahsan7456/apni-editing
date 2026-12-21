/**
 * v0.6 export: other frame shapes (9:16, 1:1) from a 16:9 project, fit (bars) and fill (crop).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { framePixel, hasFfmpeg, newProjectWith, probe, trackErrors } from './helpers';

const FF = hasFfmpeg();
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

async function exportShape(page: Page, info: TestInfo, name: string, frame: string, reframe: 'Fit (bars)' | 'Fill (crop centre)') {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: `Frame ${frame}` }).click();
  await page.getByRole('button', { name: reframe }).click();
  await page.getByRole('button', { name: /720p/ }).click();
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 170_000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: /Download MP4/ }).click()]);
  const out = info.outputPath(name);
  await dl.saveAs(out);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click();
  return out;
}

test('16:9 project exported as 9:16 (fit and fill) and 1:1', async ({ page }, info) => {
  test.skip(!FF, 'needs ffmpeg');
  await newProjectWith(page, ['sample-vp9.webm']);
  const fit = await exportShape(page, info, 'fit.mp4', '9:16', 'Fit (bars)');
  let v = probe(fit).streams.find((s: any) => s.codec_type === 'video');
  expect([v.width, v.height]).toEqual([720, 1280]);
  // letterbox: black above, picture in the middle (720x405 band)
  const top = framePixel(fit, 1, 0.5, 0.1, 720, 1280);
  expect(top[0] + top[1] + top[2]).toBeLessThan(40);
  const mid = framePixel(fit, 1, 0.08, 0.5, 720, 1280); // left colour bar (red) is visible
  expect(mid[0]).toBeGreaterThan(150);

  const fill = await exportShape(page, info, 'fill.mp4', '9:16', 'Fill (crop centre)');
  v = probe(fill).streams.find((s: any) => s.codec_type === 'video');
  expect([v.width, v.height]).toEqual([720, 1280]);
  const ftop = framePixel(fill, 1, 0.5, 0.1, 720, 1280); // picture fills the whole frame
  expect(ftop[0] + ftop[1] + ftop[2]).toBeGreaterThan(120);

  const sq = await exportShape(page, info, 'square.mp4', '1:1', 'Fit (bars)');
  v = probe(sq).streams.find((s: any) => s.codec_type === 'video');
  expect([v.width, v.height]).toEqual([720, 720]);
  expect(Number(probe(sq).format.duration)).toBeCloseTo(4, 0);
});
