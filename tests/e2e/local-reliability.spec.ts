import { test, expect, type Page } from '@playwright/test';
import { clipsOf, exportVideo, hasFfmpeg, newProjectWith, probe, savedProject, trackErrors, waitSaved } from './helpers';

async function rename(page: Page, name: string) {
  await page.getByTitle('Rename project').click();
  const field = page.getByLabel('Project name', { exact: true });
  await field.fill(name);
  await field.press('Enter');
}

test('immediate navigation flushes rename and split before opening the dashboard', async ({ page }) => {
  const errors = trackErrors(page);
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.getByRole('button', { name: /^video clip/ }).click();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('s');
  await rename(page, 'Fast exit');
  await page.getByLabel('Back to dashboard').click();
  await page.getByRole('link', { name: 'Open Fast exit' }).click();
  await expect(page.getByRole('button', { name: /^video clip/ })).toHaveCount(2);
  expect((await savedProject(page)).name).toBe('Fast exit');
  expect(errors).toEqual([]);
});

test('autosave off allows staying, explicitly saving or discarding before navigation', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/app/settings');
  await page.getByLabel('Autosave', { exact: true }).uncheck();
  await page.getByRole('link', { name: 'Home', exact: true }).first().click();
  await page.getByRole('button', { name: 'New 16:9 project' }).click();
  await rename(page, 'Manual');
  await page.goBack();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  expect((await savedProject(page)).name).not.toBe('Manual');
  await page.getByLabel('Back to dashboard').click();
  await page.getByRole('button', { name: 'Save and leave' }).click();
  await page.getByRole('link', { name: 'Open Manual' }).click();
  await rename(page, 'Discard this');
  await page.getByLabel('Back to dashboard').click();
  await page.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page.getByRole('link', { name: 'Open Manual' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('stored media survives remove, reload, undo, redo and a second reload', async ({ page }) => {
  const errors = trackErrors(page);
  await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
  const audio = clipsOf(await savedProject(page), 'audio')[0];
  const clip = page.getByRole('button', { name: /^audio clip/ });
  await page.getByRole('button', { name: 'Audio', exact: true }).click();
  await page.getByRole('button', { name: 'Remove music.ogg' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await waitSaved(page);
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(clip).toBeVisible();
    await waitSaved(page);
    expect(await page.evaluate((id) => new Promise<number>((resolve, reject) => {
      const req = indexedDB.open('apni-editing');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const get = req.result.transaction('media').objectStore('media').get(id);
        get.onsuccess = () => { resolve(get.result?.blob.size ?? 0); req.result.close(); };
      };
    }), audio.assetId)).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect(clip).toHaveCount(0);
    await waitSaved(page);
  }
  expect(errors).toEqual([]);
});

for (const format of ['MP4', 'WebM']) {
  test(`offline reload and first ${format} export use only local files`, async ({ page, context }, info) => {
    const errors = trackErrors(page);
    const requests: string[] = [];
    context.on('request', (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/') || r.method() !== 'GET') requests.push(r.url());
    });
    await page.goto('/app');
    await expect(page.getByText(/Ready for offline editing/)).toBeVisible({ timeout: 30000 });
    await page.evaluate(async () => {
      // A previous sign-in hint must never cause a background refresh while offline.
      localStorage.setItem('apni_has_session', '1');
      const cache = await caches.open('keep-unrelated-cache');
      await cache.put('/qa-marker', new Response('present'));
    });
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
    await newProjectWith(page, ['sample-vp9.webm']);
    await rename(page, 'Offline project');
    await waitSaved(page);
    await page.reload();
    await expect(page.getByTitle('Rename project')).toHaveText('Offline project');
    let result: string;
    if (format === 'MP4') {
      result = await exportVideo(page, info, 'offline.mp4', { preset: /720p HD/ });
    } else {
      await page.getByRole('button', { name: 'Export', exact: true }).click();
      await page.getByRole('button', { name: /720p HD/ }).click();
      await page.getByText('Advanced settings').click();
      await page.getByLabel('Transparent background').check();
      await expect(page.getByText(/WebM · 1280×720/)).toBeVisible();
      await page.getByRole('button', { name: 'Export WebM' }).click();
      await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 120000 });
      const download = page.waitForEvent('download');
      await page.getByRole('link', { name: 'Download WebM' }).click();
      result = info.outputPath('offline.webm');
      await (await download).saveAs(result);
    }
    if (hasFfmpeg()) {
      const { streams, format: container } = probe(result);
      expect(container.format_name).toContain(format.toLowerCase());
      expect(streams).toEqual(expect.arrayContaining([
        expect.objectContaining({ codec_type: 'video', width: 1280, height: 720 }),
        expect.objectContaining({ codec_type: 'audio' }),
      ]));
    }
    expect(await page.evaluate(async () => (await caches.match('/qa-marker'))?.text())).toBe('present');
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('a failed navigation save keeps the user in the editor until retry succeeds', async ({ page }) => {
  const errors = trackErrors(page);
  await newProjectWith(page, ['sample-vp9.webm']);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
      if (this.name === 'projects') {
        IDBObjectStore.prototype.put = put;
        throw new DOMException('Disk full', 'QuotaExceededError');
      }
      return put.apply(this, args);
    };
  });
  await rename(page, 'Recovered');
  await page.getByLabel('Back to dashboard').click();
  const dialog = page.getByRole('dialog', { name: 'Could not save project' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/app\/editor\//);
  await dialog.getByRole('button', { name: 'Retry and leave' }).click();
  await expect(page.getByRole('link', { name: 'Open Recovered' })).toBeVisible();
  expect(errors).toEqual([]);
});
