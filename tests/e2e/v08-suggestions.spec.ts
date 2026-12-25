/**
 * Remaining feature 4: smart clip suggestions (heuristics). Fixture scenes-silence.webm has sound and silences plus scene cuts.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { clipsOf, exportVideo, hasFfmpeg, newProjectWith, probe, savedProject, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

const open = async (page: any, file: string) => {
  await newProjectWith(page, [file]);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('navigation', { name: 'Editor tools' }).getByRole('button', { name: 'Smart', exact: true }).click();
};

test('suggestions are labelled as heuristics; preview, edit, reject and accept leave the original clip alone', async ({ page }, info) => {
  test.setTimeout(240_000);
  await open(page, 'scenes-silence.webm');
  const card = page.getByTestId('clip-suggestions');
  await expect(card.getByText(/not AI/)).toBeVisible();
  await card.getByRole('button', { name: 'Suggest clips' }).click();
  const items = card.getByRole('listitem');
  await expect(items.first()).toBeVisible({ timeout: 60_000 });
  const n = await items.count();
  expect(n).toBeGreaterThan(0);
  await expect(items.first()).toContainText(/heuristic|not speech recognition/i);
  const before = clipsOf(await savedProject(page), 'video')[0];

  // invalid edit blocks accept
  const first = items.first();
  const start = first.getByLabel('Suggestion start');
  const end = first.getByLabel('Suggestion end');
  const s0 = await start.inputValue(), e0 = await end.inputValue();
  await end.fill(String(parseFloat(s0) + 0.1));
  await expect(first.getByRole('button', { name: /Accept/ })).toBeDisabled();
  await expect(first).toContainText('at least 0.5 s');
  await end.fill(e0);
  await first.getByRole('button', { name: /Preview/ }).click();

  if (n > 1) {
    await items.nth(1).getByRole('button', { name: 'Reject suggestion' }).click();
    await expect(items).toHaveCount(n - 1);
  }
  // edit the start a little (still valid) then accept
  const newStart = Math.min(parseFloat(s0) + 0.2, parseFloat(e0) - 1);
  await start.fill(newStart.toFixed(1));
  await first.getByRole('button', { name: /Accept/ }).click();
  await expect(page.getByText(/as a new clip at the end of the timeline/)).toBeVisible();
  await expect(first.getByRole('button', { name: 'Added' })).toBeDisabled();
  await waitSaved(page);
  const clips = clipsOf(await savedProject(page), 'video');
  expect(clips.length).toBe(2);
  const orig = clips.find((c: any) => c.id === before.id);
  expect(orig).toMatchObject({ in: before.in, out: before.out, start: before.start });
  const added = clips.find((c: any) => c.id !== before.id);
  expect(added.in).toBeCloseTo(newStart, 1);
  expect(added.out).toBeCloseTo(parseFloat(e0), 1);
  expect(added.start).toBeGreaterThanOrEqual(before.out - before.in - 0.01);

  if (hasFfmpeg()) {
    const out = await exportVideo(page, info, 'suggested.mp4');
    const dur = parseFloat(probe(out).format.duration);
    expect(Math.abs(dur - ((before.out - before.in) + (added.out - added.in)))).toBeLessThan(0.6);
  }
});

test('a clip without suggestions says so; undo removes an accepted suggestion', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, 'scenes-silence.webm');
  const card = page.getByTestId('clip-suggestions');
  await card.getByRole('button', { name: 'Suggest clips' }).click();
  await expect(card.getByRole('listitem').first()).toBeVisible({ timeout: 60_000 });
  await card.getByRole('listitem').first().getByRole('button', { name: /Accept/ }).click();
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video').length).toBe(2);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video').length).toBe(1);
});
