import type { MediaAsset, Project } from '../../types/project';
import { importFile, MediaImportError } from '../../services/media';
import { parseCube } from '../../utils/lut';
import { uid } from '../../utils/id';
import { ensureSpaceFor, putMedia, requestPersistence } from '../../services/storage';
import { placeAsset } from '../../engine/timeline';

export interface ImportOutcome { project: Project; added: MediaAsset[]; errors: string[] }

/**
 * Validate, store and (optionally) place files on the timeline.
 * Each file's Blob is stored once in IndexedDB; the project only keeps metadata.
 */
export async function importIntoProject(project: Project, files: File[], opts: { addToTimeline?: boolean; onStep?: (name: string, i: number, n: number) => void } = {}): Promise<ImportOutcome> {
  let p = project;
  const added: MediaAsset[] = [];
  const errors: string[] = [];
  // Don't await: Firefox shows a permission prompt and the promise stays pending until the user answers.
  void requestPersistence();
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    opts.onStep?.(f.name, i, files.length);
    try {
      await ensureSpaceFor(f.size);
      const asset = await importFile(f);
      await putMedia(asset.id, p.id, f);
      p = { ...p, assets: [...p.assets, asset], updatedAt: Date.now() };
      if (opts.addToTimeline) p = placeAsset(p, asset);
      if (!p.thumbnail && asset.thumbnail) p = { ...p, thumbnail: asset.thumbnail };
      added.push(asset);
    } catch (e) {
      errors.push(e instanceof MediaImportError || e instanceof Error ? e.message : `Couldn't import "${f.name}".`);
    }
  }
  return { project: p, added, errors };
}

/** Validate a .cube LUT, store it with the project and return its asset (kind "lut"). */
/** Family name from a font file name ("My Font-Bold.ttf" → "My Font-Bold"), safe for CSS. */
export function fontFamilyFromFile(name: string) {
  return (name.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 48)) || 'Custom font';
}

/** Validate and store an uploaded font (stays on this device, like all media). */
export async function importFontFile(projectId: string, f: File): Promise<MediaAsset> {
  if (!/\.(ttf|otf|woff2?)$/i.test(f.name)) throw new MediaImportError('Please choose a .ttf, .otf, .woff or .woff2 font file.');
  if (f.size > 15 * 1024 ** 2) throw new MediaImportError('This font file is too large (max 15 MB).');
  const family = fontFamilyFromFile(f.name);
  try {
    const face = new FontFace(family, await f.arrayBuffer());
    await face.load();
    document.fonts.add(face);
  } catch {
    throw new MediaImportError('This file is not a font the browser can read.');
  }
  const asset: MediaAsset = { id: uid('asset'), name: f.name.slice(0, 120), kind: 'font', mimeType: f.type || 'font/ttf', size: f.size, duration: 0, fontFamily: family, createdAt: Date.now() };
  await putMedia(asset.id, projectId, f);
  return asset;
}

export async function importLutFile(projectId: string, f: File): Promise<MediaAsset> {
  if (!/\.cube$/i.test(f.name)) throw new MediaImportError('Please choose a .cube LUT file.');
  if (f.size > 20 * 1024 ** 2) throw new MediaImportError('This LUT file is too large (max 20 MB).');
  parseCube(await f.text()); // throws a readable error when invalid
  const asset: MediaAsset = { id: uid('asset'), name: f.name.slice(0, 120), kind: 'lut', mimeType: 'text/plain', size: f.size, duration: 0, createdAt: Date.now() };
  await putMedia(asset.id, projectId, f);
  return asset;
}
