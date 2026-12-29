import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { deleteProject, getMedia, getProject, listProjects, putMedia, saveProject, purgeOrphanMedia } from '../../src/services/storage';
import { newProject } from '../../src/services/projects';

describe('local storage (IndexedDB)', () => {
  it('saves, lists, reopens and deletes projects with media', async () => {
    const p = newProject('Saved one', '9:16');
    await saveProject(p);
    await putMedia('m1', p.id, new Blob(['abc']));
    expect((await listProjects()).map((x) => x.id)).toContain(p.id);
    const again = await getProject(p.id);
    expect(again?.settings.height).toBe(1920);
    expect(await getMedia('m1')).toBeTruthy();
    await deleteProject(p.id);
    expect(await getProject(p.id)).toBeUndefined();
    expect(await getMedia('m1')).toBeUndefined();
  });
});

describe('recovery-aware media cleanup', () => {
  it('keeps undo and redo assets until the corresponding history expires', async () => {
    const project = newProject('Cleanup');
    const state = (id: string) => ({ ...project, assets: [{ id, kind: 'audio' as const, name: id, mimeType: 'audio/ogg', size: 3, duration: 1, createdAt: 1 }] });
    await saveProject(project);
    for (const id of ['past', 'future', 'unused']) await putMedia(id, project.id, new Blob(['abc']));
    expect(await purgeOrphanMedia(project, { past: [state('past')], future: [state('future')] })).toBe(1);
    expect(await getMedia('past')).toBeTruthy();
    expect(await getMedia('future')).toBeTruthy();
    expect(await getMedia('unused')).toBeUndefined();
    expect(await purgeOrphanMedia(project, null)).toBe(2);
    await deleteProject(project.id);
  });

  it('does not purge against a stale snapshot after a newer save', async () => {
    const p = newProject('Concurrent save');
    await putMedia('newer', p.id, new Blob(['new']));
    await saveProject({ ...p, updatedAt: p.updatedAt + 1 });
    expect(await purgeOrphanMedia(p, null)).toBe(0);
    expect(await getMedia('newer')).toBeTruthy();
    await deleteProject(p.id);
  });
});
