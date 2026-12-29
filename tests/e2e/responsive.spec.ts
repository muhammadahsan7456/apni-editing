/**
 * Responsive layouts: for each target viewport, open the dashboard, an editor with media, the
 * tool panels, inspector, subtitles, export, shortcuts, settings and a confirmation dialog, and
 * assert: no horizontal page overflow, the preview is visible with the project's aspect ratio,
 * key controls are inside the viewport and have usable touch sizes on touch layouts.
 */
import { test, expect, type Page, type Locator } from '@playwright/test';
import { fx, trackErrors } from './helpers';

const VIEWPORTS = [
  { name: 'small-phone', width: 320, height: 568 },
  { name: 'phone', width: 375, height: 812 },
  { name: 'large-phone', width: 430, height: 932 },
  { name: 'tablet-portrait', width: 768, height: 1024 },
  { name: 'tablet-landscape', width: 1024, height: 768 },
  { name: 'hd-laptop', width: 1280, height: 720 },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'large-desktop', width: 1920, height: 1080 },
] as const;

async function noHorizontalOverflow(page: Page) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
  expect(r.sw, 'document wider than viewport').toBeLessThanOrEqual(r.cw + 1);
  expect(r.bw, 'body wider than viewport').toBeLessThanOrEqual(r.cw + 1);
}

async function inViewport(page: Page, loc: Locator, what: string) {
  await expect(loc, what).toBeVisible();
  // let open animations (≤0.5 s) settle before measuring
  let b = (await loc.boundingBox())!;
  for (let i = 0; i < 10; i++) { await page.waitForTimeout(80); const n = (await loc.boundingBox())!; if (Math.abs(n.y - b.y) < 0.5 && Math.abs(n.height - b.height) < 0.5) break; b = n; }
  const vp = page.viewportSize()!;
  expect(b.x, `${what} left`).toBeGreaterThanOrEqual(-1);
  expect(b.y, `${what} top`).toBeGreaterThanOrEqual(-1);
  expect(b.x + b.width, `${what} right`).toBeLessThanOrEqual(vp.width + 1);
  expect(b.y + b.height, `${what} bottom`).toBeLessThanOrEqual(vp.height + 1);
  return b;
}

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name} ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.width < 1024 });
    const layout = vp.width < 768 ? 'phone' : vp.width < 1280 ? 'tablet' : 'desktop';

    test('dashboard, editor, panels and dialogs fit and work', async ({ page }) => {
      const errors = trackErrors(page);
      // ---- dashboard
      await page.goto('/app');
      await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
      await noHorizontalOverflow(page);
      await inViewport(page, page.getByRole('link', { name: /New project/ }).first(), 'New project');
      await page.getByTestId('start-files').setInputFiles([fx('sample-vp9.webm'), fx('music.ogg')]);
      await expect(page).toHaveURL(/\/app\/editor\//, { timeout: 30_000 });
      await expect(page.getByRole('button', { name: /^video clip/ })).toBeVisible();

      // ---- editor: preview visible, 16:9, undistorted
      await noHorizontalOverflow(page);
      const canvas = await inViewport(page, page.getByLabel('Video preview'), 'preview');
      expect(canvas.height, 'preview height').toBeGreaterThan(vp.width < 400 ? 90 : 140);
      expect(canvas.width / canvas.height).toBeCloseTo(16 / 9, 1);
      const play = await inViewport(page, page.getByRole('button', { name: 'Play', exact: true }), 'play');
      if (layout !== 'desktop') expect(play.height).toBeGreaterThanOrEqual(40);
      await inViewport(page, page.getByRole('button', { name: 'Export', exact: true }), 'export button');
      await inViewport(page, page.getByRole('button', { name: 'Undo' }), 'undo');
      const clipBox = (await page.getByRole('button', { name: /^video clip/ }).boundingBox())!; // may extend into the scrollable timeline
      expect(clipBox.x).toBeGreaterThanOrEqual(0);
      expect(clipBox.x).toBeLessThan(vp.width - 40);
      expect(clipBox.y + clipBox.height).toBeLessThanOrEqual(vp.height);
      await inViewport(page, page.getByRole('button', { name: 'Split at playhead (S)' }), 'split');

      // ---- play / pause actually runs
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await page.waitForTimeout(700);
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await expect(page.getByLabel('Current time')).not.toHaveText('00:00:00');

      // ---- tool panels
      const openTool = async (name: string) => {
        if (layout === 'desktop') await page.getByRole('navigation', { name: 'Editor tools' }).getByRole('button', { name }).click();
        else await page.getByRole('navigation', { name: 'Editor tools' }).getByRole('button', { name }).click();
      };
      await openTool('Media');
      await inViewport(page, page.getByRole('button', { name: /Import video or images/ }), 'media import');
      await openTool('Subtitles');
      await inViewport(page, page.getByRole('button', { name: 'Generate subtitles' }), 'generate subtitles');
      await expect(page.getByTestId('model-status')).toBeVisible();
      await openTool('Text');
      await noHorizontalOverflow(page);
      if (layout !== 'desktop') {
        await page.getByRole('button', { name: /^Close (Text|Tools)/ }).click();
        await expect(page.getByRole('button', { name: /^Close Text/ })).toHaveCount(0);
      }

      // ---- inspector for the selected clip
      await page.getByRole('button', { name: /^video clip/ }).click();
      if (layout === 'phone') await page.getByRole('navigation', { name: 'Editor tools' }).getByRole('button', { name: 'Edit' }).click();
      if (layout === 'tablet' && vp.width < 1024) await page.getByRole('button', { name: 'Properties' }).click();
      await inViewport(page, page.getByRole('tab', { name: 'Color', exact: true }), 'inspector Color tab');
      await page.getByRole('tab', { name: 'Color', exact: true }).click();
      await inViewport(page, page.getByLabel('Exposure', { exact: true }), 'exposure slider');
      // numeric entry on a slider
      await page.getByLabel('Exposure value').fill('25');
      await page.getByLabel('Exposure value').press('Enter');
      await expect(page.getByLabel('Exposure', { exact: true })).toHaveValue('25');
      await noHorizontalOverflow(page);
      if (layout === 'phone') await page.getByRole('button', { name: 'Close Properties' }).click();
      if (layout === 'tablet' && vp.width < 1024) await page.getByRole('button', { name: 'Close Properties' }).click();

      // ---- clip context menu (long-press / right-click)
      await page.getByRole('button', { name: /^video clip/ }).click({ button: 'right' });
      const menu = page.getByRole('menu', { name: 'Clip actions' });
      await inViewport(page, menu, 'clip menu');
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);

      // ---- export dialog fits the screen, header and action visible
      await page.getByRole('button', { name: 'Export', exact: true }).click();
      const dlg = page.getByRole('dialog', { name: 'Export video' });
      await inViewport(page, dlg, 'export dialog');
      await inViewport(page, dlg.getByRole('button', { name: 'Close' }), 'export close');
      await inViewport(page, dlg.getByRole('button', { name: 'Export MP4' }), 'Export MP4');
      await dlg.getByRole('button', { name: 'Frame 9:16' }).click();
      await expect(dlg.getByText(/1080×1920|720×1280/).first()).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dlg).toHaveCount(0);

      // ---- shortcuts dialog from the project menu
      await page.getByRole('button', { name: 'Project menu' }).click();
      await page.getByRole('menuitem', { name: 'Keyboard shortcuts' }).click();
      await inViewport(page, page.getByRole('dialog', { name: 'Keyboard shortcuts' }), 'shortcuts dialog');
      await page.keyboard.press('Escape');

      // ---- settings page
      await page.goto('/app/settings');
      await noHorizontalOverflow(page);

      // ---- confirmation dialog from a project card
      await page.goto('/app');
      await page.getByRole('button', { name: /^Project actions for / }).first().click();
      await inViewport(page, page.getByRole('menu'), 'project menu');
      await page.getByRole('menuitem', { name: 'Delete' }).click();
      const confirm = page.getByRole('dialog', { name: 'Delete project?' });
      await inViewport(page, confirm, 'confirm dialog');
      await confirm.getByRole('button', { name: 'Cancel' }).click();
      await noHorizontalOverflow(page);
      expect(errors).toEqual([]);
    });
  });
}

test('public site mobile menu still works', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('navigation', { name: 'Mobile' }).getByRole('link', { name: 'Pricing' }).click();
  await expect(page.getByRole('heading', { name: /Free during early access/ })).toBeVisible();
  await noHorizontalOverflow(page);
});

test.describe('phone touch editing', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });
  test('touch drag moves a clip on the timeline and the move is saved', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/app');
    await page.getByTestId('start-files').setInputFiles([fx('sample-vp9.webm')]);
    await expect(page).toHaveURL(/\/app\/editor\//, { timeout: 30_000 });
    const clip = page.getByRole('button', { name: /^video clip/ });
    await expect(clip).toBeVisible();
    const b = (await clip.boundingBox())!;
    // a finger drag: pointer events with pointerType "touch"
    await clip.evaluate((el, { x, y }) => {
      const ev = (type: string, cx: number, target: EventTarget) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      ev('pointerdown', x, el);
      for (let i = 1; i <= 10; i++) ev('pointermove', x + i * 8, window);
      ev('pointerup', x + 80, window);
    }, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
    await expect.poll(async () => {
      const id = page.url().split('/').pop();
      return page.evaluate((pid) => new Promise<number>((res) => {
        const r = indexedDB.open('apni-editing');
        r.onsuccess = () => { const g = r.result.transaction('projects').objectStore('projects').get(pid as string); g.onsuccess = () => { const p = g.result; res(p.tracks.flatMap((t: { clips: { type: string; start: number }[] }) => t.clips).find((c: { type: string }) => c.type === 'video')!.start); r.result.close(); }; };
      }), id);
    }, { timeout: 8000 }).toBeGreaterThan(0.3);
    await noHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });
});

test('small phone saves before navigation and reopens the editor offline', async ({ page, context }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/app');
  await expect(page.getByText(/Ready for offline editing/)).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'New 9:16 project' }).click();
  await page.getByTitle('Rename project').click();
  const input = page.getByLabel('Project name', { exact: true });
  await input.fill('Pocket cut');
  await input.press('Enter');
  await page.getByLabel('Back to dashboard').click();
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Open Pocket cut' }).click();
  await expect(page.getByTitle('Rename project')).toHaveText('Pocket cut');
  await page.reload();
  await expect(page.getByTitle('Rename project')).toHaveText('Pocket cut');
  await noHorizontalOverflow(page);
  expect(errors).toEqual([]);
});
