/**
 * Main-thread side of export: collects media blobs from IndexedDB and drives the export worker.
 */
import { canEncodeAudio, canEncodeVideo } from 'mediabunny';
import type { Project } from '../types/project';
import { ASPECT_PRESETS } from '../types/project';
import type { AudioCodecChoice, ExportMessage, ExportRequest, QualityChoice, VideoCodecChoice } from '../workers/export.worker';
import { getMedia } from './storage';

export type { AudioCodecChoice, QualityChoice, VideoCodecChoice };

export const EXPORT_PRESETS = {
  '720p': { short: 720, label: '720p HD' },
  '1080p': { short: 1080, label: '1080p Full HD' },
  '1440p': { short: 1440, label: '1440p QHD' },
  '2160p': { short: 2160, label: '4K Ultra HD' },
} as const;
export const FPS_CHOICES = [24, 25, 30, 50, 60] as const;
export const VIDEO_CODECS: { id: Exclude<VideoCodecChoice, 'auto'>; label: string }[] = [
  { id: 'avc', label: 'H.264 (most compatible)' }, { id: 'hevc', label: 'HEVC / H.265' }, { id: 'vp9', label: 'VP9' }, { id: 'av1', label: 'AV1' },
];
export const AUDIO_CODECS: { id: Exclude<AudioCodecChoice, 'auto'>; label: string }[] = [{ id: 'aac', label: 'AAC' }, { id: 'opus', label: 'Opus' }];

export interface EncoderSupport {
  presets: Record<ExportPreset, boolean>;
  video: Record<Exclude<VideoCodecChoice, 'auto'>, boolean>;
  audio: Record<Exclude<AudioCodecChoice, 'auto'>, boolean>;
}

/** Ask the browser which resolutions and codecs it can actually encode (no guessing). */
export async function probeEncoders(project: Project, shape: OutputShape = 'project', custom?: CustomRatio): Promise<EncoderSupport> {
  const presets = {} as EncoderSupport['presets'];
  for (const k of Object.keys(EXPORT_PRESETS) as ExportPreset[]) {
    const s = presetSize(project, k, shape, custom);
    let ok = false;
    for (const c of ['avc', 'vp9', 'av1', 'hevc'] as const) {
      try { if (await canEncodeVideo(c, { width: s.width, height: s.height })) { ok = true; break; } } catch { /* unsupported */ }
    }
    presets[k] = ok;
  }
  const s1080 = presetSize(project, '1080p');
  const video = {} as EncoderSupport['video'];
  for (const { id } of VIDEO_CODECS) { try { video[id] = await canEncodeVideo(id, { width: s1080.width, height: s1080.height }); } catch { video[id] = false; } }
  const audio = {} as EncoderSupport['audio'];
  for (const { id } of AUDIO_CODECS) { try { audio[id] = await canEncodeAudio(id, { numberOfChannels: 2, sampleRate: 48000 }); } catch { audio[id] = false; } }
  return { presets, video, audio };
}
export type ExportPreset = keyof typeof EXPORT_PRESETS;

/** Output frame shape: the project's own, or a social format (the video is fitted or cropped into it). */
export type OutputShape = 'project' | '16:9' | '9:16' | '1:1' | '4:5' | 'custom';
/** Custom aspect ratio for shape 'custom', e.g. { w: 21, h: 9 } (limited to 1:4 … 4:1). */
export interface CustomRatio { w: number; h: number }
export const AUDIO_BITRATES = [96, 128, 192, 256, 320] as const;

export function clampRatio(r: CustomRatio): CustomRatio {
  const w = Math.min(64, Math.max(1, Math.round(r.w || 1))), h = Math.min(64, Math.max(1, Math.round(r.h || 1)));
  const q = w / h;
  if (q > 4) return { w: 4, h: 1 };
  if (q < 0.25) return { w: 1, h: 4 };
  return { w, h };
}
export type Reframe = 'fit' | 'fill';

/** Output size for a preset (short side = preset) in the project's shape or another one. */
export function presetSize(project: Project, preset: ExportPreset, shape: OutputShape = 'project', custom?: CustomRatio) {
  const c = custom ? clampRatio(custom) : { w: 16, h: 9 };
  const { width, height } = shape === 'project' ? project.settings : shape === 'custom' ? { width: c.w, height: c.h } : ASPECT_PRESETS[shape];
  const short = EXPORT_PRESETS[preset].short;
  const k = short / Math.min(width, height);
  const even = (n: number) => Math.round(n / 2) * 2;
  return { width: even(width * k), height: even(height * k) };
}

export interface ExportProgress { phase: 'preparing' | 'audio' | 'video' | 'finalizing'; value: number }
export interface ExportResult { blob: Blob; videoCodec: string; audioCodec: string | null; storage: 'opfs' | 'memory'; opfsName?: string }

export function startExport(
  project: Project,
  opts: { preset: ExportPreset; fps: number; quality: QualityChoice; bitrate?: number; videoCodec?: VideoCodecChoice; audioCodec?: AudioCodecChoice; shape?: OutputShape; reframe?: Reframe; custom?: CustomRatio; audioBitrate?: number; transparent?: boolean },
  onProgress: (p: ExportProgress) => void,
  keepFiles: string[] = [],
): { promise: Promise<ExportResult>; cancel: () => void } {
  const worker = new Worker(new URL('../workers/export.worker.ts', import.meta.url), { type: 'module' });
  let settled = false;
  let rejectFn: (e: unknown) => void = () => {};
  const promise = new Promise<ExportResult>((resolve, reject) => {
    rejectFn = reject;
    const finish = () => { settled = true; worker.terminate(); };
    worker.onmessage = (e: MessageEvent<ExportMessage>) => {
      const m = e.data;
      if (m.type === 'progress') onProgress({ phase: m.phase, value: m.value });
      else if (m.type === 'done') { finish(); resolve({ blob: m.file.type ? m.file : new Blob([m.file], { type: m.mimeType?.split(';')[0] || 'video/mp4' }), videoCodec: m.videoCodec, audioCodec: m.audioCodec, storage: m.storage, opfsName: m.opfsName }); }
      else if (m.type === 'error') { finish(); reject(new Error(m.message)); }
      else if (m.type === 'canceled') { finish(); reject(new DOMException('Export canceled', 'AbortError')); }
    };
    worker.onerror = (e) => { finish(); reject(new Error(e.message || 'The export worker crashed.')); };
    (async () => {
      onProgress({ phase: 'preparing', value: 0 });
      const used = new Set<string>();
      for (const t of project.tracks) for (const c of t.clips) {
        if (c.type !== 'text') used.add(c.assetId);
        if (c.type === 'video' && c.bgRemoval && c.bgRemoval.enabled !== false) used.add(c.bgRemoval.matteAssetId);
        if ((c.type === 'video' || c.type === 'image') && c.adjustments.lutAssetId) used.add(c.adjustments.lutAssetId);
      }
      for (const a of project.assets) if (a.kind === 'font') used.add(a.id);
      const media: Record<string, Blob> = {};
      for (const id of used) {
        const b = await getMedia(id);
        if (!b) {
          const name = project.assets.find((asset) => asset.id === id)?.name ?? id;
          throw new Error(`Missing local media “${name}”. Restore a backup or replace the missing media before exporting.`);
        }
        media[id] = b;
      }
      const size = presetSize(project, opts.preset, opts.shape ?? 'project', opts.custom);
      const req: ExportRequest = {
        type: 'start', project, media, width: size.width, height: size.height, fps: opts.fps, quality: opts.quality,
        bitrate: opts.bitrate, videoCodec: opts.videoCodec, audioCodec: opts.audioCodec, audioBitrate: opts.audioBitrate, reframe: opts.reframe ?? 'fit', transparent: opts.transparent, keepFiles,
      };
      worker.postMessage(req);
    })().catch((err) => { finish(); reject(err); });
  });
  return {
    promise,
    cancel: () => {
      if (settled) return;
      worker.postMessage({ type: 'cancel' });
      // hard stop if the worker doesn't respond quickly
      setTimeout(() => {
        if (!settled) { settled = true; worker.terminate(); rejectFn(new DOMException('Export canceled', 'AbortError')); }
      }, 3000);
    },
  };
}
