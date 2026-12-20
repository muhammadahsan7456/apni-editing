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
