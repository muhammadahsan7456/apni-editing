/** Project backup (.apni) download, delete, restore into a new project, and damaged-file handling. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { newProjectWith, previewMean, savedProject, trackErrors, waitSaved } from './helpers';

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = trackErrors(page); });
test.afterEach(() => { expect(errors).toEqual([]); });

test('back up a project, delete it, restore it, and reject damaged files', async ({ page }, info) => {
  await newProjectWith(page, ['sample-vp9.webm', 'overlay.png']);
  await waitSaved(page);
  const original = await savedProject(page);
  await page.goto('/app/projects');
  await page.getByRole('button', { name: /^Project actions for / }).first().click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Back up (.apni)' }).click()]);
  const file = info.outputPath('project.apni');
  await dl.saveAs(file);
  expect(dl.suggestedFilename()).toMatch(/\.apni$/);
  const buf = fs.readFileSync(file);
  expect(buf.subarray(0, 8).toString()).toBe('APNIBAK1');
  expect(buf.length).toBeGreaterThan(200_000); // contains the media

  // delete the original
  await page.getByRole('button', { name: /^Project actions for / }).first().click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No projects yet.')).toBeVisible();

  // restore
  await page.getByTestId('backup-input').setInputFiles(file);
  await expect(page.getByText(/^Restored "/)).toBeVisible();
  await page.locator('a[href^="/app/editor/"]').first().click();
  await expect(page.getByRole('button', { name: /^video clip/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^image clip/ })).toBeVisible();
  await expect.poll(async () => (await previewMean(page)).luma, { timeout: 8000 }).toBeGreaterThan(30);
  const restored = await savedProject(page);
  expect(restored.id).not.toBe(original.id);
  expect(restored.tracks.flatMap((t: any) => t.clips).length).toBe(original.tracks.flatMap((t: any) => t.clips).length);

  // damaged / foreign files are rejected with a message
  await page.goto('/app/projects');
  await page.getByTestId('backup-input').setInputFiles({ name: 'x.apni', mimeType: 'application/octet-stream', buffer: Buffer.from('hello world, not a backup') });
  await expect(page.getByText('This is not an Apni Editing backup file (.apni).')).toBeVisible();
  await page.getByTestId('backup-input').setInputFiles({ name: 'cut.apni', mimeType: 'application/octet-stream', buffer: buf.subarray(0, buf.length - 1000) });
  await expect(page.getByText(/incomplete/)).toBeVisible();
});
