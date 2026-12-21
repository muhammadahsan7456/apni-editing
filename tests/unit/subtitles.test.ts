import { describe, expect, it } from 'vitest';
import { newProject } from '../../src/services/projects';
import { clearSubtitles, parseSrt, placeSubtitles, shiftSubtitles, sourceToTimeline, srtTime, styleSubtitles, subtitleClips, toCues, toSrt, wrapLine } from '../../src/engine/subtitles';
import type { VideoClip } from '../../src/types/project';

describe('subtitles', () => {
  it('wraps long lines at word boundaries', () => {
    expect(wrapLine('one two three four five six seven eight nine ten eleven twelve', 20)).toBe('one two three four\nfive six seven eight\nnine ten eleven\ntwelve');
  });

  it('splits long segments into readable cues and drops noise', () => {
    const long = 'word '.repeat(40).trim();
    const cues = toCues([{ start: 0, end: 8, text: long }, { start: 8, end: 9, text: '[Music]' }, { start: 9, end: 10, text: ' ok ' }], 42);
    expect(cues.length).toBe(4);
    expect(cues[0].start).toBe(0);
    expect(cues[2].end).toBeCloseTo(8, 5);
    expect(cues.every((c) => c.text.split('\n').every((l) => l.length <= 42))).toBe(true);
    expect(cues[3].text).toBe('ok');
  });

  it('maps source time through trims and speed', () => {
    const c = { start: 10, in: 4, speed: 2 } as VideoClip;
    expect(sourceToTimeline(c, 6)).toBe(11);
  });

  it('places, replaces in range, styles, shifts and clears', () => {
    let p = newProject('t');
    p = placeSubtitles(p, [{ start: 0, end: 1, text: 'a' }, { start: 5, end: 6, text: 'b' }], { from: 0, to: 10 }).project;
    expect(p.tracks[0].role).toBe('subtitles');
    p = placeSubtitles(p, [{ start: 4.5, end: 5.5, text: 'c' }], { from: 4, to: 10 }).project;
    expect(subtitleClips(p).map((c) => c.text)).toEqual(['a', 'c']);
    p = styleSubtitles(p, { color: '#ff0000', weight: 400 });
    expect(subtitleClips(p).every((c) => c.color === '#ff0000' && !c.bold)).toBe(true);
    p = shiftSubtitles(p, -0.5);
    expect(subtitleClips(p)[0].start).toBe(0);
    expect(subtitleClips(p)[1].start).toBe(4);
    expect(subtitleClips(clearSubtitles(p))).toEqual([]);
  });

  it('round-trips SRT', () => {
    let p = newProject('t');
    p = placeSubtitles(p, [{ start: 1.25, end: 3.5, text: 'Hello\nworld' }, { start: 3661.001, end: 3662, text: 'Later' }], { from: 0, to: 4000 }).project;
    const srt = toSrt(p);
    expect(srt).toContain('1\n00:00:01,250 --> 00:00:03,500\nHello\nworld\n');
    expect(srtTime(3661.001)).toBe('01:01:01,001');
    const back = parseSrt(srt);
    expect(back).toEqual([{ start: 1.25, end: 3.5, text: 'Hello\nworld' }, { start: 3661.001, end: 3662, text: 'Later' }]);
  });

  it('parses WebVTT-style cues and rejects junk', () => {
    expect(parseSrt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000 align:start\n<b>Hi</b>')).toEqual([{ start: 1, end: 2, text: 'Hi' }]);
    expect(() => parseSrt('hello')).toThrow('No subtitles found');
  });
});
