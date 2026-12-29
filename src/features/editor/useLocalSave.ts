import { useCallback, useEffect, useRef } from 'react';
import { useEditor } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { saveProject } from '../../services/storage';
import { saveUndo } from '../../services/undoStore';
import { toast } from '../../components/ui/toastStore';

/** Serialize manual saves, autosaves, tab hiding and navigation through one writer. */
export function useLocalSave() {
  const autosave = useSettings((s) => s.autosave);
  const history = useEditor((s) => s.history);
  const writing = useRef<Promise<void> | null>(null);

  const save = useCallback(() => {
    if (writing.current) return writing.current;

    const flush = async () => {
      const id = useEditor.getState().history?.present.id;
      if (!id) return;
      // Edits made while IndexedDB is committing must also reach disk before leaving.
      while (true) {
        const snapshot = useEditor.getState().history;
        if (!snapshot || snapshot.present.id !== id) return;
        useEditor.getState().setSaveStatus('saving');
        try {
          const at = Date.now();
          await saveProject({ ...snapshot.present, updatedAt: at });
          saveUndo(id, at, snapshot);
        } catch (e) {
          if (useEditor.getState().history?.present.id !== id) return;
          useEditor.getState().setSaveStatus('error');
          const full = e instanceof Error && e.name === 'QuotaExceededError';
          toast.error(full ? 'Browser storage is full, so the latest changes are not saved. Free space, then retry.' : 'Could not save the project. Your changes are still open here.', {
            label: 'Retry save',
            run: () => {
              if (useEditor.getState().history?.present.id === id) window.dispatchEvent(new Event('apni:retry-save'));
            },
          });
          return;
        }
        if (useEditor.getState().history === snapshot) {
          useEditor.getState().setSaveStatus('saved');
          return;
        }
      }
    };
    writing.current = flush().finally(() => { writing.current = null; });
    return writing.current;
  }, []);

  useEffect(() => {
    if (!history || !autosave || useEditor.getState().saveStatus !== 'unsaved') return;
    const timer = window.setTimeout(() => void save(), 800);
    return () => clearTimeout(timer);
  }, [history, autosave, save]);

  useEffect(() => {
    const retry = () => void save();
    const onHide = () => {
      if (autosave && document.visibilityState === 'hidden' && useEditor.getState().saveStatus === 'unsaved') void save();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      const status = useEditor.getState().saveStatus;
      if (status === 'saved') return;
      if (autosave && status === 'unsaved') void save();
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('apni:retry-save', retry);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('apni:retry-save', retry);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [save, autosave]);
  return save;
}
