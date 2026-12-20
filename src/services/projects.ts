import { ASPECT_PRESETS, type AspectPreset, type Project } from '../types/project';
import { createTrack } from '../engine/timeline';
import { uid } from '../utils/id';
import { sanitizeText } from '../utils/format';
import { saveProject } from './storage';

export function newProject(name: string, aspect: AspectPreset = '16:9', fps = 30): Project {
  const { width, height } = ASPECT_PRESETS[aspect];
  const now = Date.now();
  return {
    id: uid('prj'),
    name: sanitizeText(name.trim(), 80) || 'Untitled project',
    createdAt: now,
    updatedAt: now,
    version: 1,
    settings: { width, height, fps, background: '#000000' },
    assets: [],
    tracks: [createTrack('text', 1), createTrack('video', 1), createTrack('audio', 1)],
  };
}

export async function createAndSaveProject(name: string, aspect: AspectPreset, fps = 30) {
  const p = newProject(name, aspect, fps);
  await saveProject(p);
  return p;
}

/** Minimal schema check for projects loaded from storage. */
export function isValidProject(p: unknown): p is Project {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return typeof o.id === 'string' && Array.isArray(o.tracks) && Array.isArray(o.assets) && typeof o.settings === 'object';
}
