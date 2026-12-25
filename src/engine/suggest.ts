/**
 * Smart clip suggestions. These are plain heuristics (loudness, picture changes), not AI understanding:
 * a suggestion is a stretch where sound/speech is continuous, cut at scene changes. Times are in source seconds.
 */
export interface ClipSuggestion {
  id: string;
  start: number;
  end: number;
  kind: 'speech' | 'scene';
  reason: string;
}

export const MIN_SUGGESTION = 1.5;
export const MAX_SUGGESTION = 30;
export const MAX_SUGGESTIONS = 12;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Silent ranges -> sound/speech activity ranges inside [from, to]. */
export function activityRanges(from: number, to: number, silences: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let cur = from;
  for (const [a, b] of [...silences].sort((x, y) => x[0] - y[0])) {
    if (a > cur) out.push([cur, Math.min(a, to)]);
    cur = Math.max(cur, b);
  }
  if (cur < to) out.push([cur, to]);
  return out.filter(([a, b]) => b > a);
}

export function buildSuggestions(o: { from: number; to: number; silences: [number, number][] | null; cuts: number[] | null }): ClipSuggestion[] {
  const { from, to } = o;
  const cuts = (o.cuts ?? []).filter((t) => t > from && t < to).sort((a, b) => a - b);
  const sceneSegs: [number, number][] = [];
  let p = from;
  for (const c of [...cuts, to]) { if (c > p) sceneSegs.push([p, c]); p = c; }
  const out: Omit<ClipSuggestion, 'id'>[] = [];
  if (o.silences) {
    // sound activity, cut at scene changes when it would otherwise be very long
    for (const [a, b] of activityRanges(from, to, o.silences)) {
      let pieces: [number, number][] = [[a, b]];
      if (b - a > MAX_SUGGESTION && cuts.length) {
        pieces = [];
        let s = a;
        for (const c of cuts) if (c > a && c < b) { pieces.push([s, c]); s = c; }
        pieces.push([s, b]);
      }
      for (const [x, y] of pieces) {
        if (y - x < MIN_SUGGESTION) continue;
        const e = Math.min(y, x + MAX_SUGGESTION);
        const atCut = cuts.some((c) => Math.abs(c - x) < 0.25);
        out.push({ start: r1(x), end: r1(e), kind: 'speech', reason: `Continuous sound for ${r1(e - x)} s (no pause longer than the silence setting)${atCut ? ', begins at a scene change' : ''}. Loudness heuristic, not speech recognition.` });
      }
    }
  } else {
    for (const [a, b] of sceneSegs) {
      if (b - a < MIN_SUGGESTION) continue;
      const e = Math.min(b, a + MAX_SUGGESTION);
      out.push({ start: r1(a), end: r1(e), kind: 'scene', reason: `One continuous shot of ${r1(e - a)} s between picture changes (scene-change heuristic).` });
    }
  }
  return out
    .filter((s) => s.end - s.start >= MIN_SUGGESTION - 0.05)
    .sort((a, b) => (b.end - b.start) - (a.end - a.start))
    .slice(0, MAX_SUGGESTIONS)
    .sort((a, b) => a.start - b.start)
    .map((s, i) => ({ ...s, id: `s${i}-${s.start}` }));
}

/** Validate an edited range against the clip's source range. */
export function checkRange(start: number, end: number, from: number, to: number): string | null {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'Enter both times as numbers.';
  if (start < from - 1e-6 || end > to + 1e-6) return `Keep it inside ${r1(from)}–${r1(to)} s of the clip.`;
  if (end - start < 0.5) return 'A clip must be at least 0.5 s long.';
  return null;
}
