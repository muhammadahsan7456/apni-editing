/**
 * Starter templates: a project shape plus ready-made, fully editable text layers.
 * Nothing is locked; every layer is an ordinary text clip.
 */
import type { AspectPreset, Project, TextClip } from '../types/project';
import { addTextClip, updateClip } from '../engine/timeline';

export interface Template { id: string; name: string; description: string; aspect: AspectPreset; layers: (Partial<TextClip> & { start: number; duration: number; text: string })[] }

export const TEMPLATES: Template[] = [
  {
    id: 'youtube-intro', name: 'YouTube intro', description: 'Big title, then a lower third with your name', aspect: '16:9',
    layers: [
      { start: 0, duration: 3, text: 'Your Video Title', fontSize: 120, weight: 900, bold: true, fontFamily: 'Impact', y: 0.45, animation: 'pop' },
      { start: 3, duration: 4, text: 'Your Name\nChannel · Topic', fontSize: 50, weight: 700, bold: true, x: 0.06, y: 0.82, align: 'left', animation: 'slide-up', background: 'rgba(255,107,61,0.92)', shadow: false },
    ],
  },
  {
    id: 'reel-hook', name: 'Reel with hook', description: 'Vertical hook text and a call to action', aspect: '9:16',
    layers: [
      { start: 0, duration: 2.5, text: 'Wait for it…', fontSize: 96, weight: 900, bold: true, y: 0.3, animation: 'pop', outlineWidth: 6, outlineColor: '#000000', color: '#ffd400', shadow: false },
      { start: 2.5, duration: 4, text: 'Follow for more', fontSize: 72, weight: 800, bold: true, y: 0.82, animation: 'slide-up', background: 'rgba(0,0,0,0.65)', shadow: false },
    ],
  },
  {
    id: 'square-promo', name: 'Square promo', description: 'Product name, offer and website', aspect: '1:1',
    layers: [
      { start: 0, duration: 3, text: 'NEW ARRIVAL', fontSize: 110, weight: 900, bold: true, y: 0.4, animation: 'fade', letterSpacing: 8 },
      { start: 3, duration: 3, text: '20% OFF this week', fontSize: 80, weight: 800, bold: true, y: 0.5, animation: 'pop', color: '#ff6b3d' },
      { start: 6, duration: 3, text: 'yourshop.pk', fontSize: 64, weight: 600, y: 0.85, animation: 'typewriter' },
    ],
  },
];

/** Put a template's layers on the project's text track. */
export function applyTemplate(p: Project, t: Template): Project {
  let out = p;
  for (const l of t.layers) {
    const { start, duration, text, ...style } = l;
    const r = addTextClip(out, start, text);
    out = updateClip<TextClip>(r.project, r.clipId, { ...style, duration });
  }
  return out;
}
