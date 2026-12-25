# Independent Full Project Audit — Apni Editing

- **Date:** 2026-12-25
- **Auditor:** Independent QA & Release Audit (Windows 11 x64)
- **Branch / Base Commit:** `qa/full-project-audit-fixes` branched from `main` (`8c72298`, containing `e5f0c39`)
- **Production URL Checked:** `https://apni-editing.vercel.app/` (`200 OK`, full security headers verified)

---

## 1. Environment & Coverage

| Environment | Status | Scope Verified |
|---|---|---|
| Node.js `v26.15.1` / `npm 11.21.3` | ✅ Tested | `typecheck`, `lint`, `vitest`, `vite build` |
| Playwright Chromium `161.0.8219.4` (Desktop 1440×900) | ✅ Tested | All core + v0.2–v0.8 E2E workflows, exports, `ffprobe` |
| Playwright Chromium (9 viewports, 320×568 → 1920×1080 + touch) | ✅ Tested | `responsive.spec.ts` (11/11) |
| Playwright Firefox `162.0.1` | ✅ Tested | `site.spec.ts`, `editor.spec.ts`, `security.spec.ts` (19/19) |
| Personal Windows Chrome / Edge / Safari / Physical Phones | ⛔ NOT TESTED | Chrome DevTools remote-debugging port unavailable in host environment |

---

## 2. Feature Verification Matrix

| Feature | Source Implementation | Frontend Access | Actual Interaction | Preview Result | Export Result | Persistence | Status |
|---|---|---|---|---|---|---|---|
| Create / Rename / Duplicate / Delete / Search Projects | `services/projects.ts`, `Dashboard.tsx`, `Projects.tsx` | `/app`, `/app/new`, `/app/projects` | Verified | N/A | N/A | IndexedDB (`idb`) | **PASS** |
| `.apni` Backup & Restore + Migration | `services/backup.ts`, `useProjectActions.tsx` | Project card menu & header | Verified (`v06-backup.spec.ts`) | Verified | Verified | Restores full project + media | **PASS** |
| Multi-track Timeline, Snap, Ripple (`R`), Groups (`Ctrl+G`) | `engine/timeline.ts`, `Timeline.tsx` | Main editor timeline | Verified (`v03-editing`, `v07-timeline`) | Verified | Verified | Saved + 30-step undo on reload | **PASS** |
| Keyframes, Bezier Easing, Speed Ramp | `engine/animation.ts`, `Inspector.tsx` | Inspector → `Animate` & `Edit → Speed` | Verified (`v02-features`, `v07-motion`) | Verified | Verified | Saved + undoable | **PASS** |
| Reverse Playback (real reversed copy) | `engine/reverse.ts`, `services/process.ts` | Inspector → `Edit → Reverse clip` | Verified (`v08-reverse.spec.ts`) | Plays backwards | Exported MP4 reversed | Saved + undoable | **PASS** |
| Effects Studio & Transitions (incl. Blur) | `LeftPanel.tsx`, `engine/render.ts` | Tool rail → `Effects` / `Animate` | Verified (`v07-effects.spec.ts`) | Verified | Verified (`ffprobe` + pixels) | Saved | **PASS** |
| Colour Workspace (Wheels, HSL, Curves, LUT, Before/After) | `engine/color.ts`, `ColorWheel.tsx`, `CurveEditor.tsx` | Inspector → `Color` + Preview `◫` | Verified (`v05`, `v07-color`) | WebGL2 + CPU | Matches preview | Saved | **PASS** |
| Audio Studio (EQ, Rumble/Hiss, Ducking, Normalize, Detach) | `utils/biquad.ts`, `services/analysis.ts`, `Inspector.tsx` | Inspector → `Audio` & `Smart` | Verified (`v07-audio`, `v07-smart`) | Web Audio | Measured in exported MP4 | Saved | **PASS** |
| Subtitles (Whisper on-device, Karaoke, Cue Edit, Speakers, SRT) | `workers/transcribe.worker.ts`, `SubtitlesPanel.tsx`, `SpeakersSection.tsx` | Tool rail → `Subtitles` | Verified (`subtitles`, `v07-subtitles`, `v08-speakers`) | Rendered on canvas | Burned-in + SRT export | Saved | **PASS** |
| Smart Clip Suggestions (Heuristics) | `engine/suggest.ts`, `ClipSuggestions.tsx` | Tool rail → `Smart` | Verified (`v08-suggestions.spec.ts`) | Preview range works | Added clips export | Saved | **PASS** |
| Smart Reframe (Heuristic Subject Tracking) | `engine/reframe.ts`, `ReframeTool.tsx` | Inspector → `Edit → Smart reframe` | Verified (`v08-reframe.spec.ts`) | Follows subject | Matches preview | Saved | **PASS** |
| AI Background Removal (MODNet on-device) | `workers/vision.worker.ts`, `services/vision.ts` | Inspector → `Edit → Remove background (AI)` | Verified (`v08-bgremoval.spec.ts`) | Cut-out + replacement | Transparent WebM & MP4 | Saved | **PASS** |
| Text, Custom Fonts, Shapes & Stickers | `fonts.ts`, `shapes.ts`, `stickers.ts`, `LeftPanel.tsx` | Tool rail → `Text` / `Stickers`, `Inspector` | Verified (`v02`, `v07-text`) | Verified | Custom font & shapes in MP4 | Saved | **PASS** |
| Masks & Chroma Key | `engine/mask.ts`, `engine/chroma.ts`, `Inspector.tsx` | Inspector → `Edit → Mask / Chroma key` | Verified (`v07-masks.spec.ts`) | Verified | Verified | Saved | **PASS** |
| Export Studio & Export Queue | `ExportDialog.tsx`, `exportQueue.ts`, `export.worker.ts` | TopBar → `Export` (`New export` / `Queue`) | Verified (`v06-export`, `v07-export`, `v08-queue`) | Export preview plays | `ffprobe` verified MP4/WebM | Queue state persists | **PASS** |

---

## 3. Bugs Discovered & Fixed in This Audit

1. **P2 — Stale `Background removal [Planned]` notice in Editor `SmartTab` (`src/features/editor/LeftPanel.tsx`):**
   - *Cause:* Leftover `ComingSoonBadge` from before Phase 2 of Remaining Features added MODNet background removal to `Inspector.tsx`.
   - *Fix:* Removed unused `ComingSoonBadge` import and updated the card to accurately direct users to `Edit → Remove background (AI)` and `Subtitles`.
2. **P2 — Stale `'planned'` statuses on `/features` and `/ai-tools` (`src/pages/site/Features.tsx`, `src/pages/site/AiTools.tsx`):**
   - *Cause:* Public marketing pages had not been updated after Phases 1–14 and Remaining Features 1–6 shipped.
   - *Fix:* Marked Reverse playback, Audio clean-up/EQ/ducking/normalisation, Background removal (MODNet), Smart reframe (heuristics), Clip suggestions (heuristics), Caption styling/karaoke, and Export queue as `'available'` with honest descriptions. Kept unbuilt items (`Podcast to Shorts`, `Video summarisation`, `Face tracking`, `Cloud sync across devices`) as `'planned'`.
3. **P3 — `tests/e2e/v08-bgremoval.spec.ts` hard-returned `404` when `tests/fixtures/models` was absent:**
   - *Cause:* Unlike `subtitles.spec.ts` (which falls back to `route.continue()`), `v08-bgremoval.spec.ts` returned HTTP 404, causing a 240s timeout if `scripts/fetch-vision-models.mjs` had not been run first.
   - *Fix:* Updated `serveModels` to fall back to `route.continue()`, and fetched `Xenova/modnet` locally via `scripts/fetch-vision-models.mjs` so both tests pass (`2/2`).
