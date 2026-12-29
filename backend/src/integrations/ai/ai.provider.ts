/**
 * Provider-independent AI abstraction for optional future cloud AI features.
 * Existing browser-based AI (Whisper subtitles, MODNet background removal, heuristics)
 * remains 100% local and does NOT depend on Google APIs.
 */
export interface AiProviderResult<T> {
  ok: boolean;
  provider: string;
  usedFallback: boolean;
  data?: T;
  message?: string;
}

export interface CloudAiProvider {
  readonly name: string;
  readonly configured: boolean;
  summarizeTranscript(transcript: string): Promise<AiProviderResult<{ summary: string }>>;
}

export class GoogleAiStubProvider implements CloudAiProvider {
  readonly name = 'google-ai';
  readonly configured: boolean;

  constructor(apiKey?: string) {
    this.configured = Boolean(apiKey && apiKey.trim().length > 0);
  }

  async summarizeTranscript(_transcript: string): Promise<AiProviderResult<{ summary: string }>> {
    if (!this.configured) {
      return {
        ok: false,
        provider: this.name,
        usedFallback: true,
        message: 'GOOGLE_AI_API_KEY is not configured. Local editing and on-device Whisper continue to work offline.',
      };
    }
    return {
      ok: false,
      provider: this.name,
      usedFallback: true,
      message: 'Cloud AI execution is disabled until commercial launch approval.',
    };
  }
}
