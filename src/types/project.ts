/**
 * Core project data model for Apni Editing.
 * Everything the editor needs to reopen a project lives here (no UI-only state).
 * Times are in seconds.
 */
import type { ReframeSettings } from '../engine/reframe';

/** 'lut' = a colour look-up table (.cube) used by clip colour grading; 'font' = an uploaded font file. */
export type MediaKind = 'video' | 'audio' | 'image' | 'lut' | 'font';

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
  /** For kind 'font': the family name text clips use. */
  fontFamily?: string;
  /** Made on this device from another asset (e.g. a reversed copy). */
  derived?: { op: 'reverse' | 'matte'; from: string; in: number; out: number };
  createdAt: number;
}

/** Output values (0..1) of a tone curve at inputs 25 %, 50 %, 75 % (identity = [0.25, 0.5, 0.75]). */
export type CurvePoints = [number, number, number];
export interface Curves { master: CurvePoints; r: CurvePoints; g: CurvePoints; b: CurvePoints }

export interface Adjustments {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  exposure: number; // -100..100
  blur: number; // 0..20 px
  filter: FilterPreset;
  // --- colour grading (GPU pass, v2) ---
  temperature: number; // -100 (cool) .. 100 (warm)
  tint: number; // -100 (green) .. 100 (magenta)
  highlights: number; // -100..100
  shadows: number; // -100..100
  /** v1.1 colour workspace (optional in older projects; migration fills neutral values) */
  whites: number; // -100..100 white point
  blacks: number; // -100..100 black point
  vibrance: number; // -100..100 saturation that protects already-saturated colours
  /** HSL per colour band: red, yellow, green, cyan, blue, magenta. Hue in degrees (-30..30), sat/lum -100..100. */
  hsl: { h: number[]; s: number[]; l: number[] };
  /** Colour wheels: [hue degrees 0..360, amount 0..100] for shadows, midtones, highlights. */
  wheels: { shadows: [number, number]; midtones: [number, number]; highlights: [number, number] };
  red: number; // -100..100 channel gain
  green: number;
  blue: number;
  curves: Curves;
  lutAssetId: string | null;
  lutIntensity: number; // 0..1
  vignette: number; // 0..100
  sharpen: number; // 0..100 (unsharp mask, GPU/CPU pass)
  // --- creative effects (v1.1, optional in older projects; migration fills 0) ---
  glow: number; // 0..100 soft bloom of bright areas
  grayscale: number; // 0..100 %
  sepia: number; // 0..100 %
  hue: number; // -180..180 degrees
  /** Effects switched off without losing their settings (effects stack enable/disable). */
  disabled?: EffectKey[];
}

/** Effects in the effects stack, each backed by one Adjustments field. */
export type EffectKey = 'blur' | 'sharpen' | 'brightness' | 'contrast' | 'saturation' | 'exposure' | 'vignette' | 'glow' | 'grayscale' | 'sepia' | 'hue';

export type FilterPreset = 'none' | 'mono' | 'sepia' | 'warm' | 'cool' | 'vivid' | 'fade' | 'noir' | 'golden' | 'teal-orange' | 'vintage';

export interface Transform {
  scale: number; // 0.1..4
  x: number; // offset in output pixels (at 1080p reference), relative to center
  y: number;
  rotation: 0 | 90 | 180 | 270; // orientation fix
  angle: number; // free rotation in degrees (-180..180)
  opacity: number; // 0..1
  flipH: boolean;
  // crop as fractions of the source (0..1)
  crop: { left: number; top: number; right: number; bottom: number };
}

interface ClipBase {
  id: string;
  start: number; // timeline position (s)
  /** Clips sharing a groupId are selected, moved and deleted together (optional; older projects have none). */
  groupId?: string;
}

/** 'snappy', 'smooth' and 'overshoot' are cubic-bezier curves (see engine/animation.ts BEZIERS). */
export type Ease = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'snappy' | 'smooth' | 'overshoot';
/** t = seconds from the clip start; v = value in the property's own units. */
export interface Keyframe { t: number; v: number; ease: Ease }
/** Transform properties plus effect properties (video/image clips only) that can be keyframed. */
export type AnimProp = 'x' | 'y' | 'scale' | 'angle' | 'opacity' | 'brightness' | 'contrast' | 'saturation' | 'blur';
export type EffectAnimProp = 'brightness' | 'contrast' | 'saturation' | 'blur';
export type Keyframes = Partial<Record<AnimProp, Keyframe[]>>;

export type TransitionType = 'fade' | 'dissolve' | 'slide-left' | 'slide-right' | 'slide-up' | 'slide-down' | 'wipe' | 'zoom' | 'blur';
export interface Transition { type: TransitionType; duration: number }

interface VisualProps {
  keyframes: Keyframes;
  transitionIn: Transition | null;
  transitionOut: Transition | null;
}

export interface VideoClip extends ClipBase, VisualProps {
  type: 'video';
  assetId: string;
  in: number; // source in-point (s)
  out: number; // source out-point (s)
  speed: number; // 0.25..4
  volume: number; // 0..2
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  preservePitch: boolean;
  /** Volume automation: v = volume (0..2) at t seconds from the clip start. Overrides `volume` when set. */
  volumeKeys?: Keyframe[];
  /** Audio studio (optional): EQ, basic clean-up and ducking. */
  audioFx?: AudioFx;
  adjustments: Adjustments;
  transform: Transform;
  mask?: ClipMask | null;
  chroma?: ChromaKey | null;
  /** AI background removal: a matte video made on this device (see engine/matte.ts). */
  bgRemoval?: BackgroundRemoval | null;
  /** Smart reframe: subject track + framing choices; the result lives in transform.scale and keyframes x/y. */
  reframe?: ReframeSettings | null;
  /** Set while the clip plays a reversed copy: the original asset and range, to play forward again. */
  reversed?: { assetId: string; in: number; out: number } | null;
}

/** A still image (PNG/JPG/WebP, transparency kept) or sticker placed on a video track (layer). */
export interface ImageClip extends ClipBase, VisualProps {
  type: 'image';
  assetId: string;
  duration: number;
  adjustments: Adjustments;
  transform: Transform;
  mask?: ClipMask | null;
  chroma?: ChromaKey | null;
}

/** Shape mask in the clip's own frame (0..1 of the cropped picture). */
export interface ClipMask {
  enabled?: boolean;
  shape: 'rect' | 'ellipse';
  x: number; y: number; w: number; h: number;
  /** Soft edge as a fraction of the smaller side (0..0.5). */
  feather: number;
  invert: boolean;
}

/** Background removal settings; the matte asset covers the clip's source range in..out. */
export interface BackgroundRemoval {
  enabled?: boolean;
  matteAssetId: string;
  /** source range the matte was made for */
  in: number;
  out: number;
  /** -1..1: grow (−) or shrink (+) the kept subject */
  shift?: number;
  /** 0..1 edge softness */
  softness?: number;
  /** keep the background, remove the subject */
  invert?: boolean;
  quality?: 'fast' | 'best';
}

/** Chroma key (green screen). */
export interface ChromaKey {
  enabled?: boolean;
  color: string; // key colour, e.g. #00ff00
  similarity: number; // 0..1 how close to the key colour becomes transparent
  smoothness: number; // 0..1 soft edge width
  spill: number; // 0..1 remove key colour from edges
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
  preservePitch: boolean;
  volumeKeys?: Keyframe[];
  audioFx?: AudioFx;
}

/** Per-clip audio processing, identical in preview (Web Audio) and export (same biquad maths). */
export interface AudioFx {
  /** 3-band EQ in dB (-12..12): low shelf 120 Hz, peak 1 kHz, high shelf 8 kHz. */
  eq: { low: number; mid: number; high: number };
  /** Basic clean-up: high-pass 80 Hz (rumble) + low-pass 12 kHz (hiss). Not AI noise removal. */
  cleanup: boolean;
  /** Lower this clip by this many dB (0..24) while other audio plays (time-based ducking). */
  duck: number;
}

export type TextAnimation = 'none' | 'fade' | 'slide-up' | 'pop' | 'typewriter';

export interface TextClip extends ClipBase, VisualProps {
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
  weight: number; // 100..900
  italic: boolean;
  outlineColor: string;
  outlineWidth: number; // px at 1080 reference, 0 = none
  shadow: boolean;
  angle: number; // degrees
  scale: number;
  opacity: number; // 0..1
  /** Word highlighting for captions: 'karaoke' fills words as they are spoken, 'word' lights only the current word. */
  highlight?: { mode: 'karaoke' | 'word'; color: string } | null;
  /** Extra space between letters in px at 1080 reference (0 = normal). */
  letterSpacing?: number;
  /** Line height as a multiple of the font size (default 1.25). */
  lineHeight?: number;
}

export type Clip = VideoClip | AudioClip | TextClip | ImageClip;
export type VisualClip = VideoClip | ImageClip;
export type MediaClip = VideoClip | AudioClip | ImageClip;
export type TrackType = 'video' | 'audio' | 'text';

export interface Track {
  id: string;
  type: TrackType;
  name: string;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
  solo: boolean;
  /** Special purpose: the auto/imported subtitle track. */
  role?: 'subtitles';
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
  version: 2;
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
