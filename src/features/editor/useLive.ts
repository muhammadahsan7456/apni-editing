import { useRef } from 'react';
import type { Project } from '../../types/project';
import { useEditor } from '../../stores/editorStore';

/** Live slider edits: many updates while dragging, one undo step on commit. */
export function useLive() {
  const before = useRef<Project | null>(null);
  const live = (fn: (p: Project) => Project) => {
    const st = useEditor.getState();
    if (!before.current) before.current = st.history!.present;
    st.apply(fn, false);
  };
  const commit = () => {
    if (before.current) useEditor.getState().commitFrom(before.current);
    before.current = null;
  };
  return { live, commit };
}
