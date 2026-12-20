import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const fx = (f: string) => path.resolve('tests/fixtures', f);

test('full workflow: create, import, edit, persist, export MP4', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  // Create project with media
  await page.goto('/app/new');
  await page.getByLabel('Project name').fill('E2E Test Reel');
  await page.getByRole('button', { name: /16:9/ }).click();
  await page.locator('input[type=file]').setInputFiles([fx('sample-vp9.webm'), fx('music.ogg')]);
  await page.getByRole('button', { name: 'Create & open editor' }).click();
  await expect(page).toHaveURL(/\/app\/editor\//, { timeout: 30_000 });

  // Clips on timeline
  await expect(page.getByRole('button', { name: /video clip sample-vp9.webm/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /audio clip music.ogg/ })).toBeVisible();

  // Invalid file rejected
  await page.locator('input[type=file]').first().setInputFiles(fx('not-a-video.mp4'));
  await expect(page.getByText(/unrecognised or damaged file header/)).toBeVisible();

  // Add text overlay
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('button', { name: /Title/ }).click();
  await expect(page.getByRole('button', { name: /text clip Big Title/ })).toBeVisible();
  await page.getByLabel('Text', { exact: true }).fill('Hello Apni');
  await page.getByLabel('Text', { exact: true }).blur();
  await expect(page.getByRole('button', { name: /text clip Hello Apni/ })).toBeVisible();

  // Split video at 2s via keyboard
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /video clip sample-vp9.webm/ }).click();
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('s');
  await expect(page.getByRole('button', { name: /video clip sample-vp9.webm/ })).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: /video clip sample-vp9.webm/ })).toHaveCount(1);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.getByRole('button', { name: /video clip sample-vp9.webm/ })).toHaveCount(2);

  // Apply a filter + brightness to the first clip
  await page.getByRole('button', { name: /video clip sample-vp9.webm/ }).first().click();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'warm' }).click();

  // Play briefly (preview must not crash)
  await page.keyboard.press('Space');
  await page.waitForTimeout(800);
  await page.keyboard.press('Space');

  // Autosave + reload persistence
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await expect(page.getByRole('button', { name: /video clip sample-vp9.webm/ })).toHaveCount(2);
  await expect(page.getByRole('button', { name: /text clip Hello Apni/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('editor.png') });

  // Export 720p
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: /720p HD/ }).click();
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 150_000 });
  await page.screenshot({ path: testInfo.outputPath('export.png') });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: /Download MP4/ }).click()]);
  const out = testInfo.outputPath('export.mp4');
  await dl.saveAs(out);
  expect(fs.statSync(out).size).toBeGreaterThan(10_000);
  // Verify the file with ffprobe when it is installed (optional on Windows)
  let probeOut: string | null = null;
  try { probeOut = execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', out]).toString(); } catch { /* ffprobe not installed */ }
  if (probeOut) {
    const probe = JSON.parse(probeOut);
    const v = probe.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
    const a = probe.streams.find((s: { codec_type: string }) => s.codec_type === 'audio');
    console.log('EXPORT PROBE', v.codec_name, v.width, v.height, a?.codec_name, probe.format.duration, probe.format.format_name);
    expect(v.width).toBe(1280);
    expect(v.height).toBe(720);
    expect(a).toBeTruthy();
    expect(Number(probe.format.duration)).toBeGreaterThan(5.5); // music (6s) is the longest clip
  }
  fs.copyFileSync(out, path.resolve('tests/e2e-output-export.mp4'));
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('cancel export', async ({ page }) => {
  await page.goto('/app/new');
  await page.locator('input[type=file]').setInputFiles([fx('sample-vp9.webm')]);
  await page.getByRole('button', { name: 'Create & open editor' }).click();
  await expect(page.getByRole('button', { name: /video clip/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: /1080p/ }).click();
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await page.getByRole('button', { name: 'Cancel export' }).click();
  await expect(page.getByRole('button', { name: 'Export MP4' })).toBeVisible({ timeout: 10_000 });
});
