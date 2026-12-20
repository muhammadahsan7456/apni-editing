/**
 * Core project data model for Apni Editing.
 * Everything the editor needs to reopen a project lives here (no UI-only state).
 * Times are in seconds.
 */

export type MediaKind = 'video' | 'audio';

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  mimeType: string;
  size: number;
  duration: number; // seconds
  width?: number;
  height?: number;
  hasAudio?: boolean;
  thumbnail?: string; // small data URL (JPEG)
  waveform?: number[]; // normalized peaks 0..1 (audio files)
  createdAt: number;
}

export interface Adjustments {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  exposure: number; // -100..100
  blur: number; // 0..20 px
  filter: FilterPreset;
}

export type FilterPreset = 'none' | 'mono' | 'sepia' | 'warm' | 'cool' | 'vivid' | 'fade';

export interface Transform {
  scale: number; // 0.1..4
  x: number; // offset in output pixels, relative to center
  y: number;
  rotation: 0 | 90 | 180 | 270;
  flipH: boolean;
  // crop as fractions of the source (0..1)
  crop: { left: number; top: number; right: number; bottom: number };
}

interface ClipBase {
  id: string;
  start: number; // timeline position (s)
}

export interface VideoClip extends ClipBase {
  type: 'video';
  assetId: string;
  in: number; // source in-point (s)
  out: number; // source out-point (s)
  speed: number; // 0.25..4
  volume: number; // 0..2
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  adjustments: Adjustments;
  transform: Transform;
}

export interface AudioClip extends ClipBase {
  type: 'audio';
  assetId: string;
  in: number;
  out: number;
  speed: number;
  volume: number;
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
}

export type TextAnimation = 'none' | 'fade' | 'slide-up' | 'pop' | 'typewriter';

export interface TextClip extends ClipBase {
  type: 'text';
  duration: number;
  text: string;
  fontFamily: string;
  fontSize: number; // px at output resolution height 1080
  color: string;
  background: string; // '' = none
  bold: boolean;
  align: 'left' | 'center' | 'right';
  x: number; // 0..1 of width (anchor)
  y: number; // 0..1 of height
  animation: TextAnimation;
}

export type Clip = VideoClip | AudioClip | TextClip;
export type TrackType = 'video' | 'audio' | 'text';

export interface Track {
  id: string;
  type: TrackType;
  name: string;
  muted: boolean;
  hidden: boolean;
  clips: Clip[];
}

export interface ProjectSettings {
  width: number;
  height: number;
  fps: number;
  background: string;
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  version: 1;
  settings: ProjectSettings;
  assets: MediaAsset[];
  tracks: Track[];
  thumbnail?: string;
}

export const ASPECT_PRESETS = {
  '16:9': { width: 1920, height: 1080, label: 'YouTube / Landscape' },
  '9:16': { width: 1080, height: 1920, label: 'Reels / TikTok / Shorts' },
  '1:1': { width: 1080, height: 1080, label: 'Square post' },
  '4:5': { width: 1080, height: 1350, label: 'Instagram portrait' },
} as const;
export type AspectPreset = keyof typeof ASPECT_PRESETS;
