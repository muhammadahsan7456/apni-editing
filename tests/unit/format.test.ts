import { describe, expect, it } from 'vitest';
import { formatTime, safeFileName, sanitizeText } from '../../src/utils/format';
import { buildFilter } from '../../src/engine/render';

describe('utils', () => {
  it('formats time', () => {
    expect(formatTime(75.5)).toBe('01:15');
    expect(formatTime(1.5, true, 30)).toBe('00:01:15');
  });
  it('makes safe file names', () => {
    expect(safeFileName('../../etc/passwd', 'mp4')).toBe('etcpasswd.mp4');
    expect(safeFileName('My: Video?', 'mp4')).toBe('My Video.mp4');
    expect(safeFileName('', 'mp4')).toBe('apni-editing-export.mp4');
  });
  it('strips control characters', () => {
    expect(sanitizeText('hi\u0000there\nok')).toBe('hithere\nok');
  });
  it('builds filters', () => {
    expect(buildFilter({ brightness: 0, contrast: 0, saturation: 0, exposure: 0, blur: 0, filter: 'none' })).toBe('none');
    expect(buildFilter({ brightness: 20, contrast: 0, saturation: -100, exposure: 0, blur: 2, filter: 'mono' }))
      .toBe('brightness(1.200) saturate(0.000) blur(2.0px) grayscale(1)');
  });
});

import { isMediaMime } from '../../src/services/media';
describe('media MIME check', () => {
  it('accepts browser-specific media MIME types and rejects non-media', () => {
    expect(isMediaMime('application/ogg')).toBe(true); // Firefox for .ogg
    expect(isMediaMime('video/quicktime')).toBe(true);
    expect(isMediaMime('audio/x-wav')).toBe(true);
    expect(isMediaMime('text/plain')).toBe(false);
    expect(isMediaMime('application/pdf')).toBe(false);
  });
});

import { timeStretch } from '../../src/utils/timestretch';
describe('WSOLA time-stretch', () => {
  const sr = 16000;
  const tone = (hz: number, secs: number) => { const a = new Float32Array(sr * secs); for (let i = 0; i < a.length; i++) a[i] = Math.sin((2 * Math.PI * hz * i) / sr) * 0.5; return a; };
  // dominant frequency via zero crossings
  const freq = (a: Float32Array) => { let z = 0; for (let i = 1 + 2000; i < a.length - 2000; i++) if (a[i - 1] < 0 && a[i] >= 0) z++; return z / ((a.length - 4000) / sr); };
  it('2x speed halves duration and keeps pitch', () => {
    const [o] = timeStretch([tone(440, 2)], 2, sr);
    expect(o.length).toBe(16000);
    expect(freq(o)).toBeGreaterThan(420);
    expect(freq(o)).toBeLessThan(460);
  });
  it('0.5x speed doubles duration and keeps pitch', () => {
    const [o] = timeStretch([tone(300, 1)], 0.5, sr);
    expect(o.length).toBe(32000);
    expect(freq(o)).toBeGreaterThan(285);
    expect(freq(o)).toBeLessThan(315);
  });
});
