import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, HardDrive, Upload, Loader2, FileUp, Film, ChevronRight } from 'lucide-react';
import { toast } from '../../components/ui/toastStore';
import { importIntoProject } from '../../features/media/importMedia';
import { ACCEPT } from '../../services/media';
import { useOffline } from '../../services/offline';
import { saveProject, listProjects, storageInfo, type StorageInfo } from '../../services/storage';
import { newProject, createAndSaveProject } from '../../services/projects';
import type { Project, AspectPreset } from '../../types/project';
import { ASPECT_PRESETS } from '../../types/project';
import { formatBytes } from '../../utils/format';
import { Button, LinkButton } from '../../components/ui/Button';
import { ProjectCard } from '../../features/dashboard/ProjectCard';
import { useProjectActions } from '../../features/dashboard/useProjectActions';

export default function Dashboard() {
  const offline = useOffline((s) => s.state);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const nav = useNavigate();
  const refresh = () => { listProjects().then(setProjects).catch(() => setProjects([])); storageInfo().then(setInfo).catch(() => {}); };
  useEffect(refresh, []);
  const { actions, dialogs, busy: actBusy } = useProjectActions(refresh);

  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  /** Drop or pick files: a project is created (shape follows the first video) and the files are placed on the timeline. */
  const startWith = async (files: File[]) => {
    if (!files.length || busy) return;
    setBusy('Preparing…');
    try {
      const base = files[0].name.replace(/\.[^.]+$/, '') || 'New project';
      let p = newProject(base, '16:9');
      const r = await importIntoProject(p, files, { addToTimeline: true, onStep: (n, i, total) => setBusy(`Importing ${i + 1} of ${total}: ${n}`) });
      p = r.project;
      const v = r.added.find((a) => a.kind === 'video' && a.width && a.height);
      if (v && v.height! > v.width!) p = { ...p, settings: { ...p.settings, width: 1080, height: 1920 } };
      r.errors.forEach((e) => toast.error(e));
      if (!r.added.length) { setBusy(null); return; }
      await saveProject(p);
      nav(`/app/editor/${p.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start the project.');
      setBusy(null);
    }
  };

  const quick = async (a: AspectPreset) => {
    const p = await createAndSaveProject(`New ${a} project`, a);
    nav(`/app/editor/${p.id}`);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Home</h1>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">Projects are saved in this browser on this device.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={actions.importBackup} disabled={actBusy === 'import'} className="hidden sm:inline-flex">{actBusy === 'import' ? <Loader2 size={15} className="animate-spin" /> : <FileUp size={15} />} Import backup</Button>
          <LinkButton to="/app/new" variant="primary"><Plus size={16} /> New project</LinkButton>
        </div>
      </div>

      <section className="mt-6" aria-labelledby="start-h">
        <h2 id="start-h" className="section-title mb-2.5">Start</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <div
            role="button" tabIndex={0} aria-label="Start a project from files"
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } }}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); void startWith(Array.from(e.dataTransfer.files)); }}
            className={`col-span-2 flex min-h-[92px] cursor-pointer items-center gap-3 rounded-lg border border-dashed p-3.5 transition-colors sm:col-span-3 lg:col-span-1 ${drag ? 'border-ember-500 bg-ember-500/5' : 'border-ink-300 bg-white hover:border-ember-500/70 dark:border-ink-700 dark:bg-ink-900'}`}
          >
            <input ref={fileRef} type="file" multiple accept={ACCEPT} className="hidden" data-testid="start-files" onChange={(e) => { void startWith(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-ember-500 text-white">{busy ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{busy ?? 'Open media'}</span>
              <span className="block text-[11px] leading-snug text-ink-500 dark:text-ink-400">{busy ? 'Files stay on this device' : 'Drop or choose files — a project is created for you'}</span>
            </span>
          </div>
          {(Object.keys(ASPECT_PRESETS) as AspectPreset[]).map((a) => {
            const { width, height, label } = ASPECT_PRESETS[a];
            const r = width / height;
            return (
              <button key={a} onClick={() => quick(a)} aria-label={`New ${a} project`}
                className="group flex min-h-[92px] items-center gap-3 rounded-lg border border-ink-200 bg-white p-3.5 text-left transition-colors hover:border-ink-400 dark:border-ink-800 dark:bg-ink-900 dark:hover:border-ink-600">
                <span className="grid h-10 w-10 shrink-0 place-items-center">
                  <span className="rounded-[3px] border-[1.5px] border-ink-400 transition-colors group-hover:border-ember-500" style={{ width: r >= 1 ? 36 : 36 * r, height: r >= 1 ? 36 / r : 36 }} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold tabular-nums">{a}</span>
                  <span className="block truncate text-[11px] text-ink-500 dark:text-ink-400">{label}</span>
                  <span className="block font-mono text-[10px] text-ink-400 dark:text-ink-500">{width}×{height}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-8" aria-labelledby="recent-h">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 id="recent-h" className="section-title">Recent projects</h2>
          {!!projects?.length && <Link to="/app/projects" className="inline-flex items-center gap-0.5 text-xs font-medium text-ink-500 hover:text-ink-900 dark:text-ink-400 dark:hover:text-white">All projects <ChevronRight size={14} /></Link>}
        </div>
        {projects === null ? (
          <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="aspect-[16/12] animate-pulse rounded-lg bg-ink-100 dark:bg-ink-900" />)}</div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center rounded-lg border border-dashed border-ink-300 px-6 py-12 text-center dark:border-ink-700">
            <Film className="mb-3 text-ink-400" size={22} />
            <p className="text-sm font-medium">No projects yet</p>
            <p className="mt-1 max-w-sm text-sm text-ink-500">Open media above to start editing, or pick a format. Restoring a backup also works here.</p>
            <div className="mt-4 flex gap-2">
              <Button onClick={actions.importBackup}><FileUp size={15} /> Import backup</Button>
              <LinkButton to="/app/new" variant="primary">Create project</LinkButton>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4">
            {projects.slice(0, 8).map((p) => <ProjectCard key={p.id} p={p} actions={actions} busy={actBusy === p.id} />)}
          </div>
        )}
      </section>

      {info?.supported && (
        <div className="mt-8 flex items-center gap-3 rounded-lg border border-ink-200 px-4 py-3 text-xs dark:border-ink-800">
          <HardDrive size={16} className="shrink-0 text-ink-400" />
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-2"><span className="text-ink-600 dark:text-ink-300">Browser storage</span><span className="tabular-nums text-ink-500">{formatBytes(info.usage)} of {formatBytes(info.quota)}</span></div>
            <div className="mt-1.5 h-1 rounded-full bg-ink-100 dark:bg-ink-800"><div className="h-1 rounded-full bg-ember-500" style={{ width: `${Math.min(100, (info.usage / Math.max(1, info.quota)) * 100)}%` }} /></div>
          </div>
        </div>
      )}
      <p role="status" className="mt-2 text-xs text-ink-500 dark:text-ink-400">
        {offline === 'ready' ? 'Ready for offline editing and export on this device.' :
          offline === 'preparing' ? 'Preparing offline editing…' : 'Offline setup unavailable. Stay connected to reload or start an export.'}
      </p>
      {dialogs}
    </div>
  );
}
