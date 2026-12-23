import { create } from 'zustand';
import type { Project } from '../types/project';
import { groupMembers } from '../engine/timeline';
import { createHistory, pushHistory, redo, replacePresent, undo, type History } from '../engine/history';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

interface EditorState {
  history: History<Project> | null;
  selectedClipId: string | null;
  /** All selected clips (multi-select with Shift/Ctrl). Always contains selectedClipId when set. */
  selectedIds: string[];
  snapping: boolean;
  /** Ripple editing: trims and deletes shift later clips on the same track so no gaps open. */
  ripple: boolean;
  pxPerSec: number;
  saveStatus: SaveStatus;
  load: (p: Project) => void;
  /** Put back undo/redo steps saved before a reload (keeps the current present). */
  restoreHistory: (past: Project[], future: Project[]) => void;
  /** Apply a change. commit=false updates without an undo step (live dragging). */
  apply: (fn: (p: Project) => Project, commit?: boolean) => void;
  /** Turn the current state into one undo step relative to `before` (end of a drag). */
  commitFrom: (before: Project) => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null) => void;
  /** Add/remove a clip from the selection (Shift/Ctrl-click). */
  toggleSelect: (id: string) => void;
  selectMany: (ids: string[]) => void;
  setSnapping: (on: boolean) => void;
  setRipple: (on: boolean) => void;
  setZoom: (pxPerSec: number) => void;
  setSaveStatus: (s: SaveStatus) => void;
  reset: () => void;
}

export const useEditor = create<EditorState>((set, get) => ({
  history: null,
  selectedClipId: null,
  selectedIds: [],
  snapping: true,
  ripple: false,
  pxPerSec: 60,
  saveStatus: 'saved',
  load: (p) => set({ history: createHistory(p), selectedClipId: null, selectedIds: [], saveStatus: 'saved' }),
  restoreHistory: (past, future) => { const h = get().history; if (h) set({ history: { past, present: h.present, future } }); },
  apply: (fn, commit = true) => {
    const h = get().history;
    if (!h) return;
    const next = fn(h.present);
    if (next === h.present) return;
    set({ history: commit ? pushHistory(h, next) : replacePresent(h, next), saveStatus: 'unsaved' });
  },
  commitFrom: (before) => {
    const h = get().history;
    if (!h || before === h.present) return;
    set({ history: { past: [...h.past, before].slice(-100), present: h.present, future: [] }, saveStatus: 'unsaved' });
  },
  undo: () => { const h = get().history; if (h?.past.length) set({ history: undo(h), saveStatus: 'unsaved' }); },
  redo: () => { const h = get().history; if (h?.future.length) set({ history: redo(h), saveStatus: 'unsaved' }); },
  select: (id) => {
    const p = get().history?.present;
    const ids = id && p ? groupMembers(p, id) : id ? [id] : [];
    set({ selectedClipId: id, selectedIds: ids.length ? ids : id ? [id] : [] });
  },
  toggleSelect: (id) => {
    const cur = get().selectedIds;
    const p = get().history?.present;
    const members = p ? groupMembers(p, id) : [id];
    const next = cur.includes(id) ? cur.filter((x) => !members.includes(x)) : [...cur, ...members.filter((m) => !cur.includes(m))];
    set({ selectedIds: next, selectedClipId: next.includes(id) ? id : next[next.length - 1] ?? null });
  },
  selectMany: (ids) => set({ selectedIds: ids, selectedClipId: ids[ids.length - 1] ?? null }),
  setSnapping: (snapping) => set({ snapping }),
  setRipple: (ripple) => set({ ripple }),
  setZoom: (pxPerSec) => set({ pxPerSec: Math.min(400, Math.max(8, pxPerSec)) }),
  setSaveStatus: (saveStatus) => set({ saveStatus }),
  reset: () => set({ history: null, selectedClipId: null, selectedIds: [] }),
}));

export const useProject = () => useEditor((s) => s.history?.present ?? null);
