import { useState } from 'react';
import type { Project } from '../../types/project';
import { useEditor } from '../../stores/editorStore';
import { placeAsset } from '../../engine/timeline';
import { toast } from '../../components/ui/toastStore';
import { importIntoProject } from './importMedia';

/** Import files into the open project and place them at `at()` (merged into the latest state). */
export function useImport(at: () => number) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (files: File[]) => {
    if (!files.length || busy) return;
    const cur = useEditor.getState().history!.present;
    const r = await importIntoProject(cur, files, { addToTimeline: false, onStep: (n, i, t) => setBusy(`Importing ${i + 1}/${t}: ${n}`) });
    setBusy(null);
    if (r.added.length) {
      const t = at();
      useEditor.getState().apply((p) => {
        let np: Project = { ...p, assets: [...p.assets, ...r.added], thumbnail: p.thumbnail ?? r.project.thumbnail };
        for (const a of r.added) np = placeAsset(np, a, t);
        return np;
      });
      toast.success(`Imported ${r.added.length} file${r.added.length > 1 ? 's' : ''}`);
    }
    r.errors.forEach((e) => toast.error(e));
  };
  return { busy, run };
}
