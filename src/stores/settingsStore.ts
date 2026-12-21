import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Adjustments } from '../types/project';

/** A saved colour look (all grading values except the project-specific LUT). */
export interface Look { id: string; name: string; adjustments: Omit<Adjustments, 'lutAssetId'> }

export type Theme = 'dark' | 'light' | 'system';
export type EditorMode = 'beginner' | 'advanced';

interface SettingsState {
  theme: Theme;
  mode: EditorMode;
  autosave: boolean;
  defaultExport: '720p' | '1080p' | '1440p' | '2160p';
  setTheme: (t: Theme) => void;
  setMode: (m: EditorMode) => void;
  setAutosave: (v: boolean) => void;
  setDefaultExport: (v: '720p' | '1080p') => void;
  looks: Look[];
  addLook: (l: Look) => void;
  removeLook: (id: string) => void;
}

/** Small UI preferences only (localStorage). Projects and media live in IndexedDB. */
export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'dark',
      mode: 'beginner',
      autosave: true,
      defaultExport: '1080p',
      setTheme: (theme) => set({ theme }),
      setMode: (mode) => set({ mode }),
      setAutosave: (autosave) => set({ autosave }),
      setDefaultExport: (defaultExport) => set({ defaultExport }),
      looks: [],
      addLook: (l) => set((s) => ({ looks: [...s.looks.filter((x) => x.name !== l.name), l].slice(-30) })),
      removeLook: (id) => set((s) => ({ looks: s.looks.filter((x) => x.id !== id) })),
    }),
    { name: 'apni-editing-settings', version: 1 },
  ),
);
