import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { deleteProject, getMedia, getProject, listProjects, putMedia, saveProject } from '../../src/services/storage';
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
