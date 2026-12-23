import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ToolTab = 'media' | 'audio' | 'text' | 'captions' | 'stickers' | 'filters' | 'effects' | 'smart';

/** Editor workspace layout state (UI only; never part of a project). */
interface WorkspaceState {
  tool: ToolTab;
  /** Tablet: tool panel drawer open. Phone: which bottom sheet is open. */
  toolOpen: boolean;
  inspectorOpen: boolean;
  /** Timeline height in px on desktop/tablet (resizable). */
  timelineH: number;
  setTool: (t: ToolTab) => void;
  setToolOpen: (v: boolean) => void;
  setInspectorOpen: (v: boolean) => void;
  setTimelineH: (h: number) => void;
}

export const useWorkspace = create<WorkspaceState>()(persist((set) => ({
  tool: 'media',
  toolOpen: false,
  inspectorOpen: false,
  timelineH: 280,
  setTool: (tool) => set({ tool }),
  setToolOpen: (toolOpen) => set({ toolOpen }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setTimelineH: (timelineH) => set({ timelineH: Math.round(Math.min(640, Math.max(150, timelineH))) }),
}), { name: 'apni-editing-workspace', version: 1, partialize: (s) => ({ timelineH: s.timelineH, tool: s.tool }) }));
