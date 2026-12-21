/**
 * v0.3/v0.4 editing: multi-select (Shift-click, Ctrl+A) with group move / duplicate / delete,
 * snapping toggle with guide, overlap handling on drop, track reordering (draw order), preview
 * transport (frame step, safe zones), shortcuts dialog and drop-to-import on an empty preview.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page, type Locator } from '@playwright/test';
import { clipsOf, fx, newProjectWith, previewPixel, savedProject, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

async function drag(page: Page, el: Locator, dx: number, opts: { dy?: number } = {}) {
  const b = (await el.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + (opts.dy ?? 0) / 2, { steps: 5 });
  await page.mouse.move(x + dx, y + (opts.dy ?? 0), { steps: 5 });
  await page.mouse.up();
}

test('multi-select: shift-click, group move, duplicate, delete, select all, undo', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
  const v = page.getByRole('button', { name: /^video clip/ });
  const a = page.getByRole('button', { name: /^audio clip/ });
  await v.click();
  await a.click({ modifiers: ['Shift'] });
  await expect(page.getByText('2 selected')).toBeVisible();
  await drag(page, a, 120); // 2 s at 60 px/s, both clips move
  await waitSaved(page);
  let p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].start).toBeCloseTo(2, 0);
  expect(clipsOf(p, 'audio')[0].start).toBeCloseTo(2, 0);
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].start).toBe(0);
  expect(clipsOf(p, 'audio')[0].start).toBe(0);
  // duplicate both, then delete both copies
  await page.keyboard.press('Control+d');
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'video')).toHaveLength(2);
  expect(clipsOf(p, 'audio')).toHaveLength(2);
  await expect(page.getByText('2 selected')).toBeVisible(); // the copies are selected
  await page.keyboard.press('Delete');
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'video')).toHaveLength(1);
  expect(clipsOf(p, 'audio')).toHaveLength(1);
  // select all + delete, one undo brings everything back
  await page.keyboard.press('Control+a');
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.keyboard.press('Delete');
  await waitSaved(page);
  expect(p.tracks.flatMap((t: any) => t.clips).length).toBe(2);
  p = await savedProject(page);
  expect(p.tracks.flatMap((t: any) => t.clips).length).toBe(0);
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  p = await savedProject(page);
  expect(p.tracks.flatMap((t: any) => t.clips).length).toBe(2);
  // shift-click toggles off
  await v.click();
  await a.click({ modifiers: ['Shift'] });
  await a.click({ modifiers: ['Shift'] });
  await expect(page.getByText('2 selected')).toHaveCount(0);
});

test('overlap handling on drop, track reorder changes draw order (saved)', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm', 'sample-h264.mp4']);
  // two clips on the main track: 0–4 and 4–… ; dragging the first onto the second pushes it to a free gap
  const clips = page.getByRole('button', { name: /^video clip/ });
  await expect(clips).toHaveCount(2);
  let p = await savedProject(page);
  const second = clipsOf(p, 'video')[1];
  await drag(page, clips.first(), 60 * (second.start + 0.5)); // heavy overlap
  await waitSaved(page);
  p = await savedProject(page);
  const vs = clipsOf(p, 'video').sort((x: any, y: any) => x.start - y.start);
  for (let i = 1; i < vs.length; i++) {
    const prevEnd = vs[i - 1].start + (vs[i - 1].out - vs[i - 1].in) / vs[i - 1].speed;
    expect(vs[i].start).toBeGreaterThanOrEqual(prevEnd - 0.01);
  }
  await page.keyboard.press('Control+z');
  await waitSaved(page);

  // track reorder: add an image (Overlay track above Video 1), then move Video 1 above Overlay
  await page.getByRole('button', { name: 'Advanced' }).click();
  await page.getByRole('button', { name: 'Media', exact: true }).click();
  await page.locator('input[type=file][accept*="image"]').first().setInputFiles(fx('overlay.png'));
  await expect(page.getByRole('button', { name: /^image clip/ })).toBeVisible();
  await page.keyboard.press('Home');
  await page.waitForTimeout(400);
  const before = await previewPixel(page, 0.5, 0.5); // red disc on top
  expect(before[0]).toBeGreaterThan(200);
  const names = async () => (await savedProject(page)).tracks.map((t: any) => t.name);
  await waitSaved(page);
  const order0 = await names();
  const vi = order0.indexOf('Video 1');
  expect(order0[vi - 1]).toBe('Overlay');
  const videoRow = page.locator('[data-track-id]').nth(vi).locator('xpath=..');
  await videoRow.hover();
  await videoRow.getByRole('button', { name: 'Move track up' }).click();
  await waitSaved(page);
  const order1 = await names();
  expect(order1.indexOf('Video 1')).toBe(vi - 1);
  await page.reload();
  await expect(page.getByRole('button', { name: /^image clip/ })).toBeVisible();
  expect((await names()).indexOf('Video 1')).toBe(vi - 1);
});

test('snapping toggle: snaps to 0 when on, free when off', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  const one = page.getByRole('button', { name: /^video clip/ });
  let p: any;
  // snapping on: a drag that ends 5 px away from 0 snaps to 0; off: it does not
  await expect(page.getByRole('button', { name: 'Snapping' })).toHaveAttribute('aria-pressed', 'true');
  await drag(page, one, 120);
  await drag(page, one, -115);
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'video').sort((x: any, y: any) => x.start - y.start)[0].start).toBe(0);
  await page.getByRole('button', { name: 'Snapping' }).click();
  await expect(page.getByRole('button', { name: 'Snapping' })).toHaveAttribute('aria-pressed', 'false');
  await drag(page, one, 120);
  await drag(page, one, -115);
  await waitSaved(page);
  p = await savedProject(page);
  const first = clipsOf(p, 'video').sort((x: any, y: any) => x.start - y.start)[0];
  expect(first.start).toBeGreaterThan(0.03);

});

test('preview transport: frame step, go to end, safe zones, shortcuts dialog', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  const time = page.locator('.font-mono.text-xs.tabular-nums').first();
  await page.getByRole('button', { name: 'Next frame' }).click();
  await page.getByRole('button', { name: 'Next frame' }).click();
  await expect(time).toContainText('00:00:02'); // 2 frames (mm:ss:ff)
  await page.getByRole('button', { name: 'Previous frame' }).click();
  await expect(time).toContainText('00:00:01');
  await page.getByRole('button', { name: 'Go to end' }).click();
  await expect(time).toContainText('00:04:00');
  await page.getByRole('button', { name: 'Go to start' }).click();
  await expect(time).toContainText('00:00:00');
  await page.getByRole('button', { name: 'Safe zones' }).click();
  await expect(page.getByRole('button', { name: 'Safe zones' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift+?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});

test('empty project: import from the preview drop area', async ({ page }) => {
  await page.goto('/app/new');
  await page.getByRole('button', { name: 'Create & open editor' }).click();
  await expect(page.getByText('Drop video, audio or images here')).toBeVisible();
  await page.locator('input[type=file][accept*="video"]').last().setInputFiles(fx('sample-vp9.webm'));
  await expect(page.getByRole('button', { name: /^video clip/ })).toBeVisible();
  await expect(page.getByText('Drop video, audio or images here')).toHaveCount(0);
});
