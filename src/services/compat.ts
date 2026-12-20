/** Feature detection for browser APIs the editor depends on (no heavy imports). */
export interface Compatibility { ok: boolean; missing: string[]; canExport: boolean }

export function checkCompatibility(): Compatibility {
  const missing: string[] = [];
  if (typeof indexedDB === 'undefined') missing.push('IndexedDB (project storage)');
  if (typeof Worker === 'undefined') missing.push('Web Workers');
  const canExport = typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
  if (!canExport) missing.push('WebCodecs / OffscreenCanvas (needed for export; use a recent Chrome, Edge or Firefox)');
  return { ok: missing.length === 0, missing, canExport };
}
