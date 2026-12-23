import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Undo2, Redo2, Download, Cloud, CloudOff, Loader2, Check, Save, Keyboard, Pencil, MoreHorizontal, Settings, Home, SlidersHorizontal, Gauge } from 'lucide-react';
import { useEditor, useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { useWorkspace } from '../../stores/workspaceStore';
import { sanitizeText } from '../../utils/format';
import { LogoMark } from '../../components/ui/Logo';
import { DropdownMenu } from '../../components/ui/Menu';
import { useMinWidth, type Layout } from '../../hooks/useBreakpoint';

export function TopBar({ onExport, onSave, onShortcuts, layout = 'desktop' }: { onExport: () => void; onSave: () => void; onShortcuts: () => void; layout?: Layout }) {
  const project = useProject();
  const nav = useNavigate();
  const { undo, redo, apply, saveStatus } = useEditor();
  const canUndo = useEditor((s) => !!s.history?.past.length);
  const canRedo = useEditor((s) => !!s.history?.future.length);
  const { mode, setMode } = useSettings();
  const { inspectorOpen, setInspectorOpen, setToolOpen } = useWorkspace();
  const wide = useMinWidth(1024);
  const [editing, setEditing] = useState(false);
  if (!project) return null;
  const status = {
    saved: [<Check size={13} key="i" className="text-lagoon-400" />, 'Saved'],
    saving: [<Loader2 size={13} className="animate-spin" key="i" />, 'Saving…'],
    unsaved: [<Cloud size={13} key="i" />, 'Unsaved changes'],
    error: [<CloudOff size={13} className="text-red-400" key="i" />, 'Save failed'],
  }[saveStatus];
  const { width, height, fps } = project.settings;
  const phone = layout === 'phone';
  const iconBtn = 'grid h-9 w-9 place-items-center rounded-md text-ink-300 hover:bg-ink-800 hover:text-white disabled:opacity-30';

  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center gap-1.5 border-b border-ink-800 bg-ink-900 px-1.5 text-ink-100 sm:px-2" style={{ paddingTop: 'var(--safe-t)' }}>
      <Link to="/app" aria-label="Back to dashboard" data-tip="Home" data-tip-pos="bottom" className="flex h-9 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-ink-300 hover:bg-ink-800 hover:text-white"><ArrowLeft size={16} />{!phone && <LogoMark size={20} />}</Link>
      <div className="h-5 w-px shrink-0 bg-ink-800" />
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {editing ? (
          <input autoFocus defaultValue={project.name} maxLength={80} aria-label="Project name"
            className="h-8 w-full max-w-64 rounded-md border border-ink-700 bg-ink-850 px-2 text-sm outline-none focus:border-ember-500"
            onBlur={(e) => { const v = sanitizeText(e.target.value.trim(), 80); if (v && v !== project.name) apply((p) => ({ ...p, name: v })); setEditing(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(false); }} />
        ) : (
          <button className="group flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] font-semibold tracking-tight hover:bg-ink-800" onClick={() => setEditing(true)} title="Rename project">
            <span className="truncate">{project.name}</span><Pencil size={11} className="shrink-0 text-ink-500 opacity-0 transition group-hover:opacity-100" />
          </button>
        )}
        <span className="hidden shrink-0 rounded border border-ink-800 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-ink-400 lg:inline" title="Project format">{width}×{height} · {fps} fps</span>
        <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-ink-400" aria-live="polite" title={String(status[1])}>{status[0]}<span className={phone ? 'sr-only' : 'hidden sm:inline'}>{status[1]}</span></span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {layout === 'desktop' && (
          <div className="mr-1 flex rounded-md bg-ink-950 p-0.5 text-[11px] font-medium" role="group" aria-label="Editor mode">
            {(['beginner', 'advanced'] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} data-tip={m === 'beginner' ? 'Essential controls only' : 'All controls, extra tracks'} data-tip-pos="bottom"
                className={`rounded px-2.5 py-1 capitalize transition-colors ${mode === m ? 'bg-ink-700 text-white' : 'text-ink-400 hover:text-ink-200'}`}>{m}</button>
            ))}
          </div>
        )}
        <div className="flex items-center">
          <button data-tip="Undo (Ctrl+Z)" data-tip-pos="bottom" aria-label="Undo" disabled={!canUndo} onClick={undo} className={iconBtn}><Undo2 size={16} /></button>
          <button data-tip="Redo (Ctrl+Shift+Z)" data-tip-pos="bottom" aria-label="Redo" disabled={!canRedo} onClick={redo} className={iconBtn}><Redo2 size={16} /></button>
        </div>
        {layout === 'tablet' && !wide && (
          <button aria-label="Properties" aria-pressed={inspectorOpen} data-tip="Properties of the selected clip" data-tip-pos="bottom" onClick={() => { setToolOpen(false); setInspectorOpen(!inspectorOpen); }}
            className={`${iconBtn} ${inspectorOpen ? 'bg-ink-800 text-ember-300' : ''}`}><SlidersHorizontal size={16} /></button>
        )}
        {layout === 'desktop' && <button data-tip="Save now (Ctrl+S)" data-tip-pos="bottom" aria-label="Save" onClick={onSave} className={iconBtn}><Save size={16} /></button>}
        {layout === 'desktop' && <button data-tip="Keyboard shortcuts (?)" data-tip-pos="bottom" aria-label="Keyboard shortcuts" onClick={onShortcuts} className={iconBtn}><Keyboard size={16} /></button>}
        <DropdownMenu label="Project menu" className={iconBtn} items={[
          { label: 'Save now', icon: <Save size={14} />, shortcut: 'Ctrl+S', onSelect: onSave },
          { label: 'Keyboard shortcuts', icon: <Keyboard size={14} />, shortcut: '?', onSelect: onShortcuts },
          { label: mode === 'beginner' ? 'Switch to Advanced mode' : 'Switch to Beginner mode', icon: <Gauge size={14} />, onSelect: () => setMode(mode === 'beginner' ? 'advanced' : 'beginner') },
          'separator',
          { label: 'Home', icon: <Home size={14} />, onSelect: () => nav('/app') },
          { label: 'Settings', icon: <Settings size={14} />, onSelect: () => nav('/app/settings') },
        ]}><MoreHorizontal size={17} /></DropdownMenu>
        <button onClick={onExport} aria-label="Export" className="btn-primary ml-0.5 h-8 px-3 text-[13px]"><Download size={15} />{phone ? null : ' Export'}</button>
      </div>
    </header>
  );
}
