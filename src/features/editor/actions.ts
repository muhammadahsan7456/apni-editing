/** Editor commands shared by toolbar buttons and keyboard shortcuts. */
import { useEditor } from '../../stores/editorStore';
import { deleteClip, duplicateClip, findClip, reorderClip, splitClip, addTextClip } from '../../engine/timeline';
import type { PreviewEngine } from '../../engine/preview';
import { toast } from '../../components/ui/toastStore';

export function splitAtPlayhead(engine: PreviewEngine) {
  const { history, selectedClipId, apply, select } = useEditor.getState();
  const p = history?.present;
  if (!p) return;
  const t = engine.currentTime;
  // split the selected clip, or every clip under the playhead if nothing is selected
  let targets = selectedClipId ? [selectedClipId] : [];
  if (!targets.length) for (const tr of p.tracks) for (const c of tr.clips) if (t > c.start && findClip(p, c.id)) targets.push(c.id);
  targets = targets.filter((id) => { const f = findClip(p, id); return f && t > f.clip.start; });
  let did = false;
  apply((proj) => {
    let cur = proj;
    for (const id of targets) { const r = splitClip(cur, id, t); if (r.newClipId) { cur = r.project; did = true; } }
    return cur;
  });
  if (!did) toast.info('Move the playhead inside a clip to split it.');
  else if (selectedClipId) select(selectedClipId);
}

export function deleteSelected(ripple = false) {
  const { selectedClipId, apply, select } = useEditor.getState();
  if (!selectedClipId) return;
  apply((p) => deleteClip(p, selectedClipId, ripple));
  select(null);
}

export function duplicateSelected() {
  const { selectedClipId, apply, select } = useEditor.getState();
  if (!selectedClipId) return;
  let nid: string | null = null;
  apply((p) => { const r = duplicateClip(p, selectedClipId); nid = r.newClipId; return r.project; });
  if (nid) select(nid);
}

export function moveSelected(dir: -1 | 1) {
  const { selectedClipId, apply } = useEditor.getState();
  if (selectedClipId) apply((p) => reorderClip(p, selectedClipId, dir));
}

export function addText(engine: PreviewEngine, preset: Partial<import('../../types/project').TextClip> = {}) {
  const { apply, select } = useEditor.getState();
  let id: string | null = null;
  apply((p) => {
    const r = addTextClip(p, engine.currentTime, preset.text ?? 'Your text');
    id = r.clipId;
    return { ...r.project, tracks: r.project.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === r.clipId ? { ...c, ...preset } as typeof c : c)) })) };
  });
  if (id) select(id);
}
