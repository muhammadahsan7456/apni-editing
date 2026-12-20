/**
 * Provider-independent AI service interfaces. No AI feature is implemented yet;
 * the UI labels every AI tool "Coming soon". Implementations must run locally
 * (e.g. transformers.js / ONNX Runtime Web / MediaPipe) or use a provider the
 * owner explicitly approves. Never call a paid API from the frontend.
 */
export interface AiCapability {
  id: 'subtitles' | 'silence-removal' | 'scene-detection' | 'highlights' | 'background-removal' | 'audio-enhance' | 'reframe' | 'face-tracking' | 'summarize' | 'podcast-to-shorts' | 'caption-style' | 'clip-suggestions';
  /** Approximate one-time model download in MB (0 = no model). Check free space before downloading. */
  modelSizeMb: number;
  runsLocally: boolean;
  licence: string;
}

export interface TimeRange { start: number; end: number }

export interface TranscriptSegment extends TimeRange { text: string; confidence?: number }

export interface AiProgress { stage: string; value: number }

export interface SubtitleProvider {
  transcribe(audio: Float32Array, sampleRate: number, opts: { language?: string; onProgress?: (p: AiProgress) => void; signal?: AbortSignal }): Promise<TranscriptSegment[]>;
}

export interface SilenceDetector {
  /** Returns ranges that are silent (below threshold dBFS for at least minDuration seconds). */
  detect(audio: Float32Array, sampleRate: number, opts: { thresholdDb: number; minDuration: number }): Promise<TimeRange[]>;
}

export interface SceneDetector {
  detect(video: Blob, opts: { threshold: number; onProgress?: (p: AiProgress) => void; signal?: AbortSignal }): Promise<number[]>;
}
