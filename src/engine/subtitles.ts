/**
 * Subtitles are ordinary text clips on a dedicated text track (track.role = 'subtitles'), so they
 * preview, edit, trim, move, undo, save and export exactly like any other text.
 */
import type { Project, TextClip, Track, VideoClip, AudioClip } from '../types/project';
import { createTrack, textDefaults, MIN_CLIP } from './timeline';
import { uid } from '../utils/id';

export interface Segment { start: number; end: number; text: string }

/** Style shared by every subtitle clip. */
export type SubtitleStyle = Pick<TextClip, 'fontFamily' | 'fontSize' | 'color' | 'background' | 'weight' | 'italic' | 'outlineColor' | 'outlineWidth' | 'shadow' | 'y' | 'x' | 'align'> & Partial<Pick<TextClip, 'animation' | 'highlight'>>;

export const SUBTITLE_PRESETS: Record<string, { label: string; style: SubtitleStyle }> = {
  classic: { label: 'Classic', style: { fontFamily: 'Inter', fontSize: 52, color: '#ffffff', background: '', weight: 600, italic: false, outlineColor: '#000000', outlineWidth: 3, shadow: true, x: 0.5, y: 0.86, align: 'center' } },
  boxed: { label: 'Boxed', style: { fontFamily: 'Inter', fontSize: 48, color: '#ffffff', background: 'rgba(0,0,0,0.72)', weight: 500, italic: false, outlineColor: '#000000', outlineWidth: 0, shadow: false, x: 0.5, y: 0.86, align: 'center' } },
  bold: { label: 'Bold yellow', style: { fontFamily: 'Inter', fontSize: 64, color: '#ffd400', background: '', weight: 800, italic: false, outlineColor: '#000000', outlineWidth: 5, shadow: true, x: 0.5, y: 0.78, align: 'center' } },
  karaoke: { label: 'Karaoke', style: { fontFamily: 'Inter', fontSize: 58, color: '#ffffff', background: '', weight: 800, italic: false, outlineColor: '#000000', outlineWidth: 4, shadow: true, x: 0.5, y: 0.8, align: 'center', highlight: { mode: 'karaoke', color: '#ffd400' } } },
  wordpop: { label: 'Word pop', style: { fontFamily: 'Inter', fontSize: 64, color: '#ffffff', background: 'rgba(0,0,0,0.6)', weight: 800, italic: false, outlineColor: '#000000', outlineWidth: 0, shadow: false, x: 0.5, y: 0.78, align: 'center', highlight: { mode: 'word', color: '#4ade80' }, animation: 'pop' } },
  minimal: { label: 'Minimal', style: { fontFamily: 'Georgia', fontSize: 46, color: '#f5f5f5', background: '', weight: 400, italic: true, outlineColor: '#000000', outlineWidth: 0, shadow: true, x: 0.5, y: 0.9, align: 'center' } },
};

export const subtitleTrack = (p: Project): Track | undefined => p.tracks.find((t) => t.role === 'subtitles');

export function subtitleClips(p: Project): TextClip[] {
  return (subtitleTrack(p)?.clips ?? []).filter((c): c is TextClip => c.type === 'text').sort((a, b) => a.start - b.start);
}

/** Current style (taken from the first subtitle, else the Classic preset). */
export function currentSubtitleStyle(p: Project): SubtitleStyle {
  const c = subtitleClips(p)[0];
  if (!c) return { ...SUBTITLE_PRESETS.classic.style };
  const { fontFamily, fontSize, color, background, weight, italic, outlineColor, outlineWidth, shadow, x, y, align, animation, highlight } = c;
  return { fontFamily, fontSize, color, background, weight, italic, outlineColor, outlineWidth, shadow, x, y, align, animation, highlight: highlight ?? null };
}

/** Wrap to at most `maxChars` per line (Netflix-style ~42), max two lines when possible. */
export function wrapLine(text: string, maxChars = 42): string {
  const words = text.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > maxChars) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) lines.push(cur);
  return lines.join('\n');
}

/**
 * Break long segments into readable cues (≤ 2 lines of `maxChars`), sharing the segment's time
 * proportionally to text length. Empty/noise segments ("[Music]", "...") are dropped.
 */
export function toCues(segments: Segment[], maxChars = 42): Segment[] {
  const out: Segment[] = [];
  for (const s of segments) {
    const text = s.text.replace(/\s+/g, ' ').trim();
    if (!text || /^[[(].*[\])]$/.test(text) || /^[.\s…-]+$/.test(text)) continue;
    const end = Math.max(s.end, s.start + MIN_CLIP);
    if (text.length <= maxChars * 2) { out.push({ start: s.start, end, text: wrapLine(text, maxChars) }); continue; }
    const words = text.split(' ');
    const parts: string[] = [];
    let cur = '';
    for (const w of words) {
      if (cur && (cur + ' ' + w).length > maxChars * 2) { parts.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
    }
    if (cur) parts.push(cur);
    const total = parts.reduce((n, x) => n + x.length, 0);
    let t = s.start;
    for (const part of parts) {
      const d = ((end - s.start) * part.length) / total;
      out.push({ start: t, end: t + d, text: wrapLine(part, maxChars) });
      t += d;
    }
  }
  // no overlaps
  for (let i = 1; i < out.length; i++) if (out[i].start < out[i - 1].end) out[i - 1].end = Math.max(out[i - 1].start + MIN_CLIP, out[i].start);
  return out;
}

/** Map source-media seconds of a clip to timeline seconds (clips may be trimmed and sped up). */
export function sourceToTimeline(clip: VideoClip | AudioClip, s: number): number {
  return clip.start + (s - clip.in) / clip.speed;
}

function ensureTrack(p: Project): { project: Project; track: Track } {
  const t = subtitleTrack(p);
  if (t) return { project: p, track: t };
  const track: Track = { ...createTrack('text', 1), name: 'Subtitles', role: 'subtitles' };
  // subtitles sit on top of everything
  return { project: { ...p, tracks: [track, ...p.tracks], updatedAt: Date.now() }, track };
}

/**
 * Put cues (timeline seconds) on the subtitle track. Existing subtitles inside [from, to) are
 * replaced; everything else is kept.
 */
export function placeSubtitles(p: Project, cues: Segment[], range: { from: number; to: number }, style?: SubtitleStyle): { project: Project; count: number } {
  const st = style ?? currentSubtitleStyle(p);
  const { project, track } = ensureTrack(p);
  const kept = track.clips.filter((c) => c.start + (c.type === 'text' ? c.duration : 0) <= range.from + 1e-3 || c.start >= range.to - 1e-3);
  const added: TextClip[] = cues
    .map((c) => ({ start: Math.max(range.from, c.start), end: Math.min(range.to, c.end), text: c.text }))
    .filter((c) => c.end - c.start >= MIN_CLIP)
    .map((c) => ({
      id: uid('clip'), type: 'text', start: c.start, duration: c.end - c.start, text: c.text,
      ...textDefaults(), ...st, bold: st.weight >= 600, animation: st.animation ?? 'none', highlight: st.highlight ?? null, shadow: st.shadow,
    }));
  const clips = [...kept, ...added].sort((a, b) => a.start - b.start);
  return {
    project: { ...project, tracks: project.tracks.map((t) => (t.id === track.id ? { ...t, clips } : t)), updatedAt: Date.now() },
    count: added.length,
  };
}

/** Apply a style patch to every subtitle clip. */
export function styleSubtitles(p: Project, patch: Partial<SubtitleStyle>): Project {
  const tr = subtitleTrack(p);
  if (!tr) return p;
  const bold = patch.weight !== undefined ? { bold: patch.weight >= 600 } : {};
  return {
    ...p, updatedAt: Date.now(),
    tracks: p.tracks.map((t) => (t.id === tr.id ? { ...t, clips: t.clips.map((c) => (c.type === 'text' ? { ...c, ...patch, ...bold } : c)) } : t)),
  };
}

/** Move every subtitle by `delta` seconds (sync fix). Clips never go before 0. */
export function shiftSubtitles(p: Project, delta: number): Project {
  const tr = subtitleTrack(p);
  if (!tr) return p;
  return {
    ...p, updatedAt: Date.now(),
    tracks: p.tracks.map((t) => (t.id === tr.id ? { ...t, clips: t.clips.map((c) => ({ ...c, start: Math.max(0, c.start + delta) })) } : t)),
  };
}

export function clearSubtitles(p: Project): Project {
  return { ...p, updatedAt: Date.now(), tracks: p.tracks.filter((t) => t.role !== 'subtitles') };
}

// ---------- SRT ----------

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
export function srtTime(s: number): string {
  const ms = Math.max(0, Math.round(s * 1000));
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

export function toSrt(p: Project): string {
  return subtitleClips(p).map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.start + c.duration)}\n${c.text}\n`).join('\n');
}

export function parseSrtTime(s: string): number {
  const m = /^(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})$/.exec(s.trim());
  if (!m) throw new Error(`Invalid time "${s}"`);
  return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0') / 1000;
}

/** Parse SubRip (.srt) text; also accepts WebVTT cue lines. Throws a readable error when nothing is found. */
export function parseSrt(text: string): Segment[] {
  const blocks = text.replace(/\r/g, '').replace(/^\uFEFF/, '').split(/\n{2,}/);
  const out: Segment[] = [];
  for (const b of blocks) {
    const lines = b.split('\n').filter((l) => l.trim() !== '');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, z] = lines[i].split('-->');
    try {
      const start = parseSrtTime(a), end = parseSrtTime(z.trim().split(/\s+/)[0]);
      const body = lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').trim();
      if (body && end > start) out.push({ start, end, text: body.slice(0, 500) });
    } catch { /* skip broken cue */ }
  }
  if (!out.length) throw new Error('No subtitles found in this file.');
  return out;
}

// ---------- cue editing ----------

const sortedTrack = (p: Project, clips: TextClip[]): Project => {
  const tr = subtitleTrack(p)!;
  return { ...p, updatedAt: Date.now(), tracks: p.tracks.map((t) => (t.id === tr.id ? { ...t, clips: [...clips].sort((a, b) => a.start - b.start) } : t)) };
};

/** Add an empty-ish cue at time t (2 s, shortened to fit before the next cue). */
export function addSubtitleAt(p: Project, t: number, text = 'New subtitle'): { project: Project; id: string | null } {
  const { project, track } = ensureTrack(p);
  const cues = (track.clips.filter((c) => c.type === 'text') as TextClip[]).sort((a, b) => a.start - b.start);
  if (cues.some((c) => t >= c.start - 1e-3 && t < c.start + c.duration - 1e-3)) return { project: p, id: null };
  const next = cues.find((c) => c.start > t);
  const dur = Math.min(2, (next ? next.start : Infinity) - t);
  if (dur < MIN_CLIP) return { project: p, id: null };
  const st = currentSubtitleStyle(p);
  const id = uid('clip');
  const clip: TextClip = { id, type: 'text', start: Math.max(0, t), duration: dur, text, ...textDefaults(), ...st, bold: st.weight >= 600, animation: st.animation ?? 'none', highlight: st.highlight ?? null };
  return { project: sortedTrack(project, [...cues, clip]), id };
}

/** Split a cue at time t: the words are divided in proportion to the time on each side. */
export function splitSubtitle(p: Project, id: string, t: number): Project {
  const cues = subtitleClips(p);
  const c = cues.find((x) => x.id === id);
  if (!c || t <= c.start + MIN_CLIP || t >= c.start + c.duration - MIN_CLIP) return p;
  const words = c.text.replace(/\s+/g, ' ').trim().split(' ');
  const k = Math.min(words.length - 1, Math.max(1, Math.round(words.length * ((t - c.start) / c.duration))));
  if (words.length < 2) return p;
  const a: TextClip = { ...c, duration: t - c.start, text: wrapLine(words.slice(0, k).join(' ')) };
  const b: TextClip = { ...c, id: uid('clip'), start: t, duration: c.start + c.duration - t, text: wrapLine(words.slice(k).join(' ')) };
  return sortedTrack(p, [...cues.filter((x) => x.id !== id), a, b]);
}

/** Merge a cue with the one after it. */
export function mergeSubtitleWithNext(p: Project, id: string): Project {
  const cues = subtitleClips(p);
  const i = cues.findIndex((x) => x.id === id);
  if (i < 0 || i >= cues.length - 1) return p;
  const a = cues[i], b = cues[i + 1];
  const merged: TextClip = { ...a, duration: b.start + b.duration - a.start, text: wrapLine(`${a.text} ${b.text}`.replace(/\s+/g, ' ')) };
  return sortedTrack(p, [...cues.filter((x) => x.id !== a.id && x.id !== b.id), merged]);
}

const SPEAKER = /^([^:\n]{1,24}):\s/;
export const speakerOf = (text: string) => SPEAKER.exec(text)?.[1] ?? '';
/** Set (or clear, with '') a "Name: " speaker label at the start of the text. */
export function withSpeaker(text: string, name: string): string {
  const body = text.replace(SPEAKER, '');
  const n = name.trim().slice(0, 24).replace(/[:\n]/g, '');
  return n ? `${n}: ${body}` : body;
}

/**
 * Word timings for highlighting, relative to the clip start. Estimated: each word gets time in
 * proportion to its length (Whisper Base in the browser does not give reliable word timestamps).
 */
export function wordTimings(text: string, duration: number): { line: number; word: string; start: number; end: number }[] {
  const lines = text.split('\n');
  const items: { line: number; word: string; w: number }[] = [];
  lines.forEach((l, li) => l.split(' ').filter(Boolean).forEach((w) => items.push({ line: li, word: w, w: w.length + 1 })));
  const total = items.reduce((a, x) => a + x.w, 0) || 1;
  let t = 0;
  return items.map((x) => { const d = (x.w / total) * duration; const r = { line: x.line, word: x.word, start: t, end: t + d }; t += d; return r; });
}
