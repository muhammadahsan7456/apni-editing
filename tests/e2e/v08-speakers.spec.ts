/**
 * Remaining feature 5: speaker labels (local heuristic). Fixture two-voices.webm is synthetic: voice A (110 Hz)
 * speaks 0–3 s and 6.8–9.8 s, voice B (240 Hz) 3.4–6.4 s and 10.2–13.2 s.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { exportVideo, hasFfmpeg, newProjectWith, probe, savedProject, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

const SRT = `1\n00:00:00,300 --> 00:00:02,800\nhello from the first voice\n\n2\n00:00:03,600 --> 00:00:06,200\nand a second voice answers\n\n3\n00:00:07,000 --> 00:00:09,600\nthe first voice again\n\n4\n00:00:10,400 --> 00:00:13,000\nsecond voice again\n`;
const subs = (p: any) => p.tracks.find((t: any) => t.role === 'subtitles').clips.sort((a: any, b: any) => a.start - b.start).map((c: any) => c.text);

async function open(page: Page) {
  await newProjectWith(page, ['two-voices.webm']);
  await page.getByRole('button', { name: 'Subtitles', exact: true }).click();
  await page.getByTestId('srt-input').setInputFiles({ name: 'v.srt', mimeType: 'text/plain', buffer: Buffer.from(SRT) });
  await expect(page.getByLabel('Subtitle 4 text')).toBeVisible();
}

test('detects two voices, labels cues, renames a speaker everywhere, exports SRT and video', async ({ page }, info) => {
  test.setTimeout(300_000);
  await open(page);
  const card = page.getByTestId('speakers');
  await expect(card.getByText(/Heuristic/)).toBeVisible();
  await expect(card.getByText(/No model download and nothing leaves this device/)).toBeVisible();
  await card.getByRole('button', { name: 'Detect speakers' }).click();
  await expect(card.getByRole('status').filter({ hasText: /2 speakers found across 4 subtitles/ })).toBeVisible({ timeout: 60_000 });
  await waitSaved(page);
  let t = subs(await savedProject(page));
  expect(t.map((x: string) => x.split(':')[0])).toEqual(['Speaker 1', 'Speaker 2', 'Speaker 1', 'Speaker 2']);
  expect(t[0]).toBe('Speaker 1: hello from the first voice');

  // rename applies to every cue of that speaker
  const r = card.getByLabel('Rename speaker Speaker 1');
  await r.fill('Fabiha');
  await r.press('Enter');
  await expect(card.getByLabel('Rename speaker Fabiha')).toBeVisible();
  await waitSaved(page);
  t = subs(await savedProject(page));
  expect(t.map((x: string) => x.split(':')[0])).toEqual(['Fabiha', 'Speaker 2', 'Fabiha', 'Speaker 2']);

  // manual correction of one cue
  const f = page.getByLabel('Subtitle 2 speaker');
  await f.fill('Fabiha');
  await f.press('Enter');
  await waitSaved(page);
  expect(subs(await savedProject(page))[1].startsWith('Fabiha: ')).toBe(true);

  // SRT export carries the names
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export .srt' }).click();
  const srt = readFileSync(await (await dl).path(), 'utf8');
  expect(srt).toContain('Fabiha: hello from the first voice');
  expect(srt).toContain('Speaker 2: second voice again');

  // exported video is valid and as long as the source
  if (hasFfmpeg()) {
    const out = await exportVideo(page, info, 'speakers.mp4');
    expect(Math.abs(parseFloat(probe(out).format.duration) - 13.2)).toBeLessThan(0.7);
  }
});

test('forcing one speaker labels everything Speaker 1; remove labels keeps the text; undo restores', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page);
  const card = page.getByTestId('speakers');
  await card.getByLabel('Number of speakers').selectOption('1');
  await card.getByRole('button', { name: 'Detect speakers' }).click();
  await expect(card.getByRole('status').filter({ hasText: /1 speaker found/ })).toBeVisible({ timeout: 60_000 });
  await waitSaved(page);
  expect(subs(await savedProject(page)).every((x: string) => x.startsWith('Speaker 1: '))).toBe(true);
  await card.getByRole('button', { name: 'Remove all speaker labels' }).click();
  await waitSaved(page);
  expect(subs(await savedProject(page))[1]).toBe('and a second voice answers');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  expect(subs(await savedProject(page))[1]).toBe('Speaker 1: and a second voice answers');
});

test('without subtitles the speakers card asks for subtitles first', async ({ page }) => {
  await newProjectWith(page, ['two-voices.webm']);
  await page.getByRole('button', { name: 'Subtitles', exact: true }).click();
  await expect(page.getByTestId('speakers').getByText('Generate or import subtitles first.')).toBeVisible();
  await expect(page.getByTestId('speakers').getByRole('button', { name: 'Detect speakers' })).toHaveCount(0);
});
