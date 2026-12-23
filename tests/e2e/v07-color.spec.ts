/**
 * Phase 5 colour workspace: whites/blacks, vibrance, colour wheels (keyboard), HSL bands and the
 * before/after split preview. GPU path in Chromium, CPU path in Firefox; export checked with ffmpeg.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { clipsOf, exportVideo, fx, hasFfmpeg, newProjectWith, savedProject, seek, setRangeValue, tab, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
let warnings: string[] = [];
test.beforeEach(({ page }) => {
  errors = trackErrors(page);
  warnings = [];
  page.on('console', (m) => { if (m.type() === 'warning' && m.text().includes('colour grading unavailable')) warnings.push(m.text()); });
});
test.afterEach(() => { expect(errors).toEqual([]); });

/** Mean RGB of the left and right halves of the preview canvas. */
async function halves(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas[aria-label="Video preview"]') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, Math.floor(c.height * 0.15), c.width, Math.floor(c.height * 0.7)).data;
    const w = c.width; const acc = [[0, 0, 0, 0], [0, 0, 0, 0]];
    for (let i = 0; i < d.length; i += 16) { const x = (i / 4) % w; const h = x < w / 2 - 4 ? 0 : x > w / 2 + 4 ? 1 : -1; if (h < 0) continue; acc[h][0] += d[i]; acc[h][1] += d[i + 1]; acc[h][2] += d[i + 2]; acc[h][3]++; }
    return acc.map(([r, g, b, n]) => ({ r: r / n, g: g / n, b: b / n, luma: (0.2126 * r + 0.7152 * g + 0.0722 * b) / n }));
  });
}
const whole = async (page: Page) => { const [a, b] = await halves(page); return { r: (a.r + b.r) / 2, b: (a.b + b.b) / 2, luma: (a.luma + b.luma) / 2 }; };
function frameLuma(file: string, t: number) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=32:18', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  return buf.reduce((a, b) => a + b, 0) / buf.length;
}

test('colour workspace: whites, wheels, HSL, before/after, export', async ({ page, browserName }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await tab(page, 'Color');
  await seek(page, 1);
  const base = await whole(page);
  const [b0] = await halves(page);

  // the test pattern is fully saturated bars, so lift the blacks (0 → visible) and pull the whites
  await setRangeValue(page, 'Blacks', 100);
  await setRangeValue(page, 'Whites', 50);
  await expect.poll(async () => (await whole(page)).luma, { timeout: 8000 }).toBeGreaterThan(base.luma + 6);
  const [g0, g1] = await halves(page);
  expect(g0.luma).toBeGreaterThan(b0.luma + 6);

  // before/after: the left half shows the untouched original, the right half stays graded
  await page.getByRole('button', { name: 'Before / after' }).click();
  await expect.poll(async () => Math.abs((await halves(page))[0].luma - b0.luma), { timeout: 8000 }).toBeLessThan(3);
  expect(Math.abs((await halves(page))[1].luma - g1.luma)).toBeLessThan(3);
  await page.getByRole('button', { name: 'Before / after' }).click();
  await expect.poll(async () => Math.abs((await halves(page))[0].luma - g0.luma), { timeout: 8000 }).toBeLessThan(3);

  // shadows wheel towards red with the keyboard
  const wheel = page.getByRole('slider', { name: 'Shadows colour wheel' });
  await wheel.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+ArrowUp');
  await expect(wheel).toHaveAttribute('aria-valuenow', '100');
  await expect.poll(async () => { const m = await whole(page); return m.r - m.b; }, { timeout: 8000 }).toBeGreaterThan(base.r - base.b + 3);

  // HSL: pick a band and change it
  await page.getByRole('group', { name: 'Colour band' }).getByRole('button', { name: 'Blue' }).click();
  await setRangeValue(page, 'Blue saturation', -100);
  await waitSaved(page);
  const a = clipsOf(await savedProject(page), 'video')[0].adjustments;
  expect([a.blacks, a.whites]).toEqual([100, 50]);
  expect(a.wheels.shadows).toEqual([0, 100]);
  expect(a.hsl.s[4]).toBe(-100);
  if (browserName === 'chromium') expect(warnings).toEqual([]); // the GPU shader compiled

  if (!hasFfmpeg()) return;
  const out = await exportVideo(page, info, 'colour.mp4');
  expect(frameLuma(out, 1)).toBeGreaterThan(frameLuma(fx('sample-vp9.webm'), 1) + 6);
});
