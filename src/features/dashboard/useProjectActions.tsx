/**
 * Project management shared by Home and Projects: card with real metadata and a menu
 * (Open, Rename, Duplicate, Back up, Delete) plus backup import. No invented data.
 */
import { useRef, useState } from 'react';
import type { Project } from '../../types/project';
import { deleteProject, getMedia, putMedia, saveProject } from '../../services/storage';
import { exportBackup, importBackup } from '../../services/backup';
import { uid } from '../../utils/id';
import { safeFileName, sanitizeText } from '../../utils/format';
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog';
import { Button } from '../../components/ui/Button';
import { toast } from '../../components/ui/toastStore';

async function duplicateProject(p: Project) {
  const idMap = new Map<string, string>();
  const copy: Project = structuredClone(p);
  copy.id = uid('prj');
  copy.name = `${p.name} (copy)`.slice(0, 80);
  copy.createdAt = copy.updatedAt = Date.now();
  for (const a of copy.assets) {
    const nid = uid('asset');
    idMap.set(a.id, nid);
    const blob = await getMedia(a.id);
    if (blob) await putMedia(nid, copy.id, blob);
    a.id = nid;
  }
  for (const t of copy.tracks) {
    t.id = uid('trk');
    for (const c of t.clips) {
      c.id = uid('clip');
      if (c.type !== 'text') c.assetId = idMap.get(c.assetId) ?? c.assetId;
      if ((c.type === 'video' || c.type === 'image') && c.adjustments.lutAssetId) c.adjustments.lutAssetId = idMap.get(c.adjustments.lutAssetId) ?? null;
    }
  }
  await saveProject(copy);
}

/** Dialogs + handlers for project actions. Render `dialogs` once on the page. */
export function useProjectActions(refresh: () => void) {
  const [del, setDel] = useState<Project | null>(null);
  const [ren, setRen] = useState<Project | null>(null);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const backupInput = useRef<HTMLInputElement>(null);

  const actions = {
    rename: (p: Project) => { setRen(p); setNewName(p.name); },
    remove: (p: Project) => setDel(p),
    duplicate: async (p: Project) => {
      setBusy(p.id);
      try { await duplicateProject(p); toast.success('Project duplicated'); refresh(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not duplicate'); }
      setBusy(null);
    },
    backup: async (p: Project) => {
      setBusy(p.id);
      try {
        const blob = await exportBackup(p);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = safeFileName(p.name, 'apni');
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
        toast.success('Backup file created. Keep it somewhere safe.');
      } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not create the backup.'); }
      setBusy(null);
    },
    importBackup: () => backupInput.current?.click(),
  };

  const restore = async (f: File) => {
    setBusy('import');
    try { const p = await importBackup(f); toast.success(`Restored "${p.name}"`); refresh(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not restore this backup.'); }
    setBusy(null);
  };

  const dialogs = (
    <>
      <input ref={backupInput} type="file" hidden accept=".apni" data-testid="backup-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void restore(f); e.target.value = ''; }} />
      <ConfirmDialog open={!!del} title="Delete project?" message={`"${del?.name}" and its imported media will be removed from this browser. Your original files on disk are not affected. This can't be undone.`}
        onClose={() => setDel(null)} onConfirm={async () => { if (del) { await deleteProject(del.id); toast.success('Project deleted'); refresh(); } }} />
      <Dialog open={!!ren} onClose={() => setRen(null)} title="Rename project">
        <form onSubmit={async (e) => { e.preventDefault(); if (ren) { await saveProject({ ...ren, name: sanitizeText(newName.trim(), 80) || ren.name, updatedAt: Date.now() }); setRen(null); refresh(); } }}>
          <input className="field" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} aria-label="Project name" />
          <div className="mt-4 flex justify-end gap-2"><Button onClick={() => setRen(null)}>Cancel</Button><Button type="submit" variant="primary">Save</Button></div>
        </form>
      </Dialog>
    </>
  );
  return { actions, dialogs, busy };
}

