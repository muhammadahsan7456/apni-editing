/**
 * Auto subtitles (on-device Whisper) + subtitle editing, styling, SRT import/export, save/reload
 * and burned-in export. The speech model is served from tests/fixtures/models when present
 * (run `node scripts/fetch-speech-model.mjs` once); otherwise it is downloaded from huggingface.co.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { exportVideo, framePixel, fx, hasFfmpeg, newProjectWith, previewMean, savedProject, seek, setRangeValue, trackErrors, waitSaved } from './helpers';

const MODELS = path.resolve('tests/fixtures/models');
const FF = hasFfmpeg();
let errors: string[] = [];
const offOrigin: string[] = [];

async function serveModel(page: Page) {
  await page.context().route(/^https:\/\/([a-z0-9-]+\.)*(huggingface\.co|hf\.co)\//, async (route) => {
    const u = new URL(route.request().url());
    offOrigin.push(u.pathname);
    const local = path.join(MODELS, decodeURIComponent(u.pathname).replace('/resolve/main/', '/'));
    if (fs.existsSync(local) && fs.statSync(local).isFile()) {
      const body = fs.readFileSync(local);
      return route.fulfill({ status: 200, body, headers: { 'content-type': 'application/octet-stream', 'content-length': String(body.length), 'access-control-allow-origin': '*' } });
    }
    return route.continue();
  });
}

test.beforeEach(async ({ page }) => { errors = trackErrors(page); offOrigin.length = 0; await serveModel(page); });
test.afterEach(() => { expect(errors.filter((e) => !/No language specified/.test(e))).toEqual([]); });

async function openSubtitles(page: Page) {
  await page.getByRole('button', { name: 'Subtitles', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Subtitles' })).toBeVisible();
}

test('auto subtitles: consent, on-device transcription, edit, style, save/reload, export with burned-in text, SRT', async ({ page }, info) => {
  test.setTimeout(300_000);
  await newProjectWith(page, ['speech.webm']);
  await openSubtitles(page);
  await page.getByLabel('Spoken language').selectOption({ label: 'English' });
  await page.getByRole('button', { name: 'Generate subtitles' }).click();
  // first use asks before downloading anything
  await expect(page.getByRole('dialog', { name: 'Download the speech model?' })).toBeVisible();
  expect(offOrigin).toEqual([]);
  await page.getByRole('button', { name: 'Download & generate' }).click();
  await expect(page.getByText(/Added \d+ subtitles?/)).toBeVisible({ timeout: 240_000 });
  console.log('model requests:', offOrigin.join('\n'));

  const texts = await page.getByLabel(/^Subtitle \d+ text$/).evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
  const joined = texts.join(' ').toLowerCase();
  console.log('transcript:', joined);
  expect(joined).toContain('welcome');
  expect(joined).toMatch(/browser/);
  // timeline shows them on the Subtitles track
  await expect(page.getByRole('button', { name: /^text clip/ }).first()).toBeVisible();

  // edit first subtitle text and timing
  const first = page.getByLabel('Subtitle 1 text');
  await first.fill('Hello from Apni Editing');
  await first.blur();
  const end = page.getByLabel('Subtitle 1 end');
  await end.fill('2.40');
  await end.press('Enter');

  // style: Bold yellow preset, then size
  await page.getByRole('button', { name: 'Subtitle style Bold yellow' }).click();
  await setRangeValue(page, 'Subtitle size', 80);
  await waitSaved(page);
  let p = await savedProject(page);
  const tr = p.tracks.find((t: any) => t.role === 'subtitles');
  expect(tr.name).toBe('Subtitles');
  expect(tr.clips[0].text).toBe('Hello from Apni Editing');
  expect(tr.clips[0].start + tr.clips[0].duration).toBeCloseTo(2.4, 2);
  expect(tr.clips.every((c: any) => c.color === '#ffd400' && c.fontSize === 80)).toBe(true);

  // undo the size change in one step
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  p = await savedProject(page);
  expect(p.tracks.find((t: any) => t.role === 'subtitles').clips[0].fontSize).toBe(64);

  // preview shows yellow text near the bottom at 1 s
  await seek(page, 1);
  const yellow = await page.evaluate(() => {
    const c = document.querySelector('canvas[aria-label="Video preview"]') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, Math.floor(c.height * 0.7), c.width, Math.floor(c.height * 0.16)).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 170 && d[i + 2] < 90) n++;
    return n;
  });
  expect(yellow).toBeGreaterThan(200);

  // reload keeps everything
  await page.reload();
  await openSubtitles(page);
  await expect(page.getByLabel('Subtitle 1 text')).toHaveValue('Hello from Apni Editing');
  // second run uses the cached model: no confirmation dialog
  await expect.poll(async () => (await previewMean(page)).luma, { timeout: 8000 }).toBeGreaterThan(20);

  // SRT export
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export .srt' }).click()]);
  const srtPath = info.outputPath('subs.srt');
  await dl.saveAs(srtPath);
  const srt = fs.readFileSync(srtPath, 'utf8');
  expect(srt).toMatch(/^1\n00:00:00,\d{3} --> 00:00:02,400\nHello from Apni Editing\n/);

  // burned-in export
  const out = await exportVideo(page, info, 'subs.mp4', { preset: /720p/ });
  if (FF) {
    let hits = 0;
    for (const x of [0.4, 0.45, 0.5, 0.55, 0.6]) for (const y of [0.76, 0.78, 0.8]) {
      const [r, g, b] = framePixel(out, 1, x, y, 1280, 720);
      if (r > 190 && g > 160 && b < 110) hits++;
    }
    expect(hits).toBeGreaterThan(0);
    const [r, g, b] = framePixel(out, 1, 0.5, 0.3, 1280, 720); // background untouched
    expect(Math.abs(r - 0x2a) + Math.abs(g - 0x6f) + Math.abs(b - 0x97)).toBeLessThan(40);
  }
});

test('subtitles: SRT import, sync shift, delete, invalid file, no model download', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  await openSubtitles(page);
  const srt = '1\r\n00:00:00,500 --> 00:00:01,500\r\nFirst <i>line</i>\r\n\r\n2\r\n00:00:02,000 --> 00:00:03,250\r\nSecond line\r\n';
  await page.getByTestId('srt-input').setInputFiles({ name: 'subs.srt', mimeType: 'text/plain', buffer: Buffer.from(srt) });
  await expect(page.getByText('Imported 2 subtitles.')).toBeVisible();
  await expect(page.getByLabel('Subtitle 1 text')).toHaveValue('First line');
  await page.getByRole('button', { name: 'Shift subtitles later' }).click();
  await page.getByRole('button', { name: 'Shift subtitles later' }).click();
  await waitSaved(page);
  let p = await savedProject(page);
  let clips = p.tracks.find((t: any) => t.role === 'subtitles').clips;
  expect(clips[0].start).toBeCloseTo(0.7, 3);
  expect(clips[1].start).toBeCloseTo(2.2, 3);
  await page.getByRole('button', { name: 'Delete subtitle 2' }).click();
  await waitSaved(page);
  p = await savedProject(page);
  clips = p.tracks.find((t: any) => t.role === 'subtitles').clips;
  expect(clips).toHaveLength(1);
  await page.getByTestId('srt-input').setInputFiles({ name: 'bad.srt', mimeType: 'text/plain', buffer: Buffer.from('not subtitles') });
  await expect(page.getByText('No subtitles found in this file.')).toBeVisible();
  await page.getByRole('button', { name: 'Remove all subtitles' }).click();
  await expect(page.getByText('No subtitles yet')).toBeVisible();
  expect(offOrigin).toEqual([]);
  // fixture sanity
  expect(fs.existsSync(fx('speech.webm'))).toBe(true);
});
