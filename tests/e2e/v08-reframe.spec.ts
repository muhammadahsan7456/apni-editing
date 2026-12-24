/**
 * Remaining feature 3: subject-tracking smart reframe.
 * Fixture moving-box.mp4: 1280x720, grey background, a red 200px box moving left to right (centre y = middle).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { clipsOf, exportVideo, framePixel, hasFfmpeg, newProjectWith, previewPixel, probe, savedProject, seek, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

const isRed = (p: number[]) => p[0] > 170 && p[1] < 110 && p[2] < 110;
const settle = async (page: any) => { await page.waitForTimeout(700); };

test('track the subject into 9:16: the preview and the exported file both keep it in the middle', async ({ page }, info) => {
  test.setTimeout(300_000);
  await newProjectWith(page, ['moving-box.mp4']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  // before: the box starts on the left, so the middle of the frame is grey
  await seek(page, 0.3); await settle(page);
  expect(isRed(await previewPixel(page, 0.5, 0.5))).toBe(false);

  await page.getByRole('button', { name: '9:16', exact: true }).click();
  await page.getByRole('button', { name: 'Track subject and reframe' }).click();
  await expect(page.getByText(/Subject tracked/)).toBeVisible({ timeout: 60_000 });
  await waitSaved(page);
  const p = await savedProject(page);
  expect(p.settings).toMatchObject({ width: 1080, height: 1920 });
  const v = clipsOf(p, 'video')[0];
  expect(v.reframe).toMatchObject({ enabled: true, w: 1080, h: 1920 });
  expect(v.reframe.samples.length).toBeGreaterThan(10);
  expect(v.keyframes.x.length).toBeGreaterThan(5);
  expect(v.keyframes.x[0].v).toBeGreaterThan(v.keyframes.x[v.keyframes.x.length - 1].v + 200); // picture slides left as the subject moves right
  expect(v.transform.scale).toBeGreaterThan(3);

  for (const t of [0.5, 2, 3.4]) {
    await seek(page, t); await settle(page);
    expect(isRed(await previewPixel(page, 0.5, 0.5)), `preview at ${t}s`).toBe(true);
  }

  // manual adjustment moves the frame (zoom up keeps the subject; a big shift pushes it off centre)
  await page.getByLabel('Move frame left ↔ right', { exact: true }).evaluate((el) => {
    const input = el as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '0.4');
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); input.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  });
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video')[0].reframe.shiftX).toBeCloseTo(0.4, 2);
  await seek(page, 2); await settle(page);
  expect(isRed(await previewPixel(page, 0.5, 0.5))).toBe(false);
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  await seek(page, 2); await settle(page);
  expect(isRed(await previewPixel(page, 0.5, 0.5))).toBe(true);

  // export matches the preview
  const out = await exportVideo(page, info, 'reframed.mp4');
  if (hasFfmpeg()) {
    const pr = probe(out);
    const vs = pr.streams.find((s: any) => s.codec_type === 'video');
    expect(vs.height).toBeGreaterThan(vs.width);
    for (const t of [0.5, 2, 3.4]) expect(isRed(framePixel(out, t, 0.5, 0.5, vs.width, vs.height)), `export at ${t}s`).toBe(true);
  }

  // removing the reframe puts the normal fit back; reload keeps the settings
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('button', { name: 'Remove reframe' }).click();
  await waitSaved(page);
  const v2 = clipsOf(await savedProject(page), 'video')[0];
  expect(v2.reframe).toBeNull();
  expect(v2.transform.scale).toBe(1);
  expect(v2.keyframes.x).toBeUndefined();
});

test('reframe to 1:1 and 4:5, cancel leaves the clip unchanged, rotated clips are refused', async ({ page }) => {
  test.setTimeout(240_000);
  await newProjectWith(page, ['moving-box.mp4']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  // cancel straight away: nothing changes
  await page.getByRole('button', { name: 'Track subject and reframe' }).click();
  await page.getByRole('button', { name: 'Cancel tracking' }).click();
  await expect(page.getByText(/Smart reframe canceled/)).toBeVisible();
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video')[0].reframe ?? null).toBeNull();
  // 1:1 then 4:5: the framing follows the project shape
  await page.getByRole('button', { name: '1:1', exact: true }).click();
  await page.getByRole('button', { name: 'Track subject and reframe' }).click();
  await expect(page.getByText(/Subject tracked/)).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: '4:5', exact: true }).click();
  await waitSaved(page);
  const p = await savedProject(page);
  expect(p.settings).toMatchObject({ width: 1080, height: 1350 });
  expect(clipsOf(p, 'video')[0].reframe).toMatchObject({ w: 1080, h: 1350 });
  await seek(page, 2); await settle(page);
  expect(isRed(await previewPixel(page, 0.5, 0.5))).toBe(true);
  await page.getByRole('button', { name: 'Rotate right' }).click();
  await expect(page.getByText(/rotation to 0 first/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Track subject/ })).toBeDisabled();
});
