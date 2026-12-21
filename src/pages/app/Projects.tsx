import { useEffect, useRef, useState } from 'react';
import { Copy, Pencil, Trash2, Search, Archive, FileUp, Loader2 } from 'lucide-react';
import { exportBackup, importBackup } from '../../services/backup';
import { safeFileName } from '../../utils/format';
import type { Project } from '../../types/project';
import { deleteProject, getMedia, listProjects, putMedia, saveProject } from '../../services/storage';
import { uid } from '../../utils/id';
import { sanitizeText } from '../../utils/format';
import { ProjectCard } from './Dashboard';
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog';
import { Button, LinkButton } from '../../components/ui/Button';
import { toast } from '../../components/ui/toastStore';

export default function Projects() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [q, setQ] = useState('');
  const [del, setDel] = useState<Project | null>(null);
  const [ren, setRen] = useState<Project | null>(null);
  const [newName, setNewName] = useState('');
  const refresh = () => listProjects().then(setProjects);
  const backupInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const backup = async (p: Project) => {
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
  };
  const restore = async (f: File) => {
    setBusy('import');
    try { const p = await importBackup(f); toast.success(`Restored "${p.name}"`); refresh(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not restore this backup.'); }
    setBusy(null);
  };
  useEffect(() => { refresh(); }, []);

  const duplicate = async (p: Project) => {
    try {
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
      for (const t of copy.tracks) { t.id = uid('trk'); for (const c of t.clips) { c.id = uid('clip'); if (c.type !== 'text') c.assetId = idMap.get(c.assetId) ?? c.assetId; } }
      await saveProject(copy);
      toast.success('Project duplicated');
      refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not duplicate'); }
  };

  const list = (projects ?? []).filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-bold tracking-tight">Projects</h1>
        <div className="flex gap-2">
          <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" /><input aria-label="Search projects" className="field pl-9" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Button onClick={() => backupInput.current?.click()} disabled={busy === 'import'}>{busy === 'import' ? <Loader2 size={15} className="animate-spin" /> : <FileUp size={15} />} Import backup</Button>
          <input ref={backupInput} type="file" hidden accept=".apni" data-testid="backup-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void restore(f); e.target.value = ''; }} />
          <LinkButton to="/app/new" variant="primary">New</LinkButton>
        </div>
      </div>
      {projects && list.length === 0 && <p className="mt-10 text-center text-ink-500">{projects.length ? 'No projects match your search.' : 'No projects yet.'}</p>}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {list.map((p) => (
          <ProjectCard key={p.id} p={p} actions={<>
            <Button size="sm" variant="ghost" onClick={() => { setRen(p); setNewName(p.name); }}><Pencil size={14} /> Rename</Button>
            <Button size="sm" variant="ghost" onClick={() => duplicate(p)} aria-label="Duplicate" title="Duplicate"><Copy size={14} /></Button>
            <Button size="sm" variant="ghost" onClick={() => backup(p)} disabled={busy === p.id} aria-label={`Back up ${p.name}`} title="Download a backup file (.apni) with all media">{busy === p.id ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />} Back up</Button>
            <Button size="sm" variant="ghost" className="ml-auto hover:!text-red-400" aria-label="Delete" onClick={() => setDel(p)}><Trash2 size={14} /></Button>
          </>} />
        ))}
      </div>
      <ConfirmDialog open={!!del} title="Delete project?" message={`"${del?.name}" and its imported media will be removed from this browser. Your original files on disk are not affected. This can't be undone.`}
        onClose={() => setDel(null)} onConfirm={async () => { if (del) { await deleteProject(del.id); toast.success('Project deleted'); refresh(); } }} />
      <Dialog open={!!ren} onClose={() => setRen(null)} title="Rename project">
        <form onSubmit={async (e) => { e.preventDefault(); if (ren) { await saveProject({ ...ren, name: sanitizeText(newName.trim(), 80) || ren.name, updatedAt: Date.now() }); setRen(null); refresh(); } }}>
          <input className="field" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} aria-label="Project name" />
          <div className="mt-4 flex justify-end gap-2"><Button onClick={() => setRen(null)}>Cancel</Button><Button type="submit" variant="primary">Save</Button></div>
        </form>
      </Dialog>
    </div>
  );
}
