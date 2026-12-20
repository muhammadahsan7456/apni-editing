import { create } from 'zustand';
import { persist } from 'zustand/middleware';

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
    }),
    { name: 'apni-editing-settings', version: 1 },
  ),
);
