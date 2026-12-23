import { useEffect, useState } from 'react';
import { Search, FileUp, Loader2, Plus } from 'lucide-react';
import type { Project } from '../../types/project';
import { listProjects } from '../../services/storage';
import { Button, LinkButton } from '../../components/ui/Button';
import { ProjectCard } from '../../features/dashboard/ProjectCard';
import { useProjectActions } from '../../features/dashboard/useProjectActions';

type Sort = 'edited' | 'name' | 'created';

export default function Projects() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('edited');
  const refresh = () => { listProjects().then(setProjects).catch(() => setProjects([])); };
  useEffect(refresh, []);
  const { actions, dialogs, busy } = useProjectActions(refresh);

  const list = (projects ?? [])
    .filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt));
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Projects</h1>
        <div className="flex gap-2">
          <Button onClick={actions.importBackup} disabled={busy === 'import'}>{busy === 'import' ? <Loader2 size={15} className="animate-spin" /> : <FileUp size={15} />} Import backup</Button>
          <LinkButton to="/app/new" variant="primary"><Plus size={16} /> New</LinkButton>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" /><input aria-label="Search projects" className="field pl-9" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select aria-label="Sort projects" className="field w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="edited">Last edited</option><option value="created">Newest</option><option value="name">Name</option>
        </select>
      </div>
      {projects && list.length === 0 && <p className="mt-10 text-center text-sm text-ink-500">{projects.length ? 'No projects match your search.' : 'No projects yet.'}</p>}
      <div className="mt-5 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4">
        {list.map((p) => <ProjectCard key={p.id} p={p} actions={actions} busy={busy === p.id} />)}
      </div>
      {dialogs}
    </div>
  );
}
