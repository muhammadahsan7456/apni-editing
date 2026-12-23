/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, type Page, type TestInfo } from '@playwright/test';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const fx = (f: string) => path.resolve('tests/fixtures', f);

export async function savedProject(page: Page) {
  const id = page.url().split('/').pop();
  return page.evaluate((pid) => new Promise<any>((resolve, reject) => {
    const req = indexedDB.open('apni-editing');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('projects', 'readonly');
      const g = tx.objectStore('projects').get(pid as string);
      g.onsuccess = () => { resolve(g.result); req.result.close(); };
    };
  }), id);
}
export const waitSaved = (page: Page) => expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 10_000 });
export const clipsOf = (p: any, type: string) => p.tracks.flatMap((t: any) => t.clips).filter((c: any) => c.type === type);

export async function newProjectWith(page: Page, files: string[], aspect = '16:9') {
  await page.goto('/app/new');
  await page.getByRole('button', { name: new RegExp(aspect) }).click();
  await page.locator('input[type=file]').setInputFiles(files.map(fx));
  await page.getByRole('button', { name: 'Create & open editor' }).click();
  await expect(page).toHaveURL(/\/app\/editor\//, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: /^(video|image|audio) clip/ }).first()).toBeVisible();
}

/** RGB of the preview canvas at a fractional position. */
export async function previewPixel(page: Page, fx0: number, fy0: number) {
  return page.evaluate(([x, y]) => {
    const c = document.querySelector('canvas[aria-label="Video preview"]') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data;
    return [d[0], d[1], d[2]];
  }, [fx0, fy0]);
}

export async function previewMean(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas[aria-label="Video preview"]') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let r = 0, g = 0, b = 0; const n = d.length / 16;
    for (let i = 0; i < d.length; i += 16) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    return { r: r / n, g: g / n, b: b / n, luma: (0.2126 * r + 0.7152 * g + 0.0722 * b) / n };
  });
}

export async function setRange(page: Page, label: string, steps: number) {
  const r = page.getByLabel(label, { exact: true });
  await r.focus();
  const key = steps > 0 ? 'ArrowRight' : 'ArrowLeft';
  for (let i = 0; i < Math.abs(steps); i++) await page.keyboard.press(key);
}

/** Set a range input to an exact value (React-compatible). */
export async function setRangeValue(page: Page, label: string, value: number) {
  await page.getByLabel(label, { exact: true }).evaluate((el, v) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, String(v));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  }, value);
}

export async function tab(page: Page, name: string) {
  await page.getByRole('tab', { name, exact: true }).click();
}

/** Move the playhead with the keyboard: Home, then whole seconds (Shift+→) and frames (→). */
export async function seek(page: Page, seconds: number, fps = 30) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Home');
  const whole = Math.floor(seconds);
  for (let i = 0; i < whole; i++) await page.keyboard.press('Shift+ArrowRight');
  for (let i = 0; i < Math.round((seconds - whole) * fps); i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
}

/** Export with the dialog and return the saved file path (or null when ffprobe is missing). */
export async function exportVideo(page: Page, info: TestInfo, name: string, opts: { preset?: RegExp; fps?: string } = {}) {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  if (opts.preset) await page.getByRole('button', { name: opts.preset }).click();
  if (opts.fps) {
    await page.getByText('Advanced settings').click();
    await page.getByLabel('Frame rate').selectOption(opts.fps);
  }
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 170_000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: /Download MP4/ }).click()]);
  const out = info.outputPath(name);
  await dl.saveAs(out);
  return out;
}

export function hasFfmpeg() {
  try { execFileSync('ffprobe', ['-version']); return true; } catch { return false; }
}

export function probe(file: string) {
  return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString());
}

/** RGB of an exported frame at time t and fractional position. */
export function framePixel(file: string, t: number, x: number, y: number, w: number, h: number) {
  const px = Math.floor(w * x), py = Math.floor(h * y);
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `crop=2:2:${px}:${py}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return [buf[0], buf[1], buf[2]];
}

/** Dominant frequency (zero crossings) of the exported audio between t0 and t1. */
export function audioFreq(file: string, t0: number, t1: number) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t0), '-t', String(t1 - t0), '-i', file, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-']);
  const a = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
  let z = 0;
  for (let i = 1; i < a.length; i++) if (a[i - 1] < 0 && a[i] >= 0) z++;
  return z / (a.length / 48000);
}

export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    errors.push(text);
    // print the real error behind React Router's boundary message so failures are diagnosable
    if (text.includes('JSHandle')) void Promise.all(m.args().map((a) => a.evaluate((v: any) => (v && v.stack) || String(v)).catch(() => '?'))).then((a) => console.log('[console.error]', a.join(' | ').slice(0, 2000)));
  });
  return errors;
}
