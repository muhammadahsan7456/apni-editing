import { useSyncExternalStore } from 'react';

/** phone < 768 px · tablet 768–1279 px · desktop ≥ 1280 px (matches the editor layouts). */
export type Layout = 'phone' | 'tablet' | 'desktop';

const q = (min: number) => (typeof window !== 'undefined' ? window.matchMedia(`(min-width: ${min}px)`) : null);
function current(): Layout {
  if (q(1280)?.matches) return 'desktop';
  if (q(768)?.matches) return 'tablet';
  return 'phone';
}
function subscribe(cb: () => void) {
  const a = q(768), b = q(1280), c = q(1024);
  a?.addEventListener('change', cb); b?.addEventListener('change', cb); c?.addEventListener('change', cb);
  return () => { a?.removeEventListener('change', cb); b?.removeEventListener('change', cb); c?.removeEventListener('change', cb); };
}
export function useLayout(): Layout { return useSyncExternalStore(subscribe, current, () => 'desktop'); }
/** True when the viewport is at least `min` px wide. */
export function useMinWidth(min: number): boolean {
  return useSyncExternalStore(subscribe, () => !!q(min)?.matches, () => true);
}
