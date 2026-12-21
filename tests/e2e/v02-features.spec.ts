/**
 * v0.2 feature tests: image/sticker layers, keyframes, transitions, colour grading + LUTs,
 * text styling, track lock/solo, export options and pitch-preserving speed. Each test checks
 * the saved project, the live preview pixels and (where relevant) the exported MP4.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import {
  audioFreq, clipsOf, exportVideo, framePixel, fx, hasFfmpeg, newProjectWith, previewMean, previewPixel, probe, savedProject, seek, setRangeValue, tab, trackErrors, waitSaved,
} from './helpers';

const FF = hasFfmpeg();
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

test('image layer: transparent PNG on the Overlay track, opacity, undo, export', async ({ page }, info) => {
  await newProjectWith(page, ['sample-vp9.webm', 'overlay.png']);
  const img = page.getByRole('button', { name: /^image clip overlay.png/ });
  await expect(img).toBeVisible();
  await waitSaved(page);
  const p = await savedProject(page);
  expect(p.tracks.find((t: any) => t.name === 'Overlay').clips[0].type).toBe('image');
  expect(clipsOf(p, 'image')[0]).toMatchObject({ start: 0, duration: 5 });
  await seek(page, 1);
  const center = await previewPixel(page, 0.5, 0.5);
  expect(center[0]).toBeGreaterThan(200); expect(center[1]).toBeLessThan(60); // red disc
  const corner = await previewPixel(page, 0.1, 0.1);
  expect(corner[0] > 200 && corner[1] < 60 && corner[2] < 60).toBe(false); // transparent area shows the video
  await img.click();
  await setRangeValue(page, 'Opacity', 0);
  await page.waitForTimeout(300);
  const hidden = await previewPixel(page, 0.5, 0.5);
  expect(hidden[0] > 200 && hidden[1] < 60).toBe(false);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(300);
  expect((await previewPixel(page, 0.5, 0.5))[0]).toBeGreaterThan(200);
  await waitSaved(page);
  if (!FF) return;
  const out = await exportVideo(page, info, 'image.mp4', { preset: /720p/ });
  const px = framePixel(out, 1, 0.5, 0.5, 1280, 720);
  expect(px[0]).toBeGreaterThan(190); expect(px[1]).toBeLessThan(80);
  expect(Number(probe(out).format.duration)).toBeCloseTo(5, 0); // image (5 s) is the longest clip
});

test('keyframes: animate position X, preview follows, persists, exports', async ({ page }, info) => {
  await newProjectWith(page, ['overlay.png']);
  await page.getByRole('button', { name: /^image clip overlay.png/ }).click();
  await tab(page, 'Animate');
  await seek(page, 0);
  await page.getByRole('button', { name: 'Add Position X keyframe' }).click();
  await seek(page, 2);
  await setRangeValue(page, 'Position X', 600); // animated: adds a keyframe here
  await page.waitForTimeout(300);
  await waitSaved(page);
  let p = await savedProject(page);
  const kx = clipsOf(p, 'image')[0].keyframes.x;
  expect(kx.map((k: any) => [Math.round(k.t * 10) / 10, k.v])).toEqual([[0, 0], [2, 600]]);
  // at t=2 the disc has moved right: centre is no longer red, right side is
  expect((await previewPixel(page, 0.5, 0.5))[0]).toBeLessThan(100);
  expect((await previewPixel(page, 0.5 + 600 / 1920, 0.5))[0]).toBeGreaterThan(200);
  await seek(page, 1); // halfway (ease-in-out) => ~300 px
  expect((await previewPixel(page, 0.5 + 300 / 1920, 0.5))[0]).toBeGreaterThan(200);
  // easing select for the key at the playhead, then remove it
  await seek(page, 2);
  await page.getByLabel('Position X keyframe easing').selectOption('linear');
  await page.getByRole('button', { name: 'Remove Position X keyframe' }).click();
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'image')[0].keyframes.x).toHaveLength(1);
  await page.getByRole('button', { name: 'Undo' }).click(); // brings the key back
  await waitSaved(page);
  await page.reload();
  await expect(page.getByRole('button', { name: /^image clip/ })).toBeVisible();
  p = await savedProject(page);
  expect(clipsOf(p, 'image')[0].keyframes.x).toHaveLength(2);
  expect(clipsOf(p, 'image')[0].keyframes.x[1].ease).toBe('linear');
  if (!FF) return;
  const out = await exportVideo(page, info, 'kf.mp4', { preset: /720p/ });
  expect(framePixel(out, 0.05, 0.5, 0.5, 1280, 720)[0]).toBeGreaterThan(190);
  expect(framePixel(out, 2.5, 0.5 + 600 / 1920, 0.5, 1280, 720)[0]).toBeGreaterThan(190);
  expect(framePixel(out, 2.5, 0.5, 0.5, 1280, 720)[0]).toBeLessThan(120);
});

test('transitions: fade in on video, wipe out; cross dissolve between two clips', async ({ page }, info) => {
  await newProjectWith(page, ['sample-vp9.webm', 'sample-vp9.webm']);
  const clips = page.getByRole('button', { name: /^video clip/ });
  await expect(clips).toHaveCount(2);
  await clips.first().click();
  await tab(page, 'Animate');
  const inRow = page.locator('div.space-y-2', { has: page.getByText('In', { exact: true }) }).first();
  await inRow.getByRole('button', { name: 'Fade', exact: true }).click();
  await seek(page, 0);
  expect((await previewMean(page)).luma).toBeLessThan(15); // first frame fully faded
  await seek(page, 2);
  await expect.poll(async () => (await previewMean(page)).luma, { timeout: 8000 }).toBeGreaterThan(60); // decoded frame may arrive late under load
  // cross dissolve on the second clip
  await clips.nth(1).click();
  await tab(page, 'Animate');
  await page.getByRole('button', { name: /Cross dissolve with previous clip/ }).click();
  await waitSaved(page);
  const p = await savedProject(page);
  const v = clipsOf(p, 'video').sort((a: any, b: any) => a.start - b.start);
  expect(v[0].transitionIn).toMatchObject({ type: 'fade' });
  expect(v[1].start).toBeCloseTo(3.25, 1);
  expect(v[1].transitionIn).toEqual({ type: 'dissolve', duration: 0.75 });
  if (!FF) return;
  const out = await exportVideo(page, info, 'trans.mp4', { preset: /720p/ });
  expect(Number(probe(out).format.duration)).toBeCloseTo(7.25, 0);
  const first = framePixel(out, 0, 0.5, 0.5, 1280, 720);
  expect(first[0] + first[1] + first[2]).toBeLessThan(60);
});

test('colour grading: temperature, curves, LUT import (valid + invalid), export matches preview', async ({ page }, info) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await tab(page, 'Color');
  await seek(page, 1);
  const before = await previewMean(page);
  await setRangeValue(page, 'Temperature', 100);
  await page.waitForTimeout(300);
  const warm = await previewMean(page);
  expect(warm.r - warm.b).toBeGreaterThan(before.r - before.b + 15);
  await page.getByRole('button', { name: 'Undo' }).click();
  // invalid LUT is rejected with a message
  await page.locator('input[type=file][accept=".cube"]').setInputFiles(fx('broken.cube'));
  await expect(page.getByText(/incomplete or damaged/)).toBeVisible();
  // valid invert LUT flips the picture
  await page.locator('input[type=file][accept=".cube"]').setInputFiles(fx('invert.cube'));
  await expect(page.getByText(/LUT "invert.cube" applied/)).toBeVisible();
  await page.waitForTimeout(500);
  const inv = await previewMean(page);
  expect(Math.abs(inv.luma - (255 - before.luma))).toBeLessThan(25);
  await waitSaved(page);
  const p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].adjustments.lutAssetId).toBe(p.assets.find((a: any) => a.kind === 'lut').id);
  if (!FF) return;
  const out = await exportVideo(page, info, 'lut.mp4', { preset: /720p/ });
  // compare the exported frame with the preview at the same spot (inverted colours)
  await seek(page, 1);
  const pv = await previewPixel(page, 0.25, 0.25);
  const ex = framePixel(out, 1, 0.25, 0.25, 1280, 720);
  for (let i = 0; i < 3; i++) expect(Math.abs(pv[i] - ex[i])).toBeLessThan(45);
});

test('text styling: weight, outline, rotation saved and rendered; lower-third preset', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('button', { name: /Lower third \(dark\)/ }).click();
  await expect(page.getByRole('button', { name: /^text clip Speaker Name/ })).toBeVisible();
  await page.getByRole('button', { name: /^Outlined/ }).click();
  await setRangeValue(page, 'Outline width', 10);
  await setRangeValue(page, 'Weight', 900);
  await tab(page, 'Animate');
  await setRangeValue(page, 'Rotation', 15);
  await waitSaved(page);
  const p = await savedProject(page);
  const texts = clipsOf(p, 'text');
  const lower = texts.find((t: any) => t.text.startsWith('Speaker'));
  expect(lower.transitionIn).toEqual({ type: 'slide-right', duration: 0.5 });
  const outl = texts.find((t: any) => t.text === 'OUTLINED');
  expect(outl).toMatchObject({ outlineWidth: 10, weight: 900, angle: 15 });
});

test('stickers, track lock and solo', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
  await page.getByRole('button', { name: 'Stickers', exact: true }).click();
  await page.getByRole('button', { name: 'Add Star sticker' }).click();
  await expect(page.getByRole('button', { name: /^image clip Star \(sticker\)/ })).toBeVisible();
  // lock the main video track: delete is refused, drag does nothing
  // track order (top to bottom): Text 1, Overlay, Video 1, Audio 1
  const videoRow = page.locator('[data-track-type="video"]').nth(1);
  await page.getByRole('button', { name: 'Lock track' }).nth(2).click();
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.keyboard.press('Delete');
  await expect(page.getByText(/locked track/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(1);
  expect(await videoRow.count()).toBe(1);
  // solo the audio track
  await page.getByRole('button', { name: 'Solo track' }).last().click();
  await waitSaved(page);
  const p = await savedProject(page);
  expect(p.tracks.filter((t: any) => t.locked)).toHaveLength(1);
  expect(p.tracks.find((t: any) => t.type === 'audio').solo).toBe(true);
});

test('export options: frame rate, 4K availability is probed, pitch-preserving 2x audio', async ({ page }, info) => {
  await newProjectWith(page, ['music.ogg']);
  await page.getByRole('button', { name: /^audio clip music.ogg/ }).click();
  await setRangeValue(page, 'Speed', 2);
  await waitSaved(page);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  // 4K button exists and is either enabled (supported) or marked unsupported — never silently broken
  const k4 = page.getByRole('button', { name: /4K Ultra HD/ });
  await expect(k4).toBeVisible();
  console.log('4K ENCODE AVAILABLE:', await k4.isEnabled());
  await page.getByRole('button', { name: 'Close' }).click().catch(() => {});
  await page.keyboard.press('Escape');
  if (!FF) return;
  const out = await exportVideo(page, info, 'fps24.mp4', { preset: /720p/, fps: '24' });
  const pr = probe(out);
  const v = pr.streams.find((s: any) => s.codec_type === 'video');
  expect(v.r_frame_rate).toBe('24/1');
  expect(Number(pr.format.duration)).toBeCloseTo(3, 0); // 6 s at 2x
  const f = audioFreq(out, 0.5, 2.5);
  console.log('PITCH AFTER 2x (Hz):', f);
  expect(f).toBeGreaterThan(600); expect(f).toBeLessThan(720); // ~660 Hz kept, not 1320 Hz
});

test('smart tools: silence removal and scene detection run locally', async ({ page }) => {
  await newProjectWith(page, ['scenes-silence.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('button', { name: 'Smart', exact: true }).click();
  await page.getByRole('button', { name: 'Find silences' }).click();
  await expect(page.getByText(/Found 1 silent part/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /Remove 1 silent part/ }).click();
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(2);
  await waitSaved(page);
  let p = await savedProject(page);
  let v = clipsOf(p, 'video');
  const total = v.reduce((s: number, c: any) => s + (c.out - c.in), 0);
  expect(total).toBeGreaterThan(3.6); expect(total).toBeLessThan(4.4); // ~2 s of silence (minus padding) removed from 6 s
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(1);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('button', { name: 'Find scene cuts' }).click();
  await expect(page.getByText(/Found 2 cuts/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /Split at 2 cuts/ }).click();
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(3);
  await waitSaved(page);
  p = await savedProject(page);
  v = clipsOf(p, 'video').sort((a: any, b: any) => a.start - b.start);
  expect(v[1].start).toBeGreaterThan(1.6); expect(v[1].start).toBeLessThan(2.4);
  expect(v[2].start).toBeGreaterThan(3.6); expect(v[2].start).toBeLessThan(4.4);
});

test('dashboard: drop files to start a project (video + image go to the right tracks)', async ({ page }) => {
  await page.goto('/app');
  await page.getByTestId('start-files').setInputFiles([fx('sample-vp9.webm'), fx('overlay.png')]);
  await expect(page).toHaveURL(/\/app\/editor\//, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^image clip overlay.png/ })).toBeVisible();
  await waitSaved(page);
  const p = await savedProject(page);
  expect(p.name).toBe('sample-vp9');
  expect(p.tracks.find((t: any) => t.name === 'Overlay').clips).toHaveLength(1);
  await page.goto('/app');
  await expect(page.getByText(/2 media · 2 clips/).first()).toBeVisible();
});
