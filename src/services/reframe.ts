/** Main-thread side of the subject finder used by smart reframe (local, no model download, no upload). */
import type { Project, VideoClip } from '../types/project';
import type { SubjectSample } from '../engine/reframe';
import { analyse } from './analysis';
import { getMedia } from './storage';

export const MAX_REFRAME_SECONDS = 15 * 60;

export function findSubject(project: Project, clip: VideoClip, onProgress: (v: number) => void) {
  let inner: { cancel: () => void } | null = null;
  let canceled = false;
  const promise = (async (): Promise<SubjectSample[]> => {
    if (clip.out - clip.in > MAX_REFRAME_SECONDS + 0.01) throw new Error(`Smart reframe works on up to ${MAX_REFRAME_SECONDS / 60} minutes of a clip at a time. Split or trim the clip first.`);
    const blob = await getMedia(clip.assetId);
    if (!blob) throw new Error('The clip\u2019s media file is missing from storage. Re-import it.');
    if (canceled) throw new DOMException('Canceled', 'AbortError');
    const job = analyse<'subject'>({ type: 'subject', blob, from: clip.in, to: clip.out }, onProgress);
    inner = job;
    const r = await job.promise;
    void project;
    return r.samples;
  })();
  return { promise, cancel: () => { canceled = true; inner?.cancel(); } };
}
