import { createContext, useContext, useSyncExternalStore } from 'react';
import type { PreviewEngine } from '../../engine/preview';

export const EngineContext = createContext<PreviewEngine | null>(null);

export function useEngine(): PreviewEngine {
  const e = useContext(EngineContext);
  if (!e) throw new Error('EngineContext missing');
  return e;
}

/** Re-render on every playback tick. Use only in small components (time display, playhead). */
export function usePlayback() {
  const engine = useEngine();
  const time = useSyncExternalStore((cb) => engine.subscribe(cb), () => engine.currentTime);
  const playing = useSyncExternalStore((cb) => engine.subscribe(cb), () => engine.isPlaying);
  return { time, playing, engine };
}
