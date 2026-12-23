/**
 * Phase 8 smart tools: on-device loudness normalisation and one-click voice clean-up,
 * checked in the saved project and the exported audio level.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { clipsOf, exportVideo, hasFfmpeg, newProjectWith, savedProject, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

/** RMS of the left channel (ffmpeg's -ac 1 would add +3 dB when summing identical channels). */
function rmsDb(file: string, t0: number, t1: number) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t0), '-t', String(t1 - t0), '-i', file, '-af', 'pan=mono|c0=c0', '-ar', '48000', '-f', 'f32le', '-']);
  const a = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
  let s = 0; for (const v of a) s += v * v;
  return 10 * Math.log10(s / a.length);
}

test('normalize loudness brings a quiet tone to about −18 dB; clean voice adds filters', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['music.ogg']); // 660 Hz tone at about −21 dBFS RMS
  await page.getByRole('button', { name: /^audio clip/ }).click();
  await page.getByRole('navigation', { name: 'Editor tools' }).getByRole('button', { name: 'Smart', exact: true }).click();
  await page.getByRole('button', { name: 'Normalize loudness' }).click();
  await expect(page.getByText(/volume set to/)).toBeVisible({ timeout: 30_000 });
  await waitSaved(page);
  const c = clipsOf(await savedProject(page), 'audio')[0];
  expect(c.volume).toBeGreaterThan(1.3);
  expect(c.volume).toBeLessThan(1.5);
  if (hasFfmpeg()) {
    const out = await exportVideo(page, info, 'normalized.mp4');
    expect(Math.abs(rmsDb(out, 1, 4) - -18)).toBeLessThan(1);
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: 'Clean voice' }).click();
  await expect(page.getByText(/with voice clean-up/)).toBeVisible({ timeout: 30_000 });
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'audio')[0].audioFx).toMatchObject({ cleanup: true, eq: { low: -4, mid: 3, high: 2 } });
});
