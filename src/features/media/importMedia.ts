import type { MediaAsset, Project } from '../../types/project';
import { importFile, MediaImportError } from '../../services/media';
import { ensureSpaceFor, putMedia, requestPersistence } from '../../services/storage';
import { addAssetClip } from '../../engine/timeline';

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
      if (opts.addToTimeline) p = addAssetClip(p, asset).project;
      if (!p.thumbnail && asset.thumbnail) p = { ...p, thumbnail: asset.thumbnail };
      added.push(asset);
    } catch (e) {
      errors.push(e instanceof MediaImportError || e instanceof Error ? e.message : `Couldn't import "${f.name}".`);
    }
  }
  return { project: p, added, errors };
}
