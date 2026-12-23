/**
 * Phase 7 caption studio: karaoke word highlight (preview + export pixels), caption animation,
 * split / merge / add at playhead, speaker labels, SRT round trip.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { exportVideo, hasFfmpeg, newProjectWith, probe, savedProject, seek, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

const SRT = `1\n00:00:00,500 --> 00:00:03,500\nHELLO WORLD FROM APNI\n\n2\n00:00:04,000 --> 00:00:05,500\nsecond cue here\n`;
const subs = (p: any) => p.tracks.find((t: any) => t.role === 'subtitles').clips.sort((a: any, b: any) => a.start - b.start);
const isYellow = (r: number, g: number, b: number) => r > 200 && g > 170 && b < 90;

async function yellowInPreview(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas[aria-label="Video preview"]') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, Math.floor(c.height * 0.65), c.width, Math.floor(c.height * 0.3)).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 170 && d[i + 2] < 90) n++;
    return n;
  });
}
function yellowInFrame(file: string, t: number, w: number, h: number) {
  const y0 = Math.floor(h * 0.65), hh = Math.floor(h * 0.3);
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `crop=${w}:${hh}:0:${y0}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 64 * 1024 * 1024 });
  let n = 0;
  for (let i = 0; i < buf.length; i += 3) if (isYellow(buf[i], buf[i + 1], buf[i + 2])) n++;
  return n;
}

test('karaoke highlight fills words over time in preview and export', async ({ page }, info) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['sample-vp9.webm']);
  // hide the colourful video so only caption pixels can be yellow
  await page.getByText('Video 1', { exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Hide track' }).click();
  await page.getByRole('button', { name: 'Subtitles', exact: true }).click();
  await page.getByTestId('srt-input').setInputFiles({ name: 'k.srt', mimeType: 'text/plain', buffer: Buffer.from(SRT) });
  await expect(page.getByLabel('Subtitle 1 text')).toHaveValue('HELLO WORLD FROM APNI');
  await page.getByRole('button', { name: 'Subtitle style Karaoke' }).click();
  await expect(page.getByLabel('Word highlight')).toHaveValue('karaoke');
  await waitSaved(page);
  expect(subs(await savedProject(page))[0].highlight).toEqual({ mode: 'karaoke', color: '#ffd400' });

  // 0.1 s into the cue only the first word ("HELLO") is lit; near the end all four words are
  await seek(page, 0.6);
  await expect.poll(() => yellowInPreview(page), { timeout: 8000 }).toBeGreaterThan(100);
  const early = await yellowInPreview(page);
  await seek(page, 3.3);
  await expect.poll(() => yellowInPreview(page), { timeout: 8000 }).toBeGreaterThan(early * 2.5);

  if (!hasFfmpeg()) return;
  const out = await exportVideo(page, info, 'karaoke.mp4');
  const s = probe(out).streams.find((x: any) => x.codec_type === 'video');
  const e = yellowInFrame(out, 0.6, s.width, s.height), l = yellowInFrame(out, 3.3, s.width, s.height);
  expect(e).toBeGreaterThan(100);
  expect(l).toBeGreaterThan(e * 2.5);
});

test('cue editing: split, merge, add at playhead, speaker label, animation', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: 'Subtitles', exact: true }).click();
  await page.getByTestId('srt-input').setInputFiles({ name: 'k.srt', mimeType: 'text/plain', buffer: Buffer.from(SRT) });
  await expect(page.getByLabel('Subtitle 2 text')).toBeVisible();

  await seek(page, 2);
  await page.getByRole('button', { name: 'Split subtitle 1 at playhead' }).click();
  await waitSaved(page);
  let s = subs(await savedProject(page));
  expect(s).toHaveLength(3);
  expect(s[0].text).toBe('HELLO WORLD');
  expect(s[1].start).toBeCloseTo(2, 1);

  await page.getByRole('button', { name: 'Merge subtitle 1 with next' }).click();
  await waitSaved(page);
  s = subs(await savedProject(page));
  expect(s).toHaveLength(2);
  expect(s[0].text).toBe('HELLO WORLD FROM APNI');

  await seek(page, 3.7);
  await page.getByRole('button', { name: 'Add subtitle at playhead' }).click();
  await waitSaved(page);
  s = subs(await savedProject(page));
  expect(s).toHaveLength(3);
  expect(s[1].start).toBeCloseTo(3.7, 1);
  expect(s[1].start + s[1].duration).toBeLessThanOrEqual(4.0001);

  await page.getByLabel('Subtitle 1 speaker').fill('Fabiha');
  await page.getByLabel('Subtitle 1 speaker').press('Enter');
  await page.getByLabel('Caption animation').selectOption('pop');
  await waitSaved(page);
  s = subs(await savedProject(page));
  expect(s[0].text).toBe('Fabiha: HELLO WORLD FROM APNI');
  expect(s.every((c: any) => c.animation === 'pop')).toBe(true);

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export \.srt/ }).click()]);
  const text = await (await dl.createReadStream()).toArray().then((b) => Buffer.concat(b as Buffer[]).toString());
  expect(text).toContain('Fabiha: HELLO WORLD FROM APNI');
  expect(text).toContain('00:00:03,700 --> ');
});
