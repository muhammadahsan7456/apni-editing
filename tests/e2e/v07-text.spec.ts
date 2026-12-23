/**
 * Phase 9 text & graphics: font upload (preview + export use it), letter/line spacing, shapes.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { clipsOf, exportVideo, fx, hasFfmpeg, newProjectWith, previewPixel, probe, savedProject, seek, setRangeValue, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

/** Horizontal extent (fraction of width) of bright pixels in the middle band of the preview. */
async function textWidth(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas[aria-label="Video preview"]') as HTMLCanvasElement;
    const y0 = Math.floor(c.height * 0.4), h = Math.floor(c.height * 0.2);
    const d = c.getContext('2d')!.getImageData(0, y0, c.width, h).data;
    let min = c.width, max = -1;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200) { const x = (i / 4) % c.width; if (x < min) min = x; if (x > max) max = x; }
    return max < 0 ? 0 : (max - min) / c.width;
  });
}
function frameTextWidth(file: string, t: number, w: number, h: number) {
  const y0 = Math.floor(h * 0.4), hh = Math.floor(h * 0.2);
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `crop=${w}:${hh}:0:${y0}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 64 * 1024 * 1024 });
  let min = w, max = -1;
  for (let i = 0; i < buf.length; i++) if (buf[i] > 200) { const x = i % w; if (x < min) min = x; if (x > max) max = x; }
  return max < 0 ? 0 : (max - min) / w;
}

async function textOnBlack(page: Page) {
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByText('Video 1', { exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Hide track' }).click();
  await page.getByRole('navigation', { name: 'Editor tools' }).getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('button', { name: /^Clean title/ }).click();
  await page.getByLabel('Text', { exact: true }).fill('iiiiiiiiii');
  await page.getByLabel('Text', { exact: true }).blur();
  await seek(page, 1);
}

test('uploaded font is used by preview and export; letter and line spacing work', async ({ page }, info) => {
  test.setTimeout(240_000);
  await textOnBlack(page);
  await expect.poll(() => textWidth(page), { timeout: 8000 }).toBeGreaterThan(0.02);
  const w0 = await textWidth(page);

  await page.getByTestId('font-input').setInputFiles(fx('DejaVuSansMono.ttf'));
  await expect(page.getByLabel('Font')).toHaveValue('DejaVuSansMono');
  await expect.poll(() => textWidth(page), { timeout: 8000 }).toBeGreaterThan(w0 * 1.6); // monospace "i" is much wider
  const w1 = await textWidth(page);

  await setRangeValue(page, 'Letter spacing', 20);
  await expect.poll(() => textWidth(page), { timeout: 8000 }).toBeGreaterThan(w1 * 1.3);
  await setRangeValue(page, 'Line spacing', 2);
  await waitSaved(page);
  const p = await savedProject(page);
  const t = clipsOf(p, 'text')[0];
  expect(t).toMatchObject({ fontFamily: 'DejaVuSansMono', letterSpacing: 20, lineHeight: 2 });
  expect(p.assets.find((a: any) => a.kind === 'font')).toMatchObject({ fontFamily: 'DejaVuSansMono' });

  if (!hasFfmpeg()) return;
  await setRangeValue(page, 'Letter spacing', 0);
  const mono = await exportVideo(page, info, 'font-mono.mp4');
  await page.keyboard.press('Escape');
  await page.getByLabel('Font').selectOption('Segoe UI');
  await waitSaved(page);
  const plain = await exportVideo(page, info, 'font-plain.mp4');
  const s = probe(mono).streams.find((x: any) => x.codec_type === 'video');
  expect(frameTextWidth(mono, 1, s.width, s.height)).toBeGreaterThan(frameTextWidth(plain, 1, s.width, s.height) * 1.6);
});

test('shapes are added as image overlays in the chosen colour', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('navigation', { name: 'Editor tools' }).getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByLabel('Shape colour').evaluate((el: HTMLInputElement) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(el, '#00ff00'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.getByRole('button', { name: 'Add Rectangle' }).click();
  await expect(page.getByText('Rectangle added at the playhead')).toBeVisible();
  await waitSaved(page);
  const p = await savedProject(page);
  const img = clipsOf(p, 'image')[0];
  expect(img).toBeTruthy();
  expect(p.assets.find((a: any) => a.id === img.assetId).name).toBe('Rectangle (shape)');
  await seek(page, 0.5);
  await expect.poll(async () => { const [r, g, b] = await previewPixel(page, 0.5, 0.5); return g > 200 && r < 60 && b < 60; }, { timeout: 8000 }).toBe(true);
});
