/** Editor commands shared by toolbar buttons and keyboard shortcuts. */
import { useEditor } from '../../stores/editorStore';
import { clipEnd, deleteClip, deleteClips, duplicateClip, findClip, isClipLocked, reorderClip, splitClip, addTextClip, groupClips, ungroupClips, projectDuration } from '../../engine/timeline';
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
  const { selectedClipId, selectedIds, apply, select, history } = useEditor.getState();
  if (!selectedClipId) return;
  if (selectedIds.length > 1) {
    const p = history?.present;
    const locked = p ? selectedIds.filter((id) => isClipLocked(p, id)).length : 0;
    // ripple: delete the later clips first so each removal shifts its own track correctly
    apply((pr) => {
      if (!ripple) return deleteClips(pr, selectedIds);
      const order = selectedIds.filter((id) => !isClipLocked(pr, id)).map((id) => findClip(pr, id)!).filter(Boolean).sort((a, b) => b.clip.start - a.clip.start);
      return order.reduce((acc, f) => deleteClip(acc, f.clip.id, true), pr);
    });
    if (locked) toast.info(`${locked} clip${locked > 1 ? 's are' : ' is'} on a locked track and ${locked > 1 ? 'were' : 'was'} kept.`);
    select(null);
    return;
  }
  if (history && isClipLocked(history.present, selectedClipId)) { toast.info('This clip is on a locked track. Unlock the track to delete it.'); return; }
  apply((p) => deleteClip(p, selectedClipId, ripple));
  select(null);
}

export function duplicateSelected() {
  const { selectedClipId, selectedIds, apply, select, selectMany, history } = useEditor.getState();
  if (!selectedClipId) return;
  if (selectedIds.length > 1) {
    const ids: string[] = [];
    apply((p) => selectedIds.reduce((acc, id) => {
      if (isClipLocked(acc, id)) return acc;
      const r = duplicateClip(acc, id); if (r.newClipId) ids.push(r.newClipId); return r.project;
    }, p));
    if (ids.length) selectMany(ids);
    return;
  }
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

/** Select every clip on unlocked, visible tracks (Ctrl+A). */
export function selectAll() {
  const { history, selectMany } = useEditor.getState();
  const p = history?.present;
  if (!p) return;
  selectMany(p.tracks.filter((t) => !t.locked).flatMap((t) => t.clips.map((c) => c.id)));
}

/** Group the selected clips (Ctrl+G). */
export function groupSelected() {
  const { selectedIds, selectedClipId, apply, select } = useEditor.getState();
  if (selectedIds.length < 2) { toast.info('Select two or more clips to group them.'); return; }
  apply((p) => groupClips(p, selectedIds));
  if (selectedClipId) select(selectedClipId);
}

/** Ungroup the groups in the selection (Ctrl+Shift+G). */
export function ungroupSelected() {
  const { selectedIds, selectedClipId, apply, select } = useEditor.getState();
  if (!selectedIds.length) return;
  apply((p) => ungroupClips(p, selectedIds));
  if (selectedClipId) select(selectedClipId);
}

/** All clip edges plus 0 and the project end, sorted (for jumping between edit points). */
export function editPoints(): number[] {
  const p = useEditor.getState().history?.present;
  if (!p) return [0];
  const s = new Set<number>([0, projectDuration(p)]);
  for (const t of p.tracks) for (const c of t.clips) { s.add(Math.round(c.start * 1000) / 1000); s.add(Math.round(clipEnd(c) * 1000) / 1000); }
  return [...s].sort((a, b) => a - b);
}

/** Move the playhead to the previous (-1) or next (+1) edit point. */
export function jumpEdit(engine: PreviewEngine, dir: -1 | 1) {
  const pts = editPoints();
  const now = engine.currentTime;
  const t = dir > 0 ? pts.find((x) => x > now + 1e-3) : [...pts].reverse().find((x) => x < now - 1e-3);
  if (t !== undefined) engine.seek(t);
}
