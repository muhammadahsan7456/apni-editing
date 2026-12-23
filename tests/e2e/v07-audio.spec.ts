/**
 * Phase 6 audio studio: EQ presets/sliders, clean-up, ducking and detach audio — checked in the
 * saved project and in the exported audio (tone amplitudes measured with ffmpeg + Goertzel).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { audioFreq, clipsOf, exportVideo, hasFfmpeg, newProjectWith, savedProject, setRangeValue, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

/** Amplitude of frequency f in the exported audio between t0 and t1 (Goertzel). */
function tone(file: string, t0: number, t1: number, f: number) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t0), '-t', String(t1 - t0), '-i', file, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-']);
  const a = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
  const w = (2 * Math.PI * f) / 48000;
  let re = 0, im = 0;
  for (let i = 0; i < a.length; i++) { re += a[i] * Math.cos(w * i); im -= a[i] * Math.sin(w * i); }
  return (2 * Math.hypot(re, im)) / a.length;
}

test('ducking lowers music under the video sound; EQ and clean-up are saved', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']); // video tone 440 Hz (~4 s), music 660 Hz (6 s)
  await page.getByRole('button', { name: /^audio clip/ }).click();
  await setRangeValue(page, 'Duck under other audio', 12);
  await page.getByRole('group', { name: 'EQ presets' }).getByRole('button', { name: 'Voice boost' }).click();
  await page.getByRole('checkbox', { name: 'Reduce rumble and hiss' }).check();
  await waitSaved(page);
  const fx = clipsOf(await savedProject(page), 'audio')[0].audioFx;
  expect(fx).toEqual({ eq: { low: -4, mid: 3, high: 2 }, cleanup: true, duck: 12 });
  if (!hasFfmpeg()) return;
  const out = await exportVideo(page, info, 'ducking.mp4');
  const under = tone(out, 1, 2.5, 660), after = tone(out, 4.8, 5.8, 660);
  const ratio = under / after; // expect ≈ −12 dB (0.25)
  expect(ratio).toBeGreaterThan(0.15);
  expect(ratio).toBeLessThan(0.4);
  expect(tone(out, 1, 2.5, 440)).toBeGreaterThan(under); // the voice tone stays on top
});

test('EQ changes the exported level of a tone', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['music.ogg']); // 660 Hz
  await page.getByRole('button', { name: /^audio clip/ }).click();
  if (!hasFfmpeg()) return;
  const flat = await exportVideo(page, info, 'eq-flat.mp4');
  await page.keyboard.press('Escape');
  await setRangeValue(page, 'Mid (1 kHz)', -12);
  await waitSaved(page);
  const cut = await exportVideo(page, info, 'eq-cut.mp4');
  const r = tone(cut, 1, 3, 660) / tone(flat, 1, 3, 660);
  expect(r).toBeLessThan(0.75); // the 1 kHz bell (Q 1) reaches down to 660 Hz
  expect(r).toBeGreaterThan(0.2);
});

test('detach audio moves the sound to its own grouped clip and export keeps it', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Detach audio' }).click();
  await waitSaved(page);
  const p = await savedProject(page);
  const v = clipsOf(p, 'video')[0], a = clipsOf(p, 'audio')[0];
  expect(v.muted).toBe(true);
  expect(a).toMatchObject({ assetId: v.assetId, start: v.start, in: v.in, out: v.out });
  expect(a.groupId).toBe(v.groupId);
  await expect(page.getByRole('button', { name: /^audio clip/ })).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'audio')).toHaveLength(0);
  await page.keyboard.press('Control+Shift+z');
  await waitSaved(page);
  if (!hasFfmpeg()) return;
  const out = await exportVideo(page, info, 'detached.mp4');
  expect(Math.abs(audioFreq(out, 0.5, 2.5) - 440)).toBeLessThan(15);
});
