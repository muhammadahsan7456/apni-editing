import { Link, useNavigate } from 'react-router-dom';
import { Archive, Copy, ExternalLink, Film, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import type { Project } from '../../types/project';
import { projectDuration } from '../../engine/timeline';
import { formatTime, relativeTime } from '../../utils/format';
import { DropdownMenu } from '../../components/ui/Menu';
import type { useProjectActions } from './useProjectActions';

export function ProjectCard({ p, actions, busy }: { p: Project; actions?: ReturnType<typeof useProjectActions>['actions']; busy?: boolean }) {
  const nav = useNavigate();
  const r = p.settings.width / p.settings.height;
  const media = p.assets.filter((a) => a.kind !== 'lut' && a.kind !== 'font').length;
  const clips = p.tracks.reduce((n, t) => n + t.clips.length, 0);
  const dur = projectDuration(p);
  return (
    <div className={`group relative overflow-hidden rounded-lg border border-ink-200 bg-white transition-colors hover:border-ink-400 dark:border-ink-800 dark:bg-ink-900 dark:hover:border-ink-600 ${busy ? 'opacity-60' : ''}`}>
      <Link to={`/app/editor/${p.id}`} className="block" aria-label={`Open ${p.name}`}>
        <div className="relative flex aspect-video items-center justify-center bg-ink-950">
          {p.thumbnail ? <img src={p.thumbnail} alt="" className="h-full object-contain" style={{ aspectRatio: r }} /> : <Film className="text-ink-600" size={22} />}
          {dur > 0 && <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-white">{formatTime(dur)}</span>}
          <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-ink-100">{p.settings.width}×{p.settings.height}</span>
        </div>
        <div className="px-3 pb-3 pt-2.5 pr-10">
          <p className="truncate text-sm font-medium text-ink-900 dark:text-ink-100" title={p.name}>{p.name}</p>
          <p className="mt-0.5 truncate text-[11px] text-ink-500 dark:text-ink-400">Edited {relativeTime(p.updatedAt)} · {p.settings.fps} fps · {media} media · {clips} clip{clips === 1 ? '' : 's'}</p>
        </div>
      </Link>
      {actions && (
        <DropdownMenu label={`Project actions for ${p.name}`} className="absolute bottom-2.5 right-1.5 grid h-8 w-8 place-items-center rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-900 dark:hover:bg-ink-800 dark:hover:text-white"
          items={[
            { label: 'Open', icon: <ExternalLink size={14} />, onSelect: () => nav(`/app/editor/${p.id}`) },
            { label: 'Rename', icon: <Pencil size={14} />, onSelect: () => actions.rename(p) },
            { label: 'Duplicate', icon: <Copy size={14} />, onSelect: () => void actions.duplicate(p) },
            { label: 'Back up (.apni)', icon: <Archive size={14} />, onSelect: () => void actions.backup(p) },
            'separator',
            { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onSelect: () => actions.remove(p) },
          ]}>
          <MoreHorizontal size={16} />
        </DropdownMenu>
      )}
    </div>
  );
}
