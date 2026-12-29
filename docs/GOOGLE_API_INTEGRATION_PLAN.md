# Google APIs & Cloud AI Integration Plan (Optional / Deferred)

> **Core Principle:** Existing Apni Editing features (timeline, effects, colour, Whisper auto-subtitles, MODNet background removal, heuristics, MP4/WebM export) run **100% locally in the browser** and **do not depend on Google APIs**.

## 1. Google Sign-In (Optional)
- **Why:** Convenience sign-in alongside email/password (`User.googleSub` prepared in Prisma).
- **Cost:** Free (Google Identity Services / OAuth 2.0, no billing required).
- **Env:** `GOOGLE_CLIENT_ID` (backend). Never compulsory; email/password works independently.

## 2. Optional Future Cloud AI (e.g. Gemini API for Video Summarisation)
- **Why:** Features like long-video summarisation or multi-language translation that exceed browser WebAssembly limits.
- **Cost:** Has a free tier with rate limits; production volume requires Google AI Studio / Cloud billing.
- **Abstraction:** `CloudAiProvider` & `GoogleAiStubProvider` (`backend/src/integrations/ai/ai.provider.ts`).
- **Security:** `GOOGLE_AI_API_KEY` stays strictly on the backend, never exposed in frontend code. Fails gracefully with `usedFallback: true` when unconfigured.
