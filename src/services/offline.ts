import { create } from 'zustand';

type OfflineState = 'preparing' | 'ready' | 'unavailable';
export const useOffline = create<{ state: OfflineState }>(() => ({ state: 'preparing' }));

/** Never block project opening on service worker support, storage or connectivity. */
export async function prepareOffline() {
  const mark = (state: OfflineState) => useOffline.setState({ state });
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return mark('unavailable');
  try {
    const workers = navigator.serviceWorker;
    const update = () => {
      if (workers.controller?.scriptURL === new URL('/sw.js', location.origin).href) mark('ready');
    };
    workers.addEventListener('controllerchange', update);
    update();
    const registration = await workers.register('/sw.js', { updateViaCache: 'none' });
    const installing = registration.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'redundant' && !workers.controller) mark('unavailable');
    });
    update();
  } catch {
    if (useOffline.getState().state !== 'ready') mark('unavailable');
  }
}
