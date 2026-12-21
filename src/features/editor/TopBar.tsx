import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Undo2, Redo2, Download, Cloud, CloudOff, Loader2, Check, Save, Keyboard, Pencil } from 'lucide-react';
import { useEditor, useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { sanitizeText } from '../../utils/format';
import { LogoMark } from '../../components/ui/Logo';

export function TopBar({ onExport, onSave, onShortcuts }: { onExport: () => void; onSave: () => void; onShortcuts: () => void }) {
  const project = useProject();
  const { undo, redo, apply, saveStatus } = useEditor();
  const canUndo = useEditor((s) => !!s.history?.past.length);
  const canRedo = useEditor((s) => !!s.history?.future.length);
  const { mode, setMode } = useSettings();
  const [editing, setEditing] = useState(false);
  if (!project) return null;
  const status = {
    saved: [<Check size={13} key="i" className="text-lagoon-400" />, 'Saved'],
    saving: [<Loader2 size={13} className="animate-spin" key="i" />, 'Saving…'],
    unsaved: [<Cloud size={13} key="i" />, 'Unsaved changes'],
    error: [<CloudOff size={13} className="text-red-400" key="i" />, 'Save failed'],
  }[saveStatus];
  const { width, height, fps } = project.settings;

  return (
    <header className="relative flex h-12 shrink-0 items-center gap-2 border-b border-ink-800 bg-ink-900 px-2 text-ink-100">
      <Link to="/app" aria-label="Back to dashboard" data-tip="Dashboard" data-tip-pos="bottom" className="flex h-9 items-center gap-1.5 rounded-lg px-1.5 text-ink-300 hover:bg-ink-800 hover:text-white"><ArrowLeft size={16} /><LogoMark size={22} /></Link>
      <div className="mx-1 h-5 w-px bg-ink-800" />
      {editing ? (
        <input autoFocus defaultValue={project.name} maxLength={80} aria-label="Project name"
          className="h-8 w-56 rounded-md border border-ink-700 bg-ink-850 px-2 text-sm outline-none focus:border-ember-500"
          onBlur={(e) => { const v = sanitizeText(e.target.value.trim(), 80); if (v && v !== project.name) apply((p) => ({ ...p, name: v })); setEditing(false); }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(false); }} />
      ) : (
        <button className="group flex max-w-[36vw] items-center gap-2 truncate rounded-md px-2 py-1 text-sm font-semibold tracking-tight hover:bg-ink-800" onClick={() => setEditing(true)} title="Rename">
          <span className="truncate">{project.name}</span><Pencil size={12} className="shrink-0 text-ink-500 opacity-0 transition group-hover:opacity-100" />
        </button>
      )}
      <span className="hidden rounded-md border border-ink-800 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-ink-400 md:inline" title="Project format">{width}×{height} · {fps} fps</span>
      <span className="hidden items-center gap-1.5 text-[11px] text-ink-400 sm:flex" aria-live="polite">{status[0]} {status[1]}</span>
      <div className="ml-auto flex items-center gap-1">
        <div className="mr-1 hidden rounded-lg bg-ink-950/60 p-0.5 text-[11px] font-medium md:flex" role="group" aria-label="Editor mode">
          {(['beginner', 'advanced'] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} data-tip={m === 'beginner' ? 'Essential controls only' : 'All controls, extra tracks'} data-tip-pos="bottom"
              className={`rounded-md px-2.5 py-1 capitalize transition ${mode === m ? 'bg-ink-700 text-white shadow-sm' : 'text-ink-400 hover:text-ink-200'}`}>{m}</button>
          ))}
        </div>
        <div className="flex items-center rounded-lg border border-ink-800 p-0.5">
          <button data-tip="Undo (Ctrl+Z)" data-tip-pos="bottom" aria-label="Undo" disabled={!canUndo} onClick={undo} className="grid h-8 w-8 place-items-center rounded-md text-ink-300 hover:bg-ink-800 hover:text-white disabled:opacity-30"><Undo2 size={16} /></button>
          <button data-tip="Redo (Ctrl+Shift+Z)" data-tip-pos="bottom" aria-label="Redo" disabled={!canRedo} onClick={redo} className="grid h-8 w-8 place-items-center rounded-md text-ink-300 hover:bg-ink-800 hover:text-white disabled:opacity-30"><Redo2 size={16} /></button>
        </div>
        <button data-tip="Save now (Ctrl+S)" data-tip-pos="bottom" aria-label="Save" onClick={onSave} className="grid h-9 w-9 place-items-center rounded-lg text-ink-300 hover:bg-ink-800 hover:text-white"><Save size={16} /></button>
        <button data-tip="Keyboard shortcuts (?)" data-tip-pos="bottom" aria-label="Keyboard shortcuts" onClick={onShortcuts} className="hidden h-9 w-9 place-items-center rounded-lg text-ink-300 hover:bg-ink-800 hover:text-white sm:grid"><Keyboard size={16} /></button>
        <button onClick={onExport} className="btn-primary ml-1 h-9 px-4 text-sm"><Download size={15} /> Export</button>
      </div>
    </header>
  );
}
