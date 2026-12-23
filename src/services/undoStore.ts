/**
 * Undo history that survives a reload: after each successful save the last undo/redo steps are
 * kept in localStorage (small: project JSON only, never media). They are used only when the
 * saved project is exactly the one the history belongs to.
 */
import type { Project } from '../types/project';
import type { History } from '../engine/history';

const KEY = (id: string) => `apni:history:${id}`;
const MAX_STEPS = 30;
const MAX_BYTES = 1_500_000;

export function saveUndo(id: string, savedAt: number, h: History<Project>) {
  try {
    let past = h.past.slice(-MAX_STEPS), future = h.future.slice(0, MAX_STEPS);
    let json = JSON.stringify({ at: savedAt, past, future });
    while (json.length > MAX_BYTES && (past.length || future.length)) {
      past = past.slice(Math.ceil(past.length / 2)); future = future.slice(0, Math.floor(future.length / 2));
      json = JSON.stringify({ at: savedAt, past, future });
    }
    localStorage.setItem(KEY(id), json);
  } catch { /* storage full or blocked: undo still works for this session */ }
}

export function loadUndo(id: string, savedAt: number): { past: Project[]; future: Project[] } | null {
  try {
    const raw = localStorage.getItem(KEY(id));
    if (!raw) return null;
    const v = JSON.parse(raw) as { at: number; past: Project[]; future: Project[] };
    if (v.at !== savedAt || !Array.isArray(v.past) || !Array.isArray(v.future)) return null;
    return { past: v.past, future: v.future };
  } catch { return null; }
}

export function clearUndo(id: string) {
  try { localStorage.removeItem(KEY(id)); } catch { /* ignore */ }
}
