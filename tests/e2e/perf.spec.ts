/**
 * Performance checks with a large file. Generate it first (not committed, 60 MB):
 *   ffmpeg -f lavfi -i "testsrc2=size=1920x1080:rate=30:duration=60" -f lavfi -i "sine=frequency=500:duration=60" \
 *     -c:v libvpx -b:v 8M -deadline realtime -cpu-used 8 -c:a libopus -shortest tests/fixtures/large/large-1080p-60s.webm
 * The test is skipped when the file is missing.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const LARGE = process.env.LARGE_FILE ?? path.resolve('tests/fixtures/large/large-1080p-60s.webm');
test.use({ launchOptions: { args: ['--enable-precise-memory-info'] } });

test('large 1080p/60 s file: import, edit responsiveness, playback, export, cancel, memory', async ({ page }) => {
  test.skip(!fs.existsSync(LARGE), 'large fixture not generated');
  test.setTimeout(600_000);
  const heap = () => page.evaluate(() => Math.round(((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1e6));
  const log: Record<string, number | string> = {};

  await page.goto('/app/new');
  await page.getByRole('button', { name: /16:9/ }).click();
  await page.locator('input[type=file]').setInputFiles(LARGE);
  let t0 = Date.now();
  await page.getByRole('button', { name: 'Create & open editor' }).click();
  await expect(page.getByRole('button', { name: /^video clip/ })).toBeVisible({ timeout: 120_000 });
  log.importMs = Date.now() - t0;
  log.heapAfterImportMB = await heap();

  // timeline responsiveness: 10 split + 10 undo operations
  await page.getByRole('button', { name: /^video clip/ }).click();
  t0 = Date.now();
  for (let i = 0; i < 10; i++) {
    for (let k = 0; k < 5; k++) await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('s');
  }
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(11);
  log.tenSplitsMs = Date.now() - t0;
  t0 = Date.now();
  for (let i = 0; i < 10; i++) await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(1);
  log.tenUndosMs = Date.now() - t0;

  // playback for 3 s
  await page.keyboard.press('Home');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  log.playheadAfter3s = (await page.getByLabel('Current time').textContent()) ?? '';
  expect(log.playheadAfter3s).not.toBe('00:00:00');

  // cancel an export midway, then a full export
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: /720p/ }).click();
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByText(/Rendering video/)).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Cancel export' }).click();
  await expect(page.getByRole('button', { name: 'Export MP4' })).toBeVisible({ timeout: 10_000 });
  t0 = Date.now();
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 540_000 });
  log.export720pMs = Date.now() - t0;
  log.exportInfo = (await page.locator('text=/rendered in/').textContent()) ?? '';
  log.heapAfterExportMB = await heap();
  console.log('PERF-PARTIAL', JSON.stringify(log));
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.goto('/app');
  await page.waitForTimeout(1000);
  log.heapAfterLeavingEditorMB = await heap();
  console.log('PERF', JSON.stringify(log));
});
