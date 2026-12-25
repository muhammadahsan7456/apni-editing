import { describe, expect, it } from 'vitest';
import { newProject } from '../../src/services/projects';
import { placeSubtitles, subtitleClips, toSrt, speakerOf } from '../../src/engine/subtitles';
import { applySpeakerLabels, clearSpeakers, groupVoices, renameSpeaker, speakerNames, voicePrint } from '../../src/engine/voice';

const SR = 16000;
/** Harmonic "voice": fundamental f0 with `n` harmonics, slow amplitude wobble. */
function voice(f0: number, n: number, seconds: number, tilt: number, seed = 0): Float32Array {
  const x = new Float32Array(Math.round(SR * seconds));
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    let v = 0;
    for (let h = 1; h <= n; h++) v += Math.sin(2 * Math.PI * f0 * h * t + seed) * tilt ** (h - 1);
    x[i] = 0.2 * v * (0.75 + 0.25 * Math.sin(2 * Math.PI * 3 * t));
  }
  return x;
}

describe('voice grouping (heuristic)', () => {
  const low = (s: number) => voicePrint(voice(110 + s, 6, 2, 0.8, s), SR);
  const high = (s: number) => voicePrint(voice(240 + s * 3, 9, 2, 0.95, s), SR);

  it('separates two clearly different voices and numbers them by first appearance', () => {
    const prints = [high(0), low(0), high(1), low(2), high(2)];
    const g = groupVoices(prints, 'auto');
    expect(g.speakers).toBe(2);
    expect(g.labels).toEqual([0, 1, 0, 1, 0]);
  });
  it('honours a forced speaker count and treats one voice as one speaker', () => {
    const same = [low(0), low(1), low(2), low(3)];
    expect(groupVoices(same, 'auto').speakers).toBe(1);
    expect(groupVoices([low(0), high(0), low(1), high(1)], 2).speakers).toBe(2);
    expect(groupVoices([low(0)], 2).speakers).toBe(1);
  });
  it('returns null for silence or very short audio and copies the neighbour label', () => {
    expect(voicePrint(new Float32Array(SR), SR)).toBeNull();
    expect(voicePrint(voice(150, 5, 0.1, 0.8), SR)).toBeNull();
    const g = groupVoices([high(0), null, low(0), high(1), low(1)], 'auto');
    expect(g.labels[1]).toBe(g.labels[0]);
  });
});

describe('speaker labels in the project', () => {
  const base = () => placeSubtitles(newProject('t'), [
    { start: 0, end: 2, text: 'hello' }, { start: 3, end: 5, text: 'hi there' }, { start: 6, end: 8, text: 'bye' },
  ], { from: 0, to: 100 }).project;
  it('labels, renames everywhere, shows in SRT, and clears', () => {
    let p = base();
    const ids = subtitleClips(p).map((c) => c.id);
    p = applySpeakerLabels(p, ids, [0, 1, 0]);
    expect(subtitleClips(p).map((c) => c.text)).toEqual(['Speaker 1: hello', 'Speaker 2: hi there', 'Speaker 1: bye']);
    expect(speakerNames(p)).toEqual(['Speaker 1', 'Speaker 2']);
    p = renameSpeaker(p, 'Speaker 1', 'Fabiha');
    expect(subtitleClips(p).map((c) => speakerOf(c.text))).toEqual(['Fabiha', 'Speaker 2', 'Fabiha']);
    expect(toSrt(p)).toContain('Fabiha: bye');
    expect(renameSpeaker(p, 'Fabiha', 'Speaker 2')).not.toBe(p);
    expect(speakerNames(renameSpeaker(p, 'Fabiha', 'Speaker 2'))).toEqual(['Speaker 2']);
    expect(subtitleClips(clearSpeakers(p)).map((c) => c.text)).toEqual(['hello', 'hi there', 'bye']);
  });
});
