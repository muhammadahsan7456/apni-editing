import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { newProject } from '../../src/services/projects';
import { useEditor } from '../../src/stores/editorStore';
import { useLocalSave } from '../../src/features/editor/useLocalSave';
import { saveProject } from '../../src/services/storage';
import { loadUndo } from '../../src/services/undoStore';

vi.mock('../../src/services/storage', () => ({ saveProject: vi.fn() }));

it('serializes concurrent saves and preserves changes made during the first write', async () => {
  const project = newProject('Initial');
  useEditor.getState().load(project);
  const first = Promise.withResolvers<void>();
  vi.mocked(saveProject).mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
  const { result, unmount } = renderHook(() => useLocalSave());
  try {
    await act(async () => {
      const write = result.current();
      useEditor.getState().apply((p) => ({ ...p, name: 'Latest' }));
      expect(result.current()).toBe(write);
      expect(saveProject).toHaveBeenCalledTimes(1);
      first.resolve();
      await write;
    });
    expect(saveProject).toHaveBeenCalledTimes(2);
    const latest = vi.mocked(saveProject).mock.calls[1][0];
    expect(latest.name).toBe('Latest');
    expect(loadUndo(project.id, latest.updatedAt)?.past[0].name).toBe('Initial');
    expect(useEditor.getState().saveStatus).toBe('saved');
  } finally {
    unmount();
    useEditor.getState().reset();
  }
});
