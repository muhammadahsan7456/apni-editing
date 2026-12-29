import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import { useSettings } from '../../stores/settingsStore';
import { useEditor } from '../../stores/editorStore';
import { Dialog } from '../../components/ui/Dialog';
import { Button } from '../../components/ui/Button';

/** Covers links, menu actions and browser Back/Forward inside the SPA. */
export function LeaveEditorGuard({ save }: { save: () => Promise<void> }) {
  const status = useEditor((s) => s.saveStatus);
  const autosave = useSettings((s) => s.autosave);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    currentLocation.pathname !== nextLocation.pathname && useEditor.getState().saveStatus !== 'saved',
  );

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    const current = useEditor.getState().saveStatus;
    if (current === 'saved') blocker.proceed();
    else if (current === 'unsaved' && autosave) void save();
  }, [blocker, status, autosave, save]);

  if (blocker.state !== 'blocked' || status === 'saved' || (autosave && status === 'unsaved')) return null;
  const busy = status === 'saving';
  const failed = status === 'error';
  return (
    <Dialog open title={busy ? 'Saving project…' : failed ? 'Could not save project' : 'Save changes before leaving?'} onClose={blocker.reset}>
      <p className="mb-5 text-sm text-ink-600 dark:text-ink-300">
        {busy ? 'Finishing your local save.' : failed
          ? 'Your changes are still open. Retry the save or keep editing. Leaving without saving will discard the latest edits.'
          : 'Autosave is off. Save your edits in this browser before leaving the editor.'}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={blocker.reset}>Keep editing</Button>
        {!busy && <>
          <Button variant="danger" onClick={blocker.proceed}>Leave without saving</Button>
          <Button variant="primary" onClick={() => void save()}>{failed ? 'Retry and leave' : 'Save and leave'}</Button>
        </>}
      </div>
    </Dialog>
  );
}
