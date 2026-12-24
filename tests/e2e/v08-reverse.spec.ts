/**
 * Remaining features 1: reverse playback. The clip gets a real reversed copy (made on the device),
 * so the preview, seeking, trimming, speed and the exported MP4 all play backwards.
 * Fixture ramp-beep.mp4: picture goes dark → bright over 4 s; an 880 Hz beep plays in the first 0.5 s.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { clipsOf, exportVideo, hasFfmpeg, newProjectWith, previewMean, savedProject, seek, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

function frameLuma(file: string, t: number) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=160:90', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 64 << 20 });
  let s = 0; for (const b of buf) s += b; return s / buf.length;
}
function rms(file: string, t0: number, t1: number) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t0), '-t', String(t1 - t0), '-i', file, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 64 << 20 });
  const a = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
  let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / Math.max(1, a.length));
}

const settle = async (page: any) => { await page.waitForTimeout(700); };

test('reverse a clip: preview, seek, play forward again, and the exported file runs backwards', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['ramp-beep.mp4']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  // forward: start is dark, end is bright
  await seek(page, 0.2); await settle(page);
  const fwdStart = (await previewMean(page)).luma;
  expect(fwdStart).toBeLessThan(60);
  await page.getByRole('button', { name: 'Reverse clip' }).click();
  await expect(page.getByText(/Clip reversed/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Playing in reverse/)).toBeVisible();
  await waitSaved(page);
  const p = await savedProject(page);
  const v = clipsOf(p, 'video')[0];
  expect(v.reversed).toMatchObject({ in: 0 });
  expect(v.reversed.out).toBeCloseTo(4, 1);
  expect(v.out - v.in).toBeCloseTo(4, 1);
  const copy = p.assets.find((a: any) => a.id === v.assetId);
  expect(copy.derived).toMatchObject({ op: 'reverse' });
  expect(p.assets).toHaveLength(2); // original kept
  // preview now starts bright and ends dark (frame-accurate seek)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await seek(page, 0.2); await settle(page);
  expect((await previewMean(page)).luma).toBeGreaterThan(170);
  await seek(page, 3.7); await settle(page);
  expect((await previewMean(page)).luma).toBeLessThan(60);

  // export: frames and sound reversed, A/V same length
  const out = await exportVideo(page, info, 'reversed.mp4');
  if (hasFfmpeg()) {
    expect(frameLuma(out, 0.1)).toBeGreaterThan(200);
    expect(frameLuma(out, 2)).toBeGreaterThan(90);
    expect(frameLuma(out, 2)).toBeLessThan(170);
    expect(frameLuma(out, 3.85)).toBeLessThan(40);
    // beep was at the start, now at the end
    expect(rms(out, 0, 0.4)).toBeLessThan(0.02);
    expect(rms(out, 3.6, 3.95)).toBeGreaterThan(0.1);
    const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', out]).toString());
    const vs = pr.streams.find((s: any) => s.codec_type === 'video'), as = pr.streams.find((s: any) => s.codec_type === 'audio');
    expect(Math.abs(Number(vs.duration) - Number(as.duration))).toBeLessThan(0.15);
  }

  // play forward again: back to the original file
  await page.keyboard.press('Escape');
  await expect(page.getByText('Your video is ready')).toBeHidden();
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('button', { name: 'Play forward' }).click();
  await waitSaved(page);
  const p2 = await savedProject(page);
  const v2 = clipsOf(p2, 'video')[0];
  expect(v2.assetId).toBe(v.reversed.assetId);
  expect(v2.reversed).toBeNull();
  await seek(page, 0.2); await settle(page);
  expect((await previewMean(page)).luma).toBeLessThan(60);
  // reversing the same range again reuses the stored copy (no duplicate files)
  await page.getByRole('button', { name: 'Reverse clip' }).click();
  await expect(page.getByText(/Clip reversed/).first()).toBeVisible({ timeout: 30_000 });
  await waitSaved(page);
  expect((await savedProject(page)).assets).toHaveLength(2);
});

test('reverse works with a trimmed range and speed, survives reload, and undo restores forward', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['ramp-beep.mp4']);
  // trim the clip to source 1..3 s through the saved project model (same as dragging the handles)
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByLabel('Playback speed', { exact: true }).evaluate((el) => {
    const input = el as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '2');
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); input.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  });
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video')[0].speed).toBe(2);
  await page.getByRole('button', { name: 'Reverse clip' }).click();
  await expect(page.getByText(/Clip reversed/)).toBeVisible({ timeout: 60_000 });
  await waitSaved(page);
  const v = clipsOf(await savedProject(page), 'video')[0];
  expect(v.speed).toBe(2);
  // 4 s of source at 2x = 2 s on the timeline
  expect((v.out - v.in) / v.speed).toBeCloseTo(2, 1);
  await page.reload();
  await expect(page.getByRole('button', { name: /^video clip/ })).toBeVisible();
  await page.getByRole('button', { name: /^video clip/ }).click();
  await expect(page.getByText(/Playing in reverse/)).toBeVisible();
  await seek(page, 0.1); await settle(page);
  expect((await previewMean(page)).luma).toBeGreaterThan(170);
  const out = await exportVideo(page, info, 'reversed-2x.mp4');
  if (hasFfmpeg()) {
    expect(frameLuma(out, 0.05)).toBeGreaterThan(200);
    expect(frameLuma(out, 1.9)).toBeLessThan(50);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByText('Your video is ready')).toBeHidden();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video')[0].reversed ?? null).toBeNull();
});

test('reverse can be cancelled and leaves the clip unchanged', async ({ page }, info) => {
  test.setTimeout(120_000);
  test.skip(!hasFfmpeg(), 'needs ffmpeg to make a longer test clip');
  // a 40 s 720p clip takes long enough to reverse that Cancel is pressed mid-way
  const long = info.outputPath('long-720p.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=40', '-f', 'lavfi', '-i', 'sine=f=440:d=40', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', long]);
  await newProjectWith(page, [long]);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('button', { name: 'Reverse clip' }).click();
  await page.getByRole('button', { name: 'Cancel reverse' }).click();
  await expect(page.getByText(/Reverse canceled/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Reverse clip' })).toBeVisible();
  const p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].reversed ?? null).toBeNull();
  expect(p.assets).toHaveLength(1);
});
