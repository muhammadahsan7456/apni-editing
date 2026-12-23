# Implementation checklist — Master Development Mission (started 2026-12-23)

Phase 0 audit of the code at `3ec6fa1` (main). Branch for work: `dev`; verified milestones are merged into `main` (Vercel deploys `main`).

## Architecture (verified)
React 19 + TypeScript + Vite 7 + Tailwind v4 · Zustand stores (`editorStore` with history, `settingsStore`, `workspaceStore`) · IndexedDB via `idb` (projects + media blobs, `services/storage.ts`) · Mediabunny/WebCodecs decode/encode · workers: `export.worker.ts`, `transcribe.worker.ts` (Whisper base via @huggingface/transformers, ORT wasm bundled locally), `analysis.worker.ts` (silence/scene) · WebGL2 colour pipeline with CPU fallback (`engine/color.ts`) · Playwright (Chromium desktop, Pixel 7 emulation, Firefox) + Vitest. 8 runtime deps, all used; no paid services.

## Status legend
✅ done & tested · 🟡 partial · ⛔ missing · 🧪 needs research (browser limits)

| Area | Status | Notes |
|---|---|---|
| SPA routing on Vercel | ✅ | `vercel.json` rewrite (3ec6fa1), live-verified |
| Asset caching / security headers | ✅ | Phase 1 (8c2749a), live-verified |
| Error handling | ✅ | save Retry + leave warning, export Try again, route recovery (Phase 1) |
| Mobile sheet duplicate title | ✅ | Phase 1 |
| Timeline: split, duplicate, delete, ripple delete, move, trim, multi-select, snapping, track lock/hide/mute/solo, track reorder, close gaps, context menu, zoom | ✅ | |
| Timeline: ripple editing, track rename + track menu, clip groups, edit-point navigation, frame-accurate drops | ✅ | Phase 2 (fit-to-project, zoom, snapping toggle and frame stepping already existed) |
| Keyframes x/y/scale/angle/opacity + brightness/contrast/saturation/blur, 7 eases incl. bezier; volume automation | ✅ | Phase 3 |
| Speed 0.25–4× + pitch preserve, speed ramps | ✅ | reverse 🧪 (see KNOWN_LIMITATIONS) |
| Transitions fade/dissolve/slide×4/wipe/zoom/blur | ✅ | blur added in Phase 4 |
| Effects studio: searchable stack with enable/disable/remove/reset; blur, sharpen, glow, vignette, brightness, exposure, contrast, saturation, hue, grayscale, sepia; looks | ✅ | Phase 4; user-reorderable stack not offered (fixed render order) |
| Colour: temperature, tint, exposure, brightness, contrast, highlights, shadows, whites, blacks, saturation, vibrance, RGB, HSL bands, colour wheels, curves, LUT, before/after, looks | ✅ | Phase 5 |
| Audio: waveform, volume, fades, automation, mute/solo, pitch-preserving speed, EQ, basic clean-up filter, ducking, detach/replace audio | ✅ | Phase 6 |
| Subtitles: consent, local Whisper, edit, split/merge/add, shift, styles + presets, fonts, animation, karaoke/word highlight (estimated timing), speaker labels, SRT in/out, burn-in | ✅ | Phase 7; diarisation not feasible; one subtitle track |
| Smart tools: silence removal, scene cuts, loudness normalisation, clean voice, export fit/fill reframing | ✅ | Phase 8; subject-tracking reframe, background removal, clip suggestions ⛔ (see KNOWN_LIMITATIONS) |
| Text: fonts + font upload, weight, letter/line spacing, outline, shadow, box, animation, title + lower-third presets; stickers; shapes | ✅ | Phase 9 |
| Crop, transform, PiP via overlay tracks, masks (rect/ellipse, feather, invert), chroma key | ✅ | Phase 10 |
| Export: 720p–4K, 16:9/9:16/1:1/4:5 fit/fill, fps, quality, bitrate, codec probe, cancel | ✅ | custom aspect, filename field, queue ⛔ (Phase 11); AAC only where encoder exists (Linux Chromium: Opus) |
| Projects: autosave, manual save, retry + leave warning, rename, duplicate, delete confirm, .apni backup/restore + migration, storage meter, unused-media cleanup, templates, undo after reload | ✅ | Phase 12 |
| Responsive (8 viewports) | ✅ | add 1280×720 (Phase 13) |
| Performance | ✅ baseline | proxy editing / preview quality ⛔ (Phase 14) |

## Known bugs / debt
- None open at High/Critical after the live audit (2026-12-23).
- Firefox in the test sandbox has no WebGL2 (CPU colour path is used and tested).
- Undo history is memory-only; model revision not hash-pinned.
