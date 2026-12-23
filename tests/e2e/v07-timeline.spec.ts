/**
 * Phase 2 timeline: ripple editing (trim + delete), clip groups, track rename and track menu,
 * edit-point navigation and shortcuts — each checked in the saved project and with undo.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page, type Locator } from '@playwright/test';
import { clipsOf, newProjectWith, savedProject, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

async function dragFrom(page: Page, x: number, y: number, dx: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y, { steps: 5 });
  await page.mouse.move(x + dx, y, { steps: 5 });
  await page.mouse.up();
}
const mid = async (el: Locator) => { const b = (await el.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
const videoClips = (p: any) => clipsOf(p, 'video').sort((a: any, b: any) => a.start - b.start);

async function splitAt2s(page: Page) {
  await page.getByRole('button', { name: /^video clip/ }).first().click();
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('s');
  await waitSaved(page);
}

test('ripple editing: end trim pulls the next clip, ripple delete closes the gap, undo restores', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.keyboard.press('n'); // snapping off for exact drags
  await splitAt2s(page);
  let p = await savedProject(page);
  const [c1, c2] = videoClips(p);
  expect(c2.start).toBeCloseTo(2, 1);
  const d2 = c2.out - c2.in;

  await page.getByRole('button', { name: 'Ripple editing (R)' }).click();
  await expect(page.getByRole('button', { name: 'Ripple editing (R)' })).toHaveAttribute('aria-pressed', 'true');
  const first = page.getByRole('button', { name: /^video clip/ }).first();
  const { b } = await mid(first);
  await dragFrom(page, b.x + b.width - 3, b.y + b.height / 2, -60); // 1 s shorter at 60 px/s
  await waitSaved(page);
  p = await savedProject(page);
  const [r1, r2] = videoClips(p);
  expect(r1.out - r1.in).toBeCloseTo(c1.out - c1.in - 1, 0);
  expect(r2.start).toBeCloseTo(r1.start + (r1.out - r1.in), 2); // no gap
  expect(r2.out - r2.in).toBeCloseTo(d2, 3); // the next clip keeps its length

  await page.keyboard.press('Control+z');
  await waitSaved(page);
  p = await savedProject(page);
  expect(videoClips(p)[1].start).toBeCloseTo(2, 1);

  // ripple delete with the toolbar while ripple mode is on
  await page.getByRole('button', { name: /^video clip/ }).first().click();
  await page.getByRole('button', { name: 'Ripple delete (Del)' }).click();
  await waitSaved(page);
  p = await savedProject(page);
  expect(videoClips(p)).toHaveLength(1);
  expect(videoClips(p)[0].start).toBe(0);
});

test('clip groups: group, select and move together, ungroup', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
  await page.keyboard.press('n');
  const v = page.getByRole('button', { name: /^video clip/ });
  const a = page.getByRole('button', { name: /^audio clip/ });
  await v.click();
  await a.click({ modifiers: ['Shift'] });
  await page.keyboard.press('Control+g');
  await waitSaved(page);
  let p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].groupId).toBeTruthy();
  expect(clipsOf(p, 'video')[0].groupId).toBe(clipsOf(p, 'audio')[0].groupId);

  await page.keyboard.press('Escape');
  await v.click(); // one click selects the whole group
  await expect(a).toHaveAttribute('aria-pressed', 'true');
  const m = await mid(v);
  await dragFrom(page, m.x, m.y, 120); // 2 s
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].start).toBeCloseTo(2, 0);
  expect(clipsOf(p, 'audio')[0].start).toBeCloseTo(2, 0);
  const fps = p.settings.fps;
  const s0 = clipsOf(p, 'video')[0].start;
  expect(Math.abs(s0 * fps - Math.round(s0 * fps))).toBeLessThan(1e-6); // lands on a frame

  await page.getByRole('button', { name: 'Ungroup (Ctrl+Shift+G)' }).click();
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].groupId).toBeUndefined();
  await page.keyboard.press('Escape');
  await v.click();
  await expect(a).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+z'); // undo ungroup
  await waitSaved(page);
  p = await savedProject(page);
  expect(clipsOf(p, 'audio')[0].groupId).toBeTruthy();
});

test('tracks: rename by double-click, track menu lock/hide, edit-point navigation', async ({ page }) => {
  await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
  await page.getByText('Video 1', { exact: true }).dblclick();
  const input = page.getByRole('textbox', { name: 'Track name' });
  await input.fill('Main camera');
  await input.press('Enter');
  await waitSaved(page);
  let p = await savedProject(page);
  expect(p.tracks.find((t: any) => t.type === 'video').name).toBe('Main camera');
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  p = await savedProject(page);
  expect(p.tracks.find((t: any) => t.type === 'video').name).toBe('Video 1');

  // track menu from its options button and from right-click
  await page.getByRole('button', { name: 'Track options: Audio 1' }).click();
  await page.getByRole('menuitem', { name: 'Lock track' }).click();
  await page.getByText('Video 1', { exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Hide track' }).click();
  await waitSaved(page);
  p = await savedProject(page);
  expect(p.tracks.find((t: any) => t.type === 'audio').locked).toBe(true);
  expect(p.tracks.find((t: any) => t.type === 'video').hidden).toBe(true);
  await page.getByText('Video 1', { exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename track' }).click();
  await page.getByRole('textbox', { name: 'Track name' }).fill('B-roll');
  await page.keyboard.press('Enter');
  await expect(page.getByText('B-roll', { exact: true })).toBeVisible();

  // ↓ jumps to the next edit point (end of the shorter clip), End to the project end
  const time = page.getByLabel('Current time');
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('Home');
  await expect(time).toHaveText(/^00:00(:00|\.0+)?/);
  const before = await time.innerText();
  await page.keyboard.press('ArrowDown');
  await expect(time).not.toHaveText(before);
  const afterDown = await time.innerText();
  await page.keyboard.press('End');
  await expect(time).not.toHaveText(afterDown);
  await page.keyboard.press('ArrowUp');
  await expect(time).toHaveText(afterDown);
});
