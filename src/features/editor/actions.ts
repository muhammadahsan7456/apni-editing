/** Editor commands shared by toolbar buttons and keyboard shortcuts. */
import { useEditor } from '../../stores/editorStore';
import { clipEnd, deleteClip, duplicateClip, findClip, isClipLocked, reorderClip, splitClip, addTextClip } from '../../engine/timeline';
import type { PreviewEngine } from '../../engine/preview';
import { toast } from '../../components/ui/toastStore';

export function splitAtPlayhead(engine: PreviewEngine) {
  const { history, selectedClipId, apply, select } = useEditor.getState();
  const p = history?.present;
  if (!p) return;
  const t = engine.currentTime;
  const under = (id: string) => { const f = findClip(p, id); return !!f && !f.track.locked && t > f.clip.start && t < clipEnd(f.clip); };
  // split the selected clip when the playhead is over it; otherwise every clip under the playhead
  let targets: string[] = selectedClipId && under(selectedClipId) ? [selectedClipId] : [];
  if (!targets.length) for (const tr of p.tracks) for (const c of tr.clips) if (under(c.id)) targets.push(c.id);
  let lastNew: string | null = null;
  apply((proj) => {
    let cur = proj;
    for (const id of targets) { const r = splitClip(cur, id, t); if (r.newClipId) { cur = r.project; if (id === selectedClipId) lastNew = r.newClipId; } }
    return cur;
  });
  if (!targets.length) toast.info('Move the playhead inside a clip to split it.');
  else if (lastNew) select(lastNew); // keep working on the part after the cut
}

export function deleteSelected(ripple = false) {
  const { selectedClipId, apply, select, history } = useEditor.getState();
  if (!selectedClipId) return;
  if (history && isClipLocked(history.present, selectedClipId)) { toast.info('This clip is on a locked track. Unlock the track to delete it.'); return; }
  apply((p) => deleteClip(p, selectedClipId, ripple));
  select(null);
}

export function duplicateSelected() {
  const { selectedClipId, apply, select, history } = useEditor.getState();
  if (!selectedClipId) return;
  if (history && isClipLocked(history.present, selectedClipId)) { toast.info('This clip is on a locked track.'); return; }
  let nid: string | null = null;
  apply((p) => { const r = duplicateClip(p, selectedClipId); nid = r.newClipId; return r.project; });
  if (nid) select(nid);
}

export function moveSelected(dir: -1 | 1) {
  const { selectedClipId, apply, history } = useEditor.getState();
  if (!selectedClipId || (history && isClipLocked(history.present, selectedClipId))) return;
  apply((p) => reorderClip(p, selectedClipId, dir));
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
