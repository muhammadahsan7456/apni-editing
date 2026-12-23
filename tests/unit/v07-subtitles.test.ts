import { describe, expect, it } from 'vitest';
import { newProject } from '../../src/services/projects';
import { addSubtitleAt, mergeSubtitleWithNext, placeSubtitles, speakerOf, splitSubtitle, styleSubtitles, subtitleClips, SUBTITLE_PRESETS, toSrt, withSpeaker, wordTimings } from '../../src/engine/subtitles';

const withCues = () => placeSubtitles(newProject('t'), [
  { start: 1, end: 3, text: 'hello there my friend' },
  { start: 4, end: 5, text: 'second line' },
], { from: 0, to: 100 }).project;

describe('subtitle studio', () => {
  it('estimates word timings across the cue, longer words get more time', () => {
    const w = wordTimings('a looooong\nend', 3);
    expect(w.map((x) => x.word)).toEqual(['a', 'looooong', 'end']);
    expect(w[0].start).toBe(0);
    expect(w[2].end).toBeCloseTo(3);
    expect(w[1].end - w[1].start).toBeGreaterThan(w[0].end - w[0].start);
    expect(w[2].line).toBe(1);
  });
  it('splits a cue at a time, dividing the words', () => {
    const p = withCues();
    const id = subtitleClips(p)[0].id;
    const s = subtitleClips(splitSubtitle(p, id, 2));
    expect(s).toHaveLength(3);
    expect(s[0]).toMatchObject({ start: 1, duration: 1, text: 'hello there' });
    expect(s[1]).toMatchObject({ start: 2, duration: 1, text: 'my friend' });
    expect(splitSubtitle(p, id, 1.01)).toBe(p); // too close to the edge
  });
  it('merges with the next cue and keeps the outer times', () => {
    const p = withCues();
    const m = subtitleClips(mergeSubtitleWithNext(p, subtitleClips(p)[0].id));
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ start: 1, duration: 4, text: 'hello there my friend second line' });
  });
  it('adds a cue in a gap only, sized to fit before the next one', () => {
    const p = withCues();
    const r = addSubtitleAt(p, 3.2);
    const c = subtitleClips(r.project).find((x) => x.id === r.id)!;
    expect(c.start).toBeCloseTo(3.2);
    expect(c.duration).toBeCloseTo(0.8);
    expect(addSubtitleAt(p, 2).id).toBeNull(); // inside an existing cue
    expect(addSubtitleAt(newProject('x'), 0).id).toBeTruthy(); // creates the subtitle track
  });
  it('speaker labels are a "Name: " prefix that survives SRT export', () => {
    expect(withSpeaker('hello', 'Ali')).toBe('Ali: hello');
    expect(withSpeaker('Ali: hello', 'Sara')).toBe('Sara: hello');
    expect(withSpeaker('Ali: hello', '')).toBe('hello');
    expect(speakerOf('Sara: hi')).toBe('Sara');
    expect(speakerOf('no label here')).toBe('');
  });
  it('karaoke preset and highlight style apply to every cue', () => {
    let p = withCues();
    p = styleSubtitles(p, SUBTITLE_PRESETS.karaoke.style);
    expect(subtitleClips(p).every((c) => c.highlight?.mode === 'karaoke')).toBe(true);
    expect(toSrt(p)).toContain('hello there my friend');
  });
});
