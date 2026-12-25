/**
 * Remaining feature 6: export queue. Several exports line up, run one at a time, can be cancelled/retried,
 * and a refresh in the middle never leaves a job pretending to run.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { hasFfmpeg, newProjectWith, probe, trackErrors } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

const openQueue = async (page: any) => {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('tab', { name: /^Queue/ }).click();
};
const addJob = async (page: any, fps: string, name: string) => {
  await page.getByRole('tab', { name: 'New export' }).click();
  await page.getByRole('button', { name: /^720p/ }).click();
  await page.getByLabel('File name').fill(name);
  await page.getByText('Advanced settings').click();
  await page.getByLabel('Frame rate').selectOption(fps);
  await page.getByRole('button', { name: 'Add to queue' }).click();
};
const row = (page: any, name: string) => page.getByTestId('export-queue').getByRole('listitem').filter({ hasText: `${name}.mp4` });

test('two queued exports run one after another and both files are valid; duplicates are refused', async ({ page }, info) => {
  test.setTimeout(330_000);
  await newProjectWith(page, ['moving-box.mp4']);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await addJob(page, '24', 'first');
  await addJob(page, '30', 'second');
  await expect(page.getByTestId('export-queue').getByRole('listitem')).toHaveCount(2);
  // the one-at-a-time rule: never two Processing at once
  await expect(page.getByTestId('export-queue').locator('[data-status="processing"]')).toHaveCount(1);
  // an identical export is refused, queue stays at 2
  await page.getByRole('tab', { name: 'New export' }).click();
  await page.getByRole('button', { name: 'Add to queue' }).click();
  await expect(page.getByText('already in the queue')).toBeVisible();
  await page.getByRole('tab', { name: /^Queue/ }).click();
  await expect(row(page, 'second')).toHaveAttribute('data-status', /waiting|processing/);
  await expect(row(page, 'first')).toHaveAttribute('data-status', 'completed', { timeout: 170_000 });
  await expect(row(page, 'second')).toHaveAttribute('data-status', 'completed', { timeout: 170_000 });
  for (const [name, fps] of [['first', 24], ['second', 30]] as const) {
    // Browsers throttle several automatic downloads from one page, so read the bytes behind the Download link directly.
    const link = row(page, name).getByRole('link', { name: /Download/ });
    await expect(link).toHaveAttribute('download', `${name}.mp4`);
    const b64: string = await page.evaluate(async (h) => {
      const buf = new Uint8Array(await (await fetch(h)).arrayBuffer());
      let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(bin);
    }, (await link.getAttribute('href'))!);
    const out = info.outputPath(`${name}.mp4`);
    writeFileSync(out, Buffer.from(b64, 'base64'));
    if (hasFfmpeg()) {
      const p = probe(out);
      const v = p.streams.find((s: any) => s.codec_type === 'video');
      expect(v.width).toBe(1280);
      expect(((n: number, d: number) => n / d)(...(v.r_frame_rate.split('/').map(Number) as [number, number]))).toBeCloseTo(fps, 0);
      expect(parseFloat(p.format.duration)).toBeGreaterThan(0.5);
    }
  }
});

test('cancel a waiting job, cancel the running one, then retry it to completion', async ({ page }) => {
  test.setTimeout(300_000);
  await newProjectWith(page, ['moving-box.mp4']);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await addJob(page, '24', 'run');
  await addJob(page, '30', 'wait');
  await row(page, 'wait').getByRole('button', { name: 'Cancel' }).click();
  await expect(row(page, 'wait')).toHaveAttribute('data-status', 'cancelled');
  await row(page, 'run').getByRole('button', { name: 'Cancel' }).click();
  await expect(row(page, 'run')).toHaveAttribute('data-status', 'cancelled', { timeout: 15_000 });
  await row(page, 'run').getByRole('button', { name: 'Retry' }).click();
  await expect(row(page, 'run')).toHaveAttribute('data-status', /waiting|processing|completed/);
  await expect(row(page, 'run')).toHaveAttribute('data-status', 'completed', { timeout: 170_000 });
  await expect(row(page, 'wait')).toHaveAttribute('data-status', 'cancelled');
  await row(page, 'wait').getByRole('button', { name: /Remove/ }).click();
  await expect(page.getByTestId('export-queue').getByRole('listitem')).toHaveCount(1);
});

test('a refresh during an export shows an honest Interrupted state that can be retried; project untouched', async ({ page }) => {
  test.setTimeout(300_000);
  await newProjectWith(page, ['moving-box.mp4']);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await addJob(page, '24', 'refresh');
  await expect(row(page, 'refresh')).toHaveAttribute('data-status', /processing|waiting/);
  await page.reload();
  await expect(page.getByRole('button', { name: /^video clip/ }).first()).toBeVisible({ timeout: 30_000 });
  await openQueue(page);
  await expect(row(page, 'refresh')).toHaveAttribute('data-status', 'failed');
  await expect(row(page, 'refresh')).toContainText('Interrupted');
  await row(page, 'refresh').getByRole('button', { name: 'Retry' }).click();
  await expect(row(page, 'refresh')).toHaveAttribute('data-status', 'completed', { timeout: 170_000 });
  await expect(row(page, 'refresh').getByRole('link', { name: /Download/ })).toBeVisible();
});

test('a single Export still works through the queue and shows progress, then Download', async ({ page }) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['moving-box.mp4']);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByRole('progressbar').first()).toBeVisible();
  await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 170_000 });
  await page.getByRole('tab', { name: /^Queue/ }).click();
  await expect(page.getByTestId('export-queue').locator('[data-status="completed"]')).toHaveCount(1);
});
