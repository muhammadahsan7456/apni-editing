/**
 * Remaining features 2: AI background removal (MODNet, on device). The matte model is served from
 * tests/fixtures/models (node scripts/fetch-vision-models.mjs). Fixture person-portrait.mp4: a
 * public-domain NASA portrait (person in front of a blue backdrop and a flag), 3 s, 4:5.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { clipsOf, exportVideo, framePixel, hasFfmpeg, newProjectWith, previewPixel, savedProject, seek, trackErrors, waitSaved } from './helpers';

const MODELS = path.resolve('tests/fixtures/models');
let errors: string[] = [];
const modelRequests: string[] = [];

async function serveModels(page: Page) {
  await page.context().route(/^https:\/\/([a-z0-9-]+\.)*(huggingface\.co|hf\.co)\//, async (route) => {
    const u = new URL(route.request().url());
    modelRequests.push(u.pathname);
    const local = path.join(MODELS, decodeURIComponent(u.pathname).replace('/resolve/main/', '/'));
    if (fs.existsSync(local) && fs.statSync(local).isFile()) {
      const body = fs.readFileSync(local);
      return route.fulfill({ status: 200, body, headers: { 'content-type': 'application/octet-stream', 'content-length': String(body.length), 'access-control-allow-origin': '*' } });
    }

    return route.fulfill({ status: 404, body: "Not found", headers: { "access-control-allow-origin": "*" } });
  });
}

test.beforeEach(async ({ page }) => { errors = trackErrors(page); modelRequests.length = 0; await serveModels(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

const BACKDROP = [0.9, 0.12] as const; // blue backdrop, top right
const FACE = [0.5, 0.4] as const; // the person's face
const settle = (page: Page) => page.waitForTimeout(800);

async function removeBg(page: Page, firstTime = true) {
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('button', { name: 'Remove background', exact: true }).click();
  if (firstTime) {
    await expect(page.getByRole('dialog', { name: 'Download the background-removal model?' })).toBeVisible();
    await expect(page.getByText(/6\.6 MB/)).toBeVisible();
    await page.getByRole('button', { name: 'Download & remove background' }).click();
  }
  await expect(page.getByRole('status', { name: 'Background removal progress' })).toBeVisible();
  // fail fast with the app's own message if removal fails
  const ok = page.getByText(/Background removed\. Add a colour/);
  const bad = page.getByText(/Could not remove|can't|crashed|missing|Couldn't download/i);
  await expect(ok.or(bad).first()).toBeVisible({ timeout: 240_000 });
  if (await bad.count()) throw new Error(`Background removal failed: ${await bad.first().innerText()}`);
  await waitSaved(page);
}

function alphaAt(file: string, t: number, fx0: number, fy0: number) {
  const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]).toString());
  const v = pr.streams.find((s: any) => s.codec_type === 'video');
  const x = Math.floor(v.width * fx0), y = Math.floor(v.height * fy0);
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-c:v', 'libvpx-vp9', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `crop=2:2:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 20 });
  return buf[3];
}

test('remove the background: consent, progress, cut-out preview, transparent WebM, colour background in preview and MP4', async ({ page }, info) => {
  test.setTimeout(420_000);
  await newProjectWith(page, ['person-portrait.mp4'], '4:5');
  await seek(page, 1); await settle(page);
  const before = await previewPixel(page, ...BACKDROP);
  expect(before[2]).toBeGreaterThan(before[0] + 40); // blue backdrop visible
  await removeBg(page);
  expect(modelRequests.some((r) => r.includes('modnet'))).toBe(true);
  const p = await savedProject(page);
  const v = clipsOf(p, 'video')[0];
  expect(v.bgRemoval).toMatchObject({ enabled: true, in: 0 });
  const matte = p.assets.find((a: any) => a.id === v.bgRemoval.matteAssetId);
  expect(matte.derived.op).toBe('matte');
  // the matte is hidden from the media library
  await page.getByRole('button', { name: 'Media', exact: true }).click().catch(() => {});
  await expect(page.getByText('Background matte.mp4')).toHaveCount(0);

  // preview: backdrop now shows the project background (black), the face stays
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await seek(page, 1); await settle(page);
  const bg = await previewPixel(page, ...BACKDROP);
  expect(Math.max(...bg)).toBeLessThan(60);
  const face = await previewPixel(page, ...FACE);
  expect(face[0]).toBeGreaterThan(120); // skin tone kept
  expect(face[0]).toBeGreaterThan(face[2]);

  // transparent WebM export keeps the cut-out see-through
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: /720p HD/ }).click();
  await page.getByText('Advanced settings').click();
  await page.getByLabel('Transparent background').check();
  await page.getByRole('button', { name: 'Export WebM' }).click();
  await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 200_000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: /Download WebM/ }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.webm$/);
  const webm = info.outputPath('cutout.webm');
  await dl.saveAs(webm);
  if (hasFfmpeg()) {
    const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', webm]).toString());
    expect(pr.streams.find((s: any) => s.codec_type === 'video').codec_name).toBe('vp9');
    expect(alphaAt(webm, 1, ...BACKDROP)).toBeLessThan(40);
    expect(alphaAt(webm, 1, ...FACE)).toBeGreaterThan(215);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByText('Your video is ready')).toBeHidden();

  // replace with a green colour: preview and MP4 show green behind the person
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByLabel('Background colour').fill('#00ff00');
  await page.getByRole('button', { name: 'Add colour background' }).click();
  await expect(page.getByText(/Background added on a new track/)).toBeVisible();
  await waitSaved(page);
  const p2 = await savedProject(page);
  expect(p2.tracks.filter((t: any) => t.type === 'video')).toHaveLength(2);
  expect(p2.tracks.find((t: any) => t.name === 'Background').clips[0].type).toBe('image');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await seek(page, 1); await settle(page);
  const g = await previewPixel(page, ...BACKDROP);
  expect(g[1]).toBeGreaterThan(200); expect(g[0]).toBeLessThan(80); expect(g[2]).toBeLessThan(80);
  // the dialog remembers the transparent-WebM choice: switch it off for the MP4
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByText('Advanced settings').click();
  await page.getByLabel('Transparent background').uncheck();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Export MP4' })).toBeHidden();
  const mp4 = await exportVideo(page, info, 'green-bg.mp4', { preset: /720p HD/ });
  if (hasFfmpeg()) {
    const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', mp4]).toString());
    const vs = pr.streams.find((s: any) => s.codec_type === 'video');
    const eg = framePixel(mp4, 1, ...BACKDROP, vs.width, vs.height);
    expect(eg[1]).toBeGreaterThan(190); expect(eg[0]).toBeLessThan(90); expect(eg[2]).toBeLessThan(90);
    const ef = framePixel(mp4, 1, ...FACE, vs.width, vs.height);
    expect(ef[0]).toBeGreaterThan(120); expect(ef[0]).toBeGreaterThan(ef[2]);
  }
});

test('background removal: turn off, edge settings, survive reload, undo, cancel and remove', async ({ page }) => {
  test.setTimeout(300_000);
  await newProjectWith(page, ['person-portrait.mp4'], '4:5');
  // "Not now" downloads nothing
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('button', { name: 'Remove background', exact: true }).click();
  await page.getByRole('button', { name: 'Not now' }).click();
  expect(modelRequests.filter((r) => r.endsWith('.onnx'))).toHaveLength(0);
  await removeBg(page);
  await page.reload();
  await expect(page.getByRole('button', { name: /^video clip/ })).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await seek(page, 1); await settle(page);
  expect(Math.max(...(await previewPixel(page, ...BACKDROP)))).toBeLessThan(60);
  // switch off: the backdrop is back
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByLabel('Background removal on').uncheck();
  await waitSaved(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await seek(page, 1); await settle(page);
  { const px = await previewPixel(page, ...BACKDROP); expect(px[2]).toBeGreaterThan(px[0] + 40); }
  await page.keyboard.press('Control+z');
  await waitSaved(page);
  expect(clipsOf(await savedProject(page), 'video')[0].bgRemoval.enabled).toBe(true);
  // invert keeps the backdrop and removes the person
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByLabel('Invert background removal').check();
  await waitSaved(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await seek(page, 1); await settle(page);
  { const px = await previewPixel(page, ...BACKDROP); expect(px[2]).toBeGreaterThan(px[0] + 40); }
  expect(Math.max(...(await previewPixel(page, ...FACE)))).toBeLessThan(60);
  // cancel a second run: settings stay as they were
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.getByRole('button', { name: 'Remove background again' }).click();
  await page.getByRole('button', { name: 'Cancel background removal' }).click();
  await expect(page.getByText(/Background removal canceled/)).toBeVisible({ timeout: 20_000 });
  const p = await savedProject(page);
  expect(clipsOf(p, 'video')[0].bgRemoval.invert).toBe(true);
  // Remove deletes the matte and the setting
  await page.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await waitSaved(page);
  const p2 = await savedProject(page);
  expect(clipsOf(p2, 'video')[0].bgRemoval ?? null).toBeNull();
  expect(p2.assets.filter((a: any) => a.derived?.op === 'matte')).toHaveLength(0);
});
