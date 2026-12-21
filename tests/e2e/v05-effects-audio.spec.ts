/**
 * v0.5: sharpen (GPU in Chromium, CPU fallback in Firefox), saved looks + copy/paste grade,
 * volume automation (keyframed volume) in the saved project and the exported audio.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { clipsOf, exportVideo, hasFfmpeg, newProjectWith, savedProject, seek, setRangeValue, tab, trackErrors, waitSaved } from './helpers';

const FF = hasFfmpeg();
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

/** Sum of |Laplacian| over a central region of the preview canvas (detail / edge energy). */
async function detail(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas[aria-label="Video preview"]') as HTMLCanvasElement;
    const w = c.width, h = c.height;
    const d = c.getContext('2d')!.getImageData(0, 0, w, h).data;
    let e = 0;
    for (let y = Math.floor(h * 0.3); y < h * 0.7; y++) for (let x = Math.floor(w * 0.05); x < w * 0.95; x++) {
      const i = (y * w + x) * 4;
      const l = (k: number) => d[k] + d[k + 1] + d[k + 2];
      e += Math.abs(4 * l(i) - l(i - 4) - l(i + 4) - l(i - w * 4) - l(i + w * 4));
    }
    return e;
  });
}

function frameDetail(file: string, t: number) {
  const W = 1280, H = 720;
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  let e = 0;
  for (let y = Math.floor(H * 0.3); y < H * 0.7; y++) for (let x = Math.floor(W * 0.05); x < W * 0.95; x++) {
    const i = y * W + x;
    e += Math.abs(4 * buf[i] - buf[i - 1] - buf[i + 1] - buf[i - W] - buf[i + W]);
  }
  return e;
}

function rms(file: string, t0: number, t1: number) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t0), '-t', String(t1 - t0), '-i', file, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-']);
  const a = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
  let s = 0;
  for (const v of a) s += v * v;
  return Math.sqrt(s / Math.max(1, a.length));
}

test('sharpen: preview and export get crisper; looks save, apply and survive reload; copy/paste grade', async ({ page }, info) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  await seek(page, 1);
  const base = await detail(page);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await tab(page, 'Color');
  await setRangeValue(page, 'Sharpen', 100);
  await page.waitForTimeout(400);
  const sharp = await detail(page);
  expect(sharp).toBeGreaterThan(base * 1.15);
  await setRangeValue(page, 'Saturation', -100); // grey look
  await waitSaved(page);
  let p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].adjustments.sharpen).toBe(100);

  // save as a look
  await page.getByLabel('Look name').fill('Crisp mono');
  await page.getByRole('button', { name: 'Save look' }).click();
  await expect(page.getByRole('button', { name: 'Apply look Crisp mono' })).toBeVisible();
  await page.getByRole('button', { name: 'Copy grade' }).click();

  if (FF) {
    const out = await exportVideo(page, info, 'sharp.mp4', { preset: /720p/ });
    // reference: same clip without sharpen
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click();
    await page.getByRole('button', { name: /^video clip/ }).click();
    await tab(page, 'Color');
    await setRangeValue(page, 'Sharpen', 0);
    const ref = await exportVideo(page, info, 'soft.mp4', { preset: /720p/ });
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click();
    expect(frameDetail(out, 1)).toBeGreaterThan(frameDetail(ref, 1) * 1.15);
  }

  // duplicate the clip, reset the copy, then apply the saved look and paste grade
  await page.getByRole('button', { name: /^video clip/ }).first().click();
  await page.keyboard.press('Control+d');
  await waitSaved(page);
  const copy = page.getByRole('button', { name: /^video clip/ }).nth(1);
  await copy.click();
  await tab(page, 'Color');
  await page.getByRole('button', { name: 'Reset all' }).click();
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'video')[1].adjustments.saturation).toBe(0);
  await page.getByRole('button', { name: 'Apply look Crisp mono' }).click();
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'video')[1].adjustments).toMatchObject({ saturation: -100, sharpen: 100 });
  await page.getByRole('button', { name: 'Reset all' }).click();
  await page.getByRole('button', { name: 'Paste grade' }).click();
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'video')[1].adjustments.saturation).toBe(-100);

  // looks persist across reloads (browser storage), and can be deleted
  await page.reload();
  await page.getByRole('button', { name: /^video clip/ }).first().click();
  await tab(page, 'Color');
  await expect(page.getByRole('button', { name: 'Apply look Crisp mono' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete look Crisp mono' }).click();
  await expect(page.getByRole('button', { name: 'Apply look Crisp mono' })).toHaveCount(0);
});

test('volume automation: keyframed fade-up is saved and exported', async ({ page }, info) => {
  await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
  // silence the video's own sound
  await page.getByRole('button', { name: 'Mute track' }).first().click();
  const audio = page.getByRole('button', { name: /^audio clip/ });
  await audio.click();
  await seek(page, 0);
  await page.getByRole('button', { name: 'Add volume keyframe' }).click();
  await setRangeValue(page, 'Volume here', 0);
  await seek(page, 3);
  await setRangeValue(page, 'Volume here', 1);
  await waitSaved(page);
  const p = await savedProject(page);
  const keys = clipsOf(p, 'audio')[0].volumeKeys;
  expect(keys).toHaveLength(2);
  expect(keys[0]).toMatchObject({ t: 0, v: 0 });
  expect(keys[1].t).toBeCloseTo(3, 1);
  expect(keys[1].v).toBe(1);
  await expect(page.getByText('2 keyframes (linear)')).toBeVisible();
  if (FF) {
    const out = await exportVideo(page, info, 'vol.mp4', { preset: /720p/ });
    const early = rms(out, 0.05, 0.5), late = rms(out, 3.5, 5.5);
    expect(late).toBeGreaterThan(0.02);
    expect(early).toBeLessThan(late * 0.25);
  }
});
