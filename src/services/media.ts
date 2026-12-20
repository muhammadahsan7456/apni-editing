/**
 * Media import: validation, metadata, thumbnails and waveforms.
 * Files are validated by extension, MIME type AND magic bytes before anything else happens.
 */
import { ALL_FORMATS, BlobSource, Input } from 'mediabunny';
import type { MediaAsset, MediaKind } from '../types/project';
import { uid } from '../utils/id';

export const MAX_FILE_BYTES = 4 * 1024 ** 3; // 4 GB
export const ACCEPT_VIDEO = 'video/mp4,video/webm,video/quicktime,.mp4,.m4v,.mov,.webm,.mkv';
export const ACCEPT_AUDIO = 'audio/mpeg,audio/wav,audio/x-wav,audio/ogg,audio/mp4,audio/aac,audio/flac,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac';
export const ACCEPT_IMAGE = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';
export const ACCEPT = `${ACCEPT_VIDEO},${ACCEPT_AUDIO},${ACCEPT_IMAGE}`;
export const MAX_IMAGE_BYTES = 50 * 1024 ** 2; // 50 MB
export const MAX_IMAGE_PIXELS = 8192 * 8192;

const VIDEO_EXT = ['mp4', 'm4v', 'mov', 'webm', 'mkv'];
const AUDIO_EXT = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac'];
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp'];

export class MediaImportError extends Error {}

function ext(name: string) {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

/** Detect container from the first bytes of the file. Returns null if unrecognised. */
export async function sniffContainer(file: Blob): Promise<string | null> {
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const str = (s: number, e: number) => String.fromCharCode(...b.slice(s, e));
  if (b.length >= 8 && str(4, 8) === 'ftyp') return 'isobmff';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'matroska';
  if (str(0, 4) === 'RIFF' && str(8, 12) === 'WAVE') return 'wav';
  if (str(0, 4) === 'OggS') return 'ogg';
  if (str(0, 4) === 'fLaC') return 'flac';
  if (str(0, 3) === 'ID3') return 'mp3';
  if (b[0] === 0x89 && str(1, 4) === 'PNG') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (str(0, 4) === 'RIFF' && str(8, 12) === 'WEBP') return 'webp';
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return (b[1] & 0x06) === 0 ? 'adts' : 'mp3';
  return null;
}

const APP_MEDIA_MIME = ['application/ogg', 'application/octet-stream', 'application/x-matroska', 'application/mp4'];
export function isMediaMime(type: string): boolean {
  return /^(video|audio)\//.test(type) || /^image\/(png|jpeg|webp)$/.test(type) || APP_MEDIA_MIME.includes(type);
}
const IMAGE_CONTAINERS = ['png', 'jpeg', 'webp'];

export async function validateFile(file: File): Promise<MediaKind> {
  if (file.size === 0) throw new MediaImportError(`"${file.name}" is empty.`);
  if (file.size > MAX_FILE_BYTES) throw new MediaImportError(`"${file.name}" is larger than 4 GB, which browsers can't edit reliably.`);
  const e = ext(file.name);
  const isVideoExt = VIDEO_EXT.includes(e);
  const isAudioExt = AUDIO_EXT.includes(e);
  const isImageExt = IMAGE_EXT.includes(e);
  if (!isVideoExt && !isAudioExt && !isImageExt) throw new MediaImportError(`"${file.name}" is not a supported format. Use MP4, MOV, WebM, MP3, WAV, M4A, OGG, FLAC, PNG, JPG or WebP.`);
  if (isImageExt && file.size > MAX_IMAGE_BYTES) throw new MediaImportError(`"${file.name}" is larger than 50 MB. Please use a smaller image.`);
  // Browsers report different MIME types for the same file (Firefox: .ogg = application/ogg),
  // so the MIME check only rejects clearly non-media types; magic bytes below are the real check.
  if (file.type && !isMediaMime(file.type)) {
    throw new MediaImportError(`"${file.name}" does not look like a video or audio file.`);
  }
  const container = await sniffContainer(file);
  if (!container) throw new MediaImportError(`"${file.name}" has an unrecognised or damaged file header.`);
  if (isImageExt !== IMAGE_CONTAINERS.includes(container)) throw new MediaImportError(`"${file.name}" has the wrong extension for its contents.`);
  return isImageExt ? 'image' : isVideoExt ? 'video' : 'audio';
}

/** Read duration, dimensions and codec support with mediabunny (reads headers only, not the whole file). */
async function probe(file: Blob, kind: MediaKind) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const duration = await input.computeDuration();
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    if (kind === 'video' && !video) throw new MediaImportError('This file has no video track.');
    if (kind === 'audio' && !audio) throw new MediaImportError('This file has no audio track.');
    if (video && !(await video.canDecode())) {
      throw new MediaImportError(`Your browser can't decode this video's codec (${video.codec ?? 'unknown'}). Try converting it to H.264 MP4.`);
    }
    const audioOk = audio ? await audio.canDecode() : false;
    return {
      duration,
      width: video?.displayWidth,
      height: video?.displayHeight,
      hasAudio: !!audio && audioOk,
    };
  } finally {
    input.dispose?.();
  }
}

/** Grab a small JPEG thumbnail from a video using the browser's own decoder. */
export function makeThumbnail(file: Blob, at = 0.5): Promise<string | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'auto';
    v.playsInline = true;
    const done = (r?: string) => { URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); resolve(r); };
    const timer = setTimeout(() => done(undefined), 8000);
    v.onloadedmetadata = () => { v.currentTime = Math.min(at, Math.max(0, v.duration / 2)); };
    v.onseeked = () => {
      clearTimeout(timer);
      try {
        const w = 240, h = Math.round((240 * v.videoHeight) / Math.max(1, v.videoWidth)) || 135;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d')!.drawImage(v, 0, 0, w, h);
        done(c.toDataURL('image/jpeg', 0.7));
      } catch { done(undefined); }
    };
    v.onerror = () => { clearTimeout(timer); done(undefined); };
    v.src = url;
  });
}

/** Compute ~400 normalized peaks for an audio file (skipped for very large files). */
export async function makeWaveform(file: Blob, bins = 400): Promise<number[] | undefined> {
  if (file.size > 150 * 1024 ** 2) return undefined;
  try {
    const AC = window.OfflineAudioContext;
    const ctx = new AC(1, 1, 44100);
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    const data = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / bins));
    const peaks: number[] = [];
    let max = 0;
    for (let i = 0; i < bins; i++) {
      let p = 0;
      const s = i * step, e = Math.min(data.length, s + step);
      for (let j = s; j < e; j += 8) p = Math.max(p, Math.abs(data[j]));
      peaks.push(p);
      max = Math.max(max, p);
    }
    return peaks.map((p) => (max ? +(p / max).toFixed(3) : 0));
  } catch {
    return undefined;
  }
}

/** Decode an image once to check it and make a thumbnail (keeps transparency in PNG/WebP). */
async function probeImage(file: Blob): Promise<{ width: number; height: number; thumbnail: string | undefined }> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { throw new MediaImportError('This image could not be decoded. It may be damaged.'); }
  try {
    if (bmp.width * bmp.height > MAX_IMAGE_PIXELS) throw new MediaImportError('This image is too large (max 8192 × 8192 pixels).');
    const w = 240, h = Math.max(1, Math.round((240 * bmp.height) / Math.max(1, bmp.width)));
    let thumbnail: string | undefined;
    try {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
      thumbnail = c.toDataURL('image/png');
    } catch { thumbnail = undefined; }
    return { width: bmp.width, height: bmp.height, thumbnail };
  } finally {
    bmp.close();
  }
}

export async function importFile(file: File): Promise<MediaAsset> {
  const kind = await validateFile(file);
  if (kind === 'image') {
    const img = await probeImage(file);
    return {
      id: uid('asset'), name: file.name.slice(0, 120), kind, mimeType: file.type || 'image/png', size: file.size,
      duration: 0, width: img.width, height: img.height, hasAudio: false, thumbnail: img.thumbnail, createdAt: Date.now(),
    };
  }
  let meta;
  try {
    meta = await probe(file, kind);
  } catch (e) {
    if (e instanceof MediaImportError) throw e;
    throw new MediaImportError(`Couldn't read "${file.name}". The file may be damaged or use an unsupported codec.`);
  }
  if (!meta.duration || !Number.isFinite(meta.duration)) throw new MediaImportError(`"${file.name}" has no playable duration.`);
  const asset: MediaAsset = {
    id: uid('asset'),
    name: file.name.slice(0, 120),
    kind,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    duration: meta.duration,
    width: meta.width,
    height: meta.height,
    hasAudio: kind === 'audio' ? true : meta.hasAudio,
    createdAt: Date.now(),
  };
  if (kind === 'video') asset.thumbnail = await makeThumbnail(file);
  else asset.waveform = await makeWaveform(file);
  return asset;
}

