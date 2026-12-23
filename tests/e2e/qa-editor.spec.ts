/**
 * v0.1.1 QA suite: exercises every editor feature through the real UI and verifies
 * the saved project state in IndexedDB and/or the rendered preview pixels.
 */
import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const fx = (f: string) => path.resolve('tests/fixtures', f);

/** Read the open project straight from IndexedDB (what autosave wrote). */
async function savedProject(page: Page) {
  const id = page.url().split('/').pop();
  return page.evaluate((pid) => new Promise<any>((resolve, reject) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const req = indexedDB.open('apni-editing');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('projects', 'readonly');
      const g = tx.objectStore('projects').get(pid as string);
      g.onsuccess = () => { resolve(g.result); req.result.close(); };
    };
  }), id);
}
const waitSaved = (page: Page) => expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 10_000 });
const videoClips = (page: Page) => page.getByRole('button', { name: /^video clip/ });
const clipsOf = (p: any, type: string) => p.tracks.filter((t: any) => t.type === type).flatMap((t: any) => t.clips); // eslint-disable-line @typescript-eslint/no-explicit-any

async function newProjectWith(page: Page, files: string[], aspect = '16:9') {
  await page.goto('/app/new');
  await page.getByRole('button', { name: new RegExp(aspect) }).click();
  await page.locator('input[type=file]').setInputFiles(files.map(fx));
  await page.getByRole('button', { name: 'Create & open editor' }).click();
  await expect(page).toHaveURL(/\/app\/editor\//, { timeout: 30_000 });
  await expect(videoClips(page).first()).toBeVisible();
}

/** Average luminance of the preview canvas. */
async function previewLuma(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas[aria-label="Video preview"]') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 16) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return s / (d.length / 16);
  });
}

async function setRange(page: Page, label: string, steps: number) {
  const r = page.getByLabel(label, { exact: true });
  await r.focus();
  const key = steps > 0 ? 'ArrowRight' : 'ArrowLeft';
  for (let i = 0; i < Math.abs(steps); i++) await page.keyboard.press(key);
}

test.describe('editor QA', () => {
  test.beforeEach(async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    (info as unknown as { _errors: string[] })._errors = errors;
  });
  test.afterEach(async ({}, info) => { // eslint-disable-line no-empty-pattern
    expect((info as unknown as { _errors: string[] })._errors).toEqual([]);
  });

  test('import validation: accepts video+audio, rejects fake and unsupported files', async ({ page }) => {
    await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
    const p = await savedProject(page);
    expect(p.assets.map((a: any) => [a.kind, a.hasAudio, Math.round(a.duration)])).toEqual([['video', true, 4], ['audio', true, 6]]); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(p.assets[0].thumbnail).toMatch(/^data:image\/jpeg/);
    expect(p.assets[1].waveform.length).toBe(400);
    await page.locator('input[type=file]').first().setInputFiles(fx('not-a-video.mp4'));
    await expect(page.getByText(/unrecognised or damaged file header/)).toBeVisible();
    await page.locator('input[type=file]').first().setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await expect(page.getByText(/not a supported format/)).toBeVisible();
  });

  test('preview playback advances time and draws frames', async ({ page }) => {
    await newProjectWith(page, ['sample-vp9.webm']);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const t = await page.locator('span.font-mono').first().textContent();
    expect(t).not.toBe('00:00:00');
    expect(await previewLuma(page)).toBeGreaterThan(30); // colour bars, not black
  });

  test('timeline: drag move, trim handles, split, duplicate, delete, reorder, zoom', async ({ page }) => {
    await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
    const clip = videoClips(page).first();
    // drag-move 2 s to the right (60 px/s default zoom)
    let box = (await clip.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 5 });
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await waitSaved(page);
    let p = await savedProject(page);
    expect(clipsOf(p, 'video')[0].start).toBeCloseTo(2, 0);
    // undo the move = one step
    await page.keyboard.press('Control+z');
    await waitSaved(page);
    p = await savedProject(page);
    expect(clipsOf(p, 'video')[0].start).toBe(0);
    // trim the right edge 1 s to the left
    box = (await clip.boundingBox())!;
    await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 33, box.y + box.height / 2, { steps: 4 });
    await page.mouse.move(box.x + box.width - 63, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await waitSaved(page);
    p = await savedProject(page);
    expect(clipsOf(p, 'video')[0].out).toBeCloseTo(3, 0);
    // trim the left edge 1 s to the right
    box = (await clip.boundingBox())!;
    await page.mouse.move(box.x + 3, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 63, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    await waitSaved(page);
    p = await savedProject(page);
    expect(clipsOf(p, 'video')[0].in).toBeCloseTo(1, 0);
    // duplicate + delete
    await clip.click();
    await page.keyboard.press('Control+d');
    await expect(videoClips(page)).toHaveCount(2);
    await page.keyboard.press('Delete');
    await expect(videoClips(page)).toHaveCount(1);
    await videoClips(page).first().click(); // delete clears the selection
    await page.keyboard.press('Control+d');
    await expect(videoClips(page)).toHaveCount(2);
    // reorder: select the 2nd clip and move it earlier
    await videoClips(page).nth(1).click();
    await page.getByRole('button', { name: 'Speed', exact: true }).waitFor({ state: 'detached' }).catch(() => {});
    await page.getByRole('button', { name: 'Effects', exact: true }).click();
    await page.getByRole('button', { name: '2x', exact: true }).click(); // make it distinguishable
    await page.getByRole('button', { name: 'Move earlier' }).click();
    await waitSaved(page);
    p = await savedProject(page);
    const v = clipsOf(p, 'video');
    expect(v[0].speed).toBe(2);
    // the pair is re-packed from the earlier start (1 s, left edge was trimmed): 2x clip first, then the 2 s clip
    expect(v[0].start).toBeCloseTo(1, 1);
    expect(v[1].start).toBeCloseTo(2, 1); // 2 s of source at 2x = 1 s
    // zoom
    const w1 = (await videoClips(page).nth(1).boundingBox())!.width;
    await page.getByRole('button', { name: 'Zoom in (+)' }).click();
    const w2 = (await videoClips(page).nth(1).boundingBox())!.width;
    expect(w2).toBeGreaterThan(w1 * 1.3);
  });

  test('transform, speed and colour controls change the preview and are saved', async ({ page }) => {
    await newProjectWith(page, ['sample-vp9.webm']);
    await page.getByRole('button', { name: 'Advanced' }).click();
    await videoClips(page).first().click();
    await page.getByRole('tab', { name: 'Color', exact: true }).click(); // v0.2: colour controls live in the Color tab
    await page.waitForTimeout(400);
    const before = await previewLuma(page);
    // colour bars are fully saturated, so darkening is the measurable direction
    await setRange(page, 'Brightness', -60);
    await page.waitForTimeout(300);
    const after = await previewLuma(page);
    expect(after).toBeLessThan(before * 0.6);
    await setRange(page, 'Contrast', 20);
    await setRange(page, 'Saturation', -100);
    await setRange(page, 'Exposure', 10);
    await setRange(page, 'Blur', 4);
    await page.getByRole('tab', { name: 'Edit', exact: true }).click();
    await setRange(page, 'Playback speed', 20); // 1.00 -> 2.00 in 0.05 steps
    await setRange(page, 'Scale', -50);
    await setRange(page, 'Left', 20);
    // drag the Top crop slider with the mouse (one continuous gesture)
    await page.getByLabel('Top', { exact: true }).scrollIntoViewIfNeeded();
    const top = (await page.getByLabel('Top', { exact: true }).boundingBox())!;
    await page.mouse.move(top.x + 2, top.y + top.height / 2);
    await page.mouse.down();
    await page.mouse.move(top.x + top.width * 0.2, top.y + top.height / 2, { steps: 5 });
    await page.mouse.move(top.x + top.width * 0.4, top.y + top.height / 2, { steps: 5 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Rotate right' }).click();
    await page.getByRole('button', { name: 'Flip horizontally' }).click();
    await waitSaved(page);
    const c = clipsOf(await savedProject(page), 'video')[0];
    expect(c.adjustments).toMatchObject({ brightness: -60, contrast: 20, saturation: -100, exposure: 10, blur: 2 });
    expect(c.speed).toBeCloseTo(2);
    expect(c.transform.scale).toBeCloseTo(0.5);
    expect(c.transform.rotation).toBe(90);
    expect(c.transform.flipH).toBe(true);
    expect(c.transform.crop.left).toBeCloseTo(0.1);
    expect(c.transform.crop.top).toBeGreaterThan(0.1);
    // a whole mouse drag on a slider is ONE undo step
    await page.getByRole('button', { name: 'Undo' }).click(); // flip
    await page.getByRole('button', { name: 'Undo' }).click(); // rotate
    await page.getByRole('button', { name: 'Undo' }).click(); // entire crop-top drag
    await waitSaved(page);
    const u = clipsOf(await savedProject(page), 'video')[0];
    expect(u.transform.crop.top).toBe(0);
    expect(u.transform.crop.left).toBeCloseTo(0.1);
  });

  test('text overlay: content, style, position, animation, rendered in preview', async ({ page }) => {
    await newProjectWith(page, ['sample-vp9.webm']);
    await page.getByRole('button', { name: 'Text', exact: true }).click();
    await page.getByRole('button', { name: /^Subtitle / }).click();
    await page.getByLabel('Text', { exact: true }).fill('Assalam o Alaikum');
    await page.getByLabel('Text', { exact: true }).blur();
    await page.getByLabel('Font').selectOption('Georgia');
    await setRange(page, 'Size', 20);
    await page.getByRole('button', { name: 'typewriter', exact: true }).click();
    await page.getByRole('button', { name: 'right', exact: true }).click();
    await page.getByRole('tab', { name: 'Animate', exact: true }).click(); // v0.2: position lives in the Animate tab
    await setRange(page, 'Position Y', -40);
    await waitSaved(page);
    const t = clipsOf(await savedProject(page), 'text')[0];
    expect(t).toMatchObject({ text: 'Assalam o Alaikum', fontFamily: 'Georgia', fontSize: 76, animation: 'typewriter', align: 'right' });
    expect(t.y).toBeCloseTo(0.68, 2);
    await expect(page.getByRole('button', { name: /text clip Assalam o Alaikum/ })).toBeVisible();
  });

  test('audio: volume, mute, fades, track mute are saved', async ({ page }) => {
    await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
    await page.getByRole('button', { name: /^audio clip music.ogg/ }).click();
    await setRange(page, 'Volume', 50); // 100% -> 150%
    await setRange(page, 'Fade in', 15);
    await setRange(page, 'Fade out', 20);
    await page.getByRole('button', { name: 'Mute clip' }).click();
    await page.getByRole('button', { name: 'Mute track' }).first().click();
    await waitSaved(page);
    const p = await savedProject(page);
    const a = clipsOf(p, 'audio')[0];
    expect(a.volume).toBeCloseTo(1.5);
    expect(a.fadeIn).toBeCloseTo(1.5);
    expect(a.fadeOut).toBeCloseTo(2);
    expect(a.muted).toBe(true);
    expect(p.tracks.some((tr: any) => tr.muted)).toBe(true); // eslint-disable-line @typescript-eslint/no-explicit-any
  });

  test('autosave + recovery after an abrupt reload, and remove-media then undo', async ({ page }) => {
    await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
    await videoClips(page).first().click();
    await page.keyboard.press('Control+d');
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(videoClips(page)).toHaveCount(2);
    // remove the audio asset, then undo; the clip must still play/export (media blob kept)
    await page.getByRole('button', { name: 'Audio', exact: true }).click();
    await page.getByRole('button', { name: 'Remove music.ogg' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('button', { name: /^audio clip/ })).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(page.getByRole('button', { name: /^audio clip music.ogg/ })).toBeVisible();
    await waitSaved(page);
    const hasBlob = await page.evaluate((id) => new Promise<boolean>((res) => {
      const r = indexedDB.open('apni-editing');
      r.onsuccess = () => { const g = r.result.transaction('media').objectStore('media').get(id); g.onsuccess = () => { res(!!g.result); r.result.close(); }; };
    }), (await savedProject(page)).assets[1].id);
    expect(hasBlob).toBe(true);
  });

  test('export 1080p vertical with speed, rotation and crop', async ({ page }, info) => {
    await newProjectWith(page, ['sample-vp9.webm', 'music.ogg'], '9:16');
    await videoClips(page).first().click();
    await page.getByRole('button', { name: 'Effects', exact: true }).click();
    await page.getByRole('button', { name: '2x', exact: true }).click();
    await page.getByRole('button', { name: 'Rotate right' }).click();
    await page.getByRole('button', { name: /^audio clip music.ogg/ }).click();
    await setRange(page, 'Fade out', 10);
    await waitSaved(page);
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.getByRole('button', { name: /1080p/ }).click();
    await page.getByRole('button', { name: 'Export MP4' }).click();
    await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 170_000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: /Download MP4/ }).click()]);
    const out = info.outputPath('vertical.mp4');
    await dl.saveAs(out);
    let probeOut: string | null = null;
    try { probeOut = execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', out]).toString(); } catch { /* not installed */ }
    if (probeOut) {
      const probe = JSON.parse(probeOut);
      const v = probe.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
      console.log('VERTICAL PROBE', v.codec_name, v.width, v.height, v.nb_frames, probe.format.duration);
      expect([v.width, v.height]).toEqual([1080, 1920]);
      expect(Number(probe.format.duration)).toBeCloseTo(6, 0); // music 6 s is longest; video 4 s @2x = 2 s
      fs.copyFileSync(out, path.resolve('tests/e2e-output-vertical.mp4'));
    }
  });

  test('H.264 MP4 input (depends on browser decoder)', async ({ page }) => {
    await page.goto('/app/new');
    await page.locator('input[type=file]').setInputFiles(fx('sample-h264.mp4'));
    await page.getByRole('button', { name: 'Create & open editor' }).click();
    await expect(page).toHaveURL(/editor/, { timeout: 30_000 });
    const supported = await page.evaluate(() => VideoDecoder.isConfigSupported({ codec: 'avc1.42E01E' }).then((r) => !!r.supported).catch(() => false));
    console.log('H264 DECODE SUPPORTED IN THIS BROWSER:', supported);
    if (supported) await expect(videoClips(page)).toHaveCount(1);
    else await expect(page.getByText(/can't decode this video's codec/)).toBeVisible();
  });
});
