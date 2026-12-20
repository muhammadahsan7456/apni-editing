import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Undo2, Redo2, Download, Cloud, CloudOff, Loader2, Check, Save } from 'lucide-react';
import { useEditor, useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { sanitizeText } from '../../utils/format';
import { LogoMark } from '../../components/ui/Logo';

export function TopBar({ onExport, onSave }: { onExport: () => void; onSave: () => void }) {
  const project = useProject();
  const { undo, redo, apply, saveStatus } = useEditor();
  const canUndo = useEditor((s) => !!s.history?.past.length);
  const canRedo = useEditor((s) => !!s.history?.future.length);
  const { mode, setMode } = useSettings();
  const [editing, setEditing] = useState(false);
  if (!project) return null;
  const status = {
    saved: [<Check size={14} key="i" />, 'Saved'],
    saving: [<Loader2 size={14} className="animate-spin" key="i" />, 'Saving…'],
    unsaved: [<Cloud size={14} key="i" />, 'Unsaved changes'],
    error: [<CloudOff size={14} className="text-red-400" key="i" />, 'Save failed'],
  }[saveStatus];

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-ink-800 bg-ink-900 px-3 text-ink-100">
      <Link to="/app" aria-label="Back to dashboard" className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-ink-800"><ArrowLeft size={18} /><LogoMark size={24} /></Link>
      {editing ? (
        <input autoFocus defaultValue={project.name} maxLength={80} aria-label="Project name"
          className="h-8 w-48 rounded-md border border-ink-700 bg-ink-850 px-2 text-sm outline-none focus:border-ember-500"
          onBlur={(e) => { const v = sanitizeText(e.target.value.trim(), 80); if (v && v !== project.name) apply((p) => ({ ...p, name: v })); setEditing(false); }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(false); }} />
      ) : (
        <button className="max-w-[40vw] truncate rounded-md px-2 py-1 text-sm font-medium hover:bg-ink-800" onClick={() => setEditing(true)} title="Rename">{project.name}</button>
      )}
      <span className="hidden items-center gap-1 text-xs text-ink-400 sm:flex" aria-live="polite">{status[0]} {status[1]}</span>
      <div className="ml-auto flex items-center gap-1">
        <div className="mr-2 hidden rounded-lg border border-ink-700 p-0.5 text-xs md:flex" role="group" aria-label="Editor mode">
          {(['beginner', 'advanced'] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className={`rounded-md px-2.5 py-1 capitalize ${mode === m ? 'bg-ink-700 text-white' : 'text-ink-400'}`}>{m}</button>
          ))}
        </div>
        <button title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={undo} className="rounded-lg p-2 hover:bg-ink-800 disabled:opacity-30"><Undo2 size={18} /></button>
        <button title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo} onClick={redo} className="rounded-lg p-2 hover:bg-ink-800 disabled:opacity-30"><Redo2 size={18} /></button>
        <button title="Save now (Ctrl+S)" aria-label="Save" onClick={onSave} className="rounded-lg p-2 hover:bg-ink-800"><Save size={18} /></button>
        <button onClick={onExport} className="brand-gradient ml-1 inline-flex h-9 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-ink-950"><Download size={16} /> Export</button>
      </div>
    </header>
  );
}
