import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Film, HardDrive, Clock } from 'lucide-react';
import type { Project, AspectPreset } from '../../types/project';
import { ASPECT_PRESETS } from '../../types/project';
import { listProjects, storageInfo, type StorageInfo } from '../../services/storage';
import { createAndSaveProject } from '../../services/projects';
import { projectDuration } from '../../engine/timeline';
import { formatBytes, formatTime } from '../../utils/format';
import { LinkButton } from '../../components/ui/Button';

export default function Dashboard() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const nav = useNavigate();
  useEffect(() => { listProjects().then(setProjects).catch(() => setProjects([])); storageInfo().then(setInfo); }, []);

  const quick = async (a: AspectPreset) => {
    const p = await createAndSaveProject(`New ${a} project`, a);
    nav(`/app/editor/${p.id}`);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Welcome back</h1>
          <p className="mt-1 text-ink-500 dark:text-ink-400">Start something new or pick up where you left off.</p>
        </div>
        <LinkButton to="/app/new" variant="primary"><Plus size={18} /> New project</LinkButton>
      </div>

      <h2 className="mb-3 mt-10 text-sm font-semibold uppercase tracking-wider text-ink-400">Quick start</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(Object.keys(ASPECT_PRESETS) as AspectPreset[]).map((a) => {
          const { width, height, label } = ASPECT_PRESETS[a];
          const r = width / height;
          return (
            <button key={a} onClick={() => quick(a)} className="group flex items-center gap-4 rounded-2xl border border-ink-200 bg-white p-4 text-left transition hover:border-ember-500/60 dark:border-ink-800 dark:bg-ink-900">
              <span className="flex h-14 w-14 items-center justify-center">
                <span className="rounded-md border-2 border-ink-300 transition group-hover:border-ember-500 dark:border-ink-600" style={{ width: r >= 1 ? 52 : 52 * r, height: r >= 1 ? 52 / r : 52 }} />
              </span>
              <span><span className="block font-semibold">{a}</span><span className="text-xs text-ink-500 dark:text-ink-400">{label}</span></span>
            </button>
          );
        })}
      </div>

      <div className="mb-3 mt-10 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-400">Recent projects</h2>
        <Link to="/app/projects" className="text-sm text-ember-500">Manage all</Link>
      </div>
      {projects === null ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-ink-100 dark:bg-ink-900" />)}</div>
      ) : projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-ink-300 p-12 text-center dark:border-ink-700">
          <Film className="mx-auto mb-3 text-ink-400" />
          <p className="font-medium">No projects yet</p>
          <p className="mt-1 text-sm text-ink-500">Create your first project to start editing.</p>
          <LinkButton to="/app/new" variant="primary" className="mt-5">Create project</LinkButton>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {projects.slice(0, 8).map((p) => <ProjectCard key={p.id} p={p} />)}
        </div>
      )}

      {info?.supported && (
        <div className="mt-10 flex items-center gap-4 rounded-2xl border border-ink-200 p-4 text-sm dark:border-ink-800">
          <HardDrive size={18} className="text-ink-400" />
          <div className="flex-1">
            <div className="flex justify-between"><span>Browser storage used</span><span className="tabular-nums text-ink-400">{formatBytes(info.usage)} of {formatBytes(info.quota)}</span></div>
            <div className="mt-2 h-1.5 rounded-full bg-ink-100 dark:bg-ink-800"><div className="brand-gradient h-1.5 rounded-full" style={{ width: `${Math.min(100, (info.usage / Math.max(1, info.quota)) * 100)}%` }} /></div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ProjectCard({ p, actions }: { p: Project; actions?: React.ReactNode }) {
  const r = p.settings.width / p.settings.height;
  return (
    <div className="group overflow-hidden rounded-2xl border border-ink-200 bg-white transition hover:border-ember-500/60 dark:border-ink-800 dark:bg-ink-900">
      <Link to={`/app/editor/${p.id}`} className="block">
        <div className="flex aspect-video items-center justify-center bg-ink-950">
          {p.thumbnail ? <img src={p.thumbnail} alt="" className="h-full object-contain" style={{ aspectRatio: r }} /> : <Film className="text-ink-600" />}
        </div>
        <div className="p-4">
          <p className="truncate font-medium">{p.name}</p>
          <p className="mt-1 flex items-center gap-2 text-xs text-ink-500 dark:text-ink-400">
            <Clock size={12} /> {formatTime(projectDuration(p))} · {p.settings.width}×{p.settings.height} · {new Date(p.updatedAt).toLocaleDateString()}
          </p>
        </div>
      </Link>
      {actions && <div className="flex gap-1 border-t border-ink-200 p-2 dark:border-ink-800">{actions}</div>}
    </div>
  );
}
