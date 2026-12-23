import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2, SlidersHorizontal } from 'lucide-react';
import { PreviewEngine } from '../../engine/preview';
import { getMedia, getProject, purgeOrphanMedia, saveProject } from '../../services/storage';
import { isValidProject, migrateProject } from '../../services/projects';
import { loadUndo, saveUndo } from '../../services/undoStore';
import { useEditor, useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { useApplyTheme } from '../../hooks/useTheme';
import { EngineContext } from '../../features/editor/context';
import { TopBar } from '../../features/editor/TopBar';
import { LeftPanel, ToolContent, ToolRail } from '../../features/editor/LeftPanel';
import { TOOL_TABS } from '../../features/editor/toolTabs';
import { Sheet } from '../../components/ui/Sheet';
import { useLayout, useMinWidth } from '../../hooks/useBreakpoint';
import { useWorkspace, type ToolTab } from '../../stores/workspaceStore';
import { Inspector } from '../../features/editor/Inspector';
import { Preview } from '../../features/editor/Preview';
import { Timeline } from '../../features/timeline/Timeline';
import { ExportDialog } from '../../features/exports/ExportDialog';
import { deleteSelected, duplicateSelected, groupSelected, jumpEdit, selectAll, splitAtPlayhead, ungroupSelected } from '../../features/editor/actions';
import { projectDuration } from '../../engine/timeline';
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
  const layout = useLayout();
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
        const undo = loadUndo(p.id, p.updatedAt);
        if (undo) useEditor.getState().restoreHistory(undo.past.map(migrateProject), undo.future.map(migrateProject));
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
      const at = Date.now();
      await saveProject({ ...p, updatedAt: at });
      const h = useEditor.getState().history;
      if (h && h.present === p) saveUndo(p.id, at, h);
      if (useEditor.getState().history?.present === p) useEditor.getState().setSaveStatus('saved');
      else useEditor.getState().setSaveStatus('unsaved');
    } catch (e) {
      useEditor.getState().setSaveStatus('error');
      const full = e instanceof Error && e.name === 'QuotaExceededError';
      toast.error(full ? 'Browser storage is full, so the latest changes are not saved. Free space (Settings or delete old projects), then retry.' : 'Could not save the project. Your changes are still open here.', { label: 'Retry save', run: () => window.dispatchEvent(new Event('apni:retry-save')) });
    }
  }, []);
  useEffect(() => {
    const retry = () => { void save(); };
    window.addEventListener('apni:retry-save', retry);
    return () => window.removeEventListener('apni:retry-save', retry);
  }, [save]);

  // never lose work silently: warn before leaving while changes are not stored
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const st = useEditor.getState().saveStatus;
      if (st === 'unsaved' || st === 'saving' || st === 'error') { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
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
      else if (mod && e.key.toLowerCase() === 'g') { e.preventDefault(); if (e.shiftKey) ungroupSelected(); else groupSelected(); }
      else if (!mod && e.key.toLowerCase() === 'r') { st.setRipple(!st.ripple); toast.info(st.ripple ? 'Ripple editing off' : 'Ripple editing on: trims and deletes close gaps'); }
      else if (!mod && e.key.toLowerCase() === 'n') { st.setSnapping(!st.snapping); toast.info(st.snapping ? 'Snapping off' : 'Snapping on'); }
      else if (e.key === 'ArrowUp' && !mod) { e.preventDefault(); jumpEdit(engine, -1); }
      else if (e.key === 'ArrowDown' && !mod) { e.preventDefault(); jumpEdit(engine, 1); }
      else if (e.key === 'End') { const p = st.history?.present; if (p) engine.seek(projectDuration(p)); }
      else if (e.key === '?') { setShortcutsOpen(true); }
      else if (!mod && e.key.toLowerCase() === 's') { splitAtPlayhead(engine); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { deleteSelected(e.shiftKey || st.ripple); }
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
        <TopBar layout={layout} onExport={() => { engine.pause(); setExportOpen(true); }} onSave={save} onShortcuts={() => setShortcutsOpen(true)} />
        {layout === 'desktop' ? <DesktopWorkspace /> : layout === 'tablet' ? <TabletWorkspace /> : <PhoneWorkspace />}
        <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
        <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    </EngineContext.Provider>
  );
}

/** Drag handle between the workspace and the timeline (desktop / tablet). */
function TimelineResizer() {
  const setH = useWorkspace((s) => s.setTimelineH);
  return (
    <div role="separator" aria-orientation="horizontal" aria-label="Resize timeline" tabIndex={0}
      onKeyDown={(e) => { const h = useWorkspace.getState().timelineH; if (e.key === 'ArrowUp') setH(h + 20); if (e.key === 'ArrowDown') setH(h - 20); }}
      onPointerDown={(e) => {
        const y0 = e.clientY, h0 = useWorkspace.getState().timelineH;
        const max = window.innerHeight - 260;
        const move = (ev: PointerEvent) => setH(Math.min(max, h0 + (y0 - ev.clientY)));
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.style.cursor = ''; };
        document.body.style.cursor = 'row-resize';
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      }}
      className="group relative z-10 h-1.5 shrink-0 cursor-row-resize bg-ink-950 outline-none focus-visible:bg-ember-500/60">
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-ink-800 transition-colors group-hover:bg-ember-500/70" />
    </div>
  );
}

function DesktopWorkspace() {
  const h = useWorkspace((s) => s.timelineH);
  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-[340px_minmax(0,1fr)_304px]">
        <aside className="min-h-0 border-r border-ink-800 bg-ink-900" aria-label="Tools panel"><LeftPanel /></aside>
        <section className="min-h-0 min-w-0" aria-label="Preview"><Preview /></section>
        <aside className="min-h-0 border-l border-ink-800 bg-ink-900" aria-label="Properties"><Inspector /></aside>
      </div>
      <TimelineResizer />
      <div className="shrink-0 border-t border-ink-800" style={{ height: h }}><Timeline /></div>
    </>
  );
}

function TabletWorkspace() {
  const { tool, toolOpen, setTool, setToolOpen, inspectorOpen, setInspectorOpen } = useWorkspace();
  const wide = useMinWidth(1024); // tablet landscape: inspector stays docked
  const h = useWorkspace((s) => s.timelineH);
  return (
    <div className="flex min-h-0 flex-1">
      <ToolRail active={toolOpen ? tool : null} onPick={(t) => { if (toolOpen && t === tool) setToolOpen(false); else { setTool(t); setToolOpen(true); } }} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1">
          <section className="relative min-h-0 min-w-0 flex-1" aria-label="Preview">
            <Preview />
            <Sheet open={toolOpen} side="left" title={TOOL_TABS.find((t) => t.id === tool)?.label ?? 'Tools'} onClose={() => setToolOpen(false)}><ToolContent tab={tool} /></Sheet>
            {!wide && <Sheet open={inspectorOpen} side="right" title="Properties" onClose={() => setInspectorOpen(false)}><Inspector /></Sheet>}
          </section>
          {wide && <aside className="min-h-0 w-[288px] shrink-0 border-l border-ink-800 bg-ink-900" aria-label="Properties"><Inspector /></aside>}
        </div>
        <TimelineResizer />
        <div className="shrink-0 border-t border-ink-800" style={{ height: Math.min(h, 360) }}><Timeline /></div>
      </div>
    </div>
  );
}

function PhoneWorkspace() {
  const { tool, toolOpen, setTool, setToolOpen, inspectorOpen, setInspectorOpen } = useWorkspace();
  const hasSel = useEditor((s) => !!s.selectedClipId);
  const open = (t: ToolTab) => { setInspectorOpen(false); if (toolOpen && t === tool) setToolOpen(false); else { setTool(t); setToolOpen(true); } };
  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <section className="min-h-[200px] flex-1" aria-label="Preview"><Preview /></section>
        <div className="h-[min(38dvh,300px)] shrink-0 border-t border-ink-800"><Timeline /></div>
        <Sheet open={toolOpen} side="bottom" title={TOOL_TABS.find((t) => t.id === tool)?.label ?? 'Tools'} onClose={() => setToolOpen(false)} className="h-[62%]"><ToolContent tab={tool} /></Sheet>
        <Sheet open={inspectorOpen} side="bottom" title="Properties" onClose={() => setInspectorOpen(false)} className="h-[62%]"><Inspector /></Sheet>
      </div>
      <nav aria-label="Editor tools" className="pb-safe scrollbar-none flex shrink-0 overflow-x-auto border-t border-ink-800 bg-ink-900">
        <button onClick={() => { setToolOpen(false); setInspectorOpen(!inspectorOpen); }} aria-pressed={inspectorOpen}
          className={`relative flex h-14 min-w-[64px] shrink-0 flex-col items-center justify-center gap-0.5 border-r border-ink-800 px-2 text-[10px] font-medium ${inspectorOpen ? 'text-ember-400' : hasSel ? 'text-ink-100' : 'text-ink-400'}`}>
          <SlidersHorizontal size={19} strokeWidth={1.75} />Edit{hasSel && !inspectorOpen && <span className="absolute right-4 top-2.5 h-1.5 w-1.5 rounded-full bg-ember-500" aria-hidden />}
        </button>
        {TOOL_TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => open(id)} aria-pressed={toolOpen && tool === id}
            className={`flex h-14 min-w-[64px] shrink-0 flex-col items-center justify-center gap-0.5 px-2 text-[10px] font-medium ${toolOpen && tool === id ? 'text-ember-400' : 'text-ink-400'}`}>
            <Icon size={19} strokeWidth={1.75} />{label}
          </button>
        ))}
      </nav>
    </>
  );
}
