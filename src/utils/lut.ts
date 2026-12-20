/** Parse an Adobe/Resolve .cube 3D LUT into 8-bit RGB data (red index fastest). */
import type { LutData } from '../engine/color';

export const MAX_LUT_SIZE = 65;

export function parseCube(text: string): LutData {
  let size = 0;
  let min = [0, 0, 0], max = [1, 1, 1];
  const values: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const up = line.toUpperCase();
    if (up.startsWith('TITLE')) continue;
    if (up.startsWith('LUT_1D_SIZE')) throw new Error('1D LUTs are not supported. Please use a 3D .cube LUT.');
    if (up.startsWith('LUT_3D_SIZE')) { size = parseInt(line.split(/\s+/)[1], 10); continue; }
    if (up.startsWith('DOMAIN_MIN')) { min = line.split(/\s+/).slice(1, 4).map(Number); continue; }
    if (up.startsWith('DOMAIN_MAX')) { max = line.split(/\s+/).slice(1, 4).map(Number); continue; }
    if (/^[A-Z_]/.test(up)) continue; // other keywords
    const parts = line.split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) values.push(parts[0], parts[1], parts[2]);
  }
  if (!size || size < 2 || size > MAX_LUT_SIZE) throw new Error(`Unsupported LUT size (${size || 'missing'}). Sizes 2–${MAX_LUT_SIZE} are supported.`);
  if (values.length !== size * size * size * 3) throw new Error('The LUT file is incomplete or damaged.');
  const data = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const ch = i % 3;
    const v = (values[i] - min[ch]) / ((max[ch] - min[ch]) || 1);
    data[i] = Math.round(Math.min(1, Math.max(0, v)) * 255);
  }
  return { size, data };
}
