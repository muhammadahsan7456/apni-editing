import { ASPECT_PRESETS, type AspectPreset, type Clip, type Project, type Track } from '../types/project';
import { createTrack, defaultAdjustments, defaultTransform, identityCurves, textDefaults } from '../engine/timeline';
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
    version: 2,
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

/**
 * Bring a project saved by an older version up to the current schema (v2) by filling
 * every field that was added later with its neutral default. Never removes data.
 */
export function migrateProject(p: Project): Project {
  const fixClip = (c: Clip): Clip => {
    const visual = { keyframes: {}, transitionIn: null, transitionOut: null };
    if (c.type === 'video' || c.type === 'image') {
      const adj = Object.assign(defaultAdjustments(), c.adjustments);
      adj.curves = Object.assign(identityCurves(), c.adjustments?.curves ?? {});
      const d = defaultAdjustments();
      const six = (v: unknown, def: number[]) => (Array.isArray(v) && v.length === 6 && v.every((x) => typeof x === 'number') ? v : def);
      adj.hsl = { h: six(c.adjustments?.hsl?.h, d.hsl.h), s: six(c.adjustments?.hsl?.s, d.hsl.s), l: six(c.adjustments?.hsl?.l, d.hsl.l) };
      adj.wheels = Object.assign(d.wheels, c.adjustments?.wheels ?? {});
      const tf = Object.assign(defaultTransform(), c.transform);
      const base = Object.assign({}, visual, c, { adjustments: adj, transform: tf });
      return c.type === 'video' ? Object.assign({ preservePitch: true }, base) as Clip : base as Clip;
    }
    if (c.type === 'audio') return Object.assign({ preservePitch: true }, c) as Clip;
    return Object.assign(textDefaults(), { weight: c.bold ? 700 : 400 }, c) as Clip;
  };
  const fixTrack = (t: Track): Track => Object.assign({ locked: false, solo: false }, t, { clips: t.clips.map(fixClip) });
  return { ...p, version: 2, tracks: p.tracks.map(fixTrack) };
}
