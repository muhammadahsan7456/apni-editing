import { test, expect } from '@playwright/test';
import { newProjectWith, savedProject, trackErrors, waitSaved, clipsOf } from './helpers';

test('save failure (storage full) keeps work, offers Retry save, and warns before leaving', async ({ page }) => {
  // test-only switch: make IndexedDB project writes fail with QuotaExceededError while window.__failSave is true
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      if ((window as unknown as { __failSave?: boolean }).__failSave && this.name === 'projects') throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return put.apply(this, args);
    } as IDBObjectStore['put'];
  });
  const errors = trackErrors(page);
  await newProjectWith(page, ['sample-vp9.webm', 'music.ogg']);
  await waitSaved(page);
  await page.evaluate(() => { (window as unknown as { __failSave: boolean }).__failSave = true; });
  await page.getByRole('button', { name: /^audio clip/ }).click();
  await page.keyboard.press('Delete');
  await expect(page.getByText(/Browser storage is full/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /^audio clip/ })).toHaveCount(0); // the edit is still on screen

  // leaving now asks for confirmation
  let asked = false;
  page.once('dialog', async (d) => { asked = d.type() === 'beforeunload'; await d.dismiss(); });
  await page.close({ runBeforeUnload: true }).catch(() => {});
  await expect.poll(() => asked).toBe(true);
  expect(page.isClosed()).toBe(false);

  // storage frees up -> Retry save stores the edit
  await page.evaluate(() => { (window as unknown as { __failSave: boolean }).__failSave = false; });
  await page.getByRole('button', { name: 'Retry save' }).click();
  await waitSaved(page);
  const p = await savedProject(page);
  expect(clipsOf(p, 'audio')).toHaveLength(0);
  expect(errors.filter((e) => !/Quota exceeded/.test(e))).toEqual([]);
});

test.describe('phone sheets', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });
  test('a tool sheet shows its title once', async ({ page }) => {
    await newProjectWith(page, ['sample-vp9.webm']);
    for (const name of ['Subtitles', 'Text', 'Media']) {
      await page.getByRole('navigation', { name: 'Editor tools' }).getByRole('button', { name, exact: true }).click();
      const sheet = page.getByRole('region', { name, exact: true });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole('heading', { name, exact: true })).toHaveCount(1);
      await sheet.getByRole('button', { name: `Close ${name}` }).click();
    }
  });
});
