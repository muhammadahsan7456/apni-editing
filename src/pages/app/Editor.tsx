import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2, PanelLeft, SlidersHorizontal } from 'lucide-react';
import { PreviewEngine } from '../../engine/preview';
import { getMedia, getProject, purgeOrphanMedia, saveProject } from '../../services/storage';
import { isValidProject, migrateProject } from '../../services/projects';
import { useEditor, useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { useApplyTheme } from '../../hooks/useTheme';
import { EngineContext } from '../../features/editor/context';
import { TopBar } from '../../features/editor/TopBar';
import { LeftPanel } from '../../features/editor/LeftPanel';
import { Inspector } from '../../features/editor/Inspector';
import { Preview } from '../../features/editor/Preview';
import { Timeline } from '../../features/timeline/Timeline';
import { ExportDialog } from '../../features/exports/ExportDialog';
import { deleteSelected, duplicateSelected, selectAll, splitAtPlayhead } from '../../features/editor/actions';
import { ShortcutsDialog } from '../../features/editor/ShortcutsDialog';
import { toast } from '../../components/ui/toastStore';

export default function EditorPage() {
  useApplyTheme(true);
  const { id } = useParams();
  const nav = useNavigate();
  const load = useEditor((s) => s.load);
  const reset = useEditor((s) => s.reset);
  const project = useProject();
  const autosave = useSettings((s) => s.autosave);
  const [error, setError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'tools' | 'props'>('tools');
  const engine = useMemo(() => new PreviewEngine(getMedia), []);

  // load project
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const p = id ? await getProject(id) : undefined;
        if (!alive) return;
        if (!p || !isValidProject(p)) { setError('This project could not be found in this browser.'); return; }
        load(migrateProject(p));
        purgeOrphanMedia(p).catch(() => {});
      } catch {
        setError('Could not open browser storage. Private/incognito windows may block it.');
      }
    })();
    return () => { alive = false; reset(); engine.destroy(); };
  }, [id, load, reset, engine]);

  // feed the preview engine
  useEffect(() => { if (project) engine.setProject(project); }, [project, engine]);

  // save
  const save = useCallback(async () => {
    const p = useEditor.getState().history?.present;
    if (!p) return;
    useEditor.getState().setSaveStatus('saving');
    try {
      await saveProject({ ...p, updatedAt: Date.now() });
      if (useEditor.getState().history?.present === p) useEditor.getState().setSaveStatus('saved');
      else useEditor.getState().setSaveStatus('unsaved');
    } catch (e) {
      useEditor.getState().setSaveStatus('error');
      toast.error(e instanceof Error && e.name === 'QuotaExceededError' ? 'Browser storage is full. Delete old projects in Settings.' : 'Could not save the project.');
    }
  }, []);

  // autosave (debounced) + save on tab hide
  const timer = useRef<number>(0);
  useEffect(() => {
    if (!project || !autosave) return;
    if (useEditor.getState().saveStatus !== 'unsaved') return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(save, 800);
    return () => clearTimeout(timer.current);
  }, [project, autosave, save]);
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden' && useEditor.getState().saveStatus === 'unsaved') save(); };
    const onBeforeUnload = (e: BeforeUnloadEvent) => { if (useEditor.getState().saveStatus === 'unsaved') { save(); e.preventDefault(); } };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('beforeunload', onBeforeUnload); };
  }, [save]);

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]') || exportOpen || shortcutsOpen) return;
      const mod = e.ctrlKey || e.metaKey;
      const fps = useEditor.getState().history?.present.settings.fps ?? 30;
      const st = useEditor.getState();
      if (e.code === 'Space') { e.preventDefault(); engine.toggle(); }
      else if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); st.undo(); }
      else if ((mod && e.key.toLowerCase() === 'z' && e.shiftKey) || (mod && e.key.toLowerCase() === 'y')) { e.preventDefault(); st.redo(); }
      else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
      else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); }
      else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); selectAll(); }
      else if (e.key === '?') { setShortcutsOpen(true); }
      else if (!mod && e.key.toLowerCase() === 's') { splitAtPlayhead(engine); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { deleteSelected(e.shiftKey); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); engine.seek(engine.currentTime - (e.shiftKey ? 1 : 1 / fps)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); engine.seek(engine.currentTime + (e.shiftKey ? 1 : 1 / fps)); }
      else if (e.key === 'Home') engine.seek(0);
      else if (e.key === '+' || e.key === '=') st.setZoom(st.pxPerSec * 1.25);
      else if (e.key === '-') st.setZoom(st.pxPerSec / 1.25);
      else if (e.key === 'Escape') st.select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, save, exportOpen, shortcutsOpen]);

  if (error) return (
    <div className="flex h-screen flex-col items-center justify-center gap-4 bg-ink-950 text-ink-200">
      <p>{error}</p><button className="text-ember-400" onClick={() => nav('/app')}>Back to dashboard</button>
    </div>
  );
  if (!project) return <div className="flex h-screen items-center justify-center bg-ink-950 text-ink-400"><Loader2 className="animate-spin" /></div>;

  return (
    <EngineContext.Provider value={engine}>
      <div className="flex h-[100dvh] flex-col overflow-hidden bg-ink-950 text-ink-100">
        <TopBar onExport={() => { engine.pause(); setExportOpen(true); }} onSave={save} onShortcuts={() => setShortcutsOpen(true)} />
        {/* Desktop: 3 columns. Mobile/tablet: preview + switchable panel. */}
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[340px_minmax(0,1fr)_300px] lg:grid-rows-1">
          <aside className="hidden min-h-0 border-r border-ink-800 bg-ink-900 lg:block"><LeftPanel /></aside>
          <section className="min-h-0 min-w-0"><Preview /></section>
          <aside className="hidden min-h-0 border-l border-ink-800 bg-ink-900 lg:block"><Inspector /></aside>
          <div className="flex h-64 min-h-0 flex-col border-t border-ink-800 bg-ink-900 lg:hidden">
            <div className="flex border-b border-ink-800 text-xs">
              <button onClick={() => setMobilePanel('tools')} aria-pressed={mobilePanel === 'tools'} className={`flex flex-1 items-center justify-center gap-1 py-2 ${mobilePanel === 'tools' ? 'text-ember-400' : 'text-ink-400'}`}><PanelLeft size={14} /> Tools</button>
              <button onClick={() => setMobilePanel('props')} aria-pressed={mobilePanel === 'props'} className={`flex flex-1 items-center justify-center gap-1 py-2 ${mobilePanel === 'props' ? 'text-ember-400' : 'text-ink-400'}`}><SlidersHorizontal size={14} /> Edit selected</button>
            </div>
            <div className="min-h-0 flex-1">{mobilePanel === 'tools' ? <LeftPanel /> : <Inspector />}</div>
          </div>
        </div>
        <div className="h-[34vh] min-h-[190px] shrink-0 border-t border-ink-800"><Timeline /></div>
        <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
        <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    </EngineContext.Provider>
  );
}
