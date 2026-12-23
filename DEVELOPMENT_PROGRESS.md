# Development progress

Current version: 1.0.0-rc.1 (release candidate; v1.0.0 waits for the Windows checklist in docs/RELEASE_CHECKLIST.md)
Latest verified commit: see `git log -1` (updated per milestone below)

## Milestones
| Milestone | Status | Tests |
|---|---|---|
| 0.2.0 creative tools | Completed and tested | unit 37/37, e2e 75/75 |
| 0.3.0 auto subtitles | Completed and tested (Chromium, Firefox; Linux) | unit 43/43; e2e subtitles 2/2 in each browser; full suite 76 passed + 3 fixed and re-run (8/8) |
| 0.3.0 UI redesign (editor, preview, timeline, media, dashboard) | Completed and tested | e2e full suite 89/89 (Chromium desktop, Pixel 7, Firefox) |
| 0.4.0 timeline: multi-select, track reorder, snapping toggle, overlap handling | Completed and tested | unit 48/48; v03-editing 5/5 Chromium + Firefox |
| 0.5.0 sharpen, saved looks, copy/paste grade, volume automation | Completed and tested | unit 51/51; v05 spec 4/4 (Chromium GPU, Firefox CPU); full suite 93/93 |
| 0.6.0 export frame shapes (16:9/9:16/1:1/4:5, fit/fill), project backup/restore, honesty pass on site pages | Completed and tested | v06 specs 4/4 Chromium + Firefox |
| 1.0.0-rc.1 QA | Completed (automated) | unit 51/51; e2e 98/98 incl. 60 MB perf test; audit 0; build OK |
| 1.0.0 final | Blocked on manual Windows Chrome/Edge check | see docs/RELEASE_CHECKLIST.md |
| Mission Phase 0–1: audit, caching, security headers, error recovery (2026-12-23) | Completed, live | 8c2749a; live suite 124/124 |
| Mission Phase 2: ripple editing, clip groups, track menu/rename, edit points (2026-12-23) | Completed, live | bd7a65c; live v07-timeline + routes pass (Chromium, Firefox) |
| Mission Phase 3: bezier eases, effect keyframes, speed ramp (2026-12-23) | Completed, live | 3ffde10 |
| Mission Phase 4: effects studio, glow/grayscale/sepia/hue, blur transition (2026-12-23) | Completed, live | df04363; live 20/20 (Chromium, Firefox) |
| Mission Phase 5: whites/blacks, vibrance, colour wheels, HSL, before/after (2026-12-23) | Completed, live | 9553c38; live 8/8 |
| Mission Phase 6: EQ, clean-up filter, ducking, detach audio (2026-12-24) | Completed, live | 3da634c |
| Mission Phase 7: karaoke/word highlight, caption animation, split/merge/add cues, speaker labels (2026-12-24) | Completed, live | 3da634c; live 12/12 |
| Mission Phase 8: loudness normalisation, clean voice (2026-12-24) | Completed, live | 23940fd |
| Mission Phase 9: font upload, letter/line spacing, shapes (2026-12-24) | Completed, live | 23940fd |
| Mission Phase 10: masks (rect/ellipse, feather, invert), chroma key (2026-12-24) | Completed, live | 23940fd |
| Mission Phase 11: custom aspect ratio, file name, audio quality (2026-12-24) | Completed and tested on dev | see CHANGELOG |
| Mission Phase 12: templates, undo after reload (2026-12-24) | Completed and tested on dev | see CHANGELOG |
| UI/UX redesign (M1 audit → M7 QA, 2026-12-23) | Completed and tested | docs/UI_AUDIT.md; responsive suite at 8 viewports (Chromium mobile emulation + Firefox); see QA_REPORT |

## Already done before this roadmap (0.2.0)
Keyframes (x, y, scale, rotation, opacity; linear/ease), transitions (fade, dissolve, slide, wipe, cross dissolve), colour (brightness … curves, RGB, LUT .cube), track lock/mute/solo/hide, waveforms, fades, pitch-preserving speed, export fps/bitrate/codec/4K-if-supported, silence + scene detection.

## Dependencies added
- @huggingface/transformers 4.3.2 (Apache-2.0) — on-device speech recognition (0.3.0).

## Known limitations
- Automated tests run on Linux Chromium/Firefox only; Safari unsupported/untested; Windows browsers need the manual checklist.
- Pitch-preserving speed limited to 10-minute clips. No reverse playback. No auto language detection for subtitles.
- Speech model download needs internet once (~77 MB); afterwards works offline. Accuracy depends on audio quality; Urdu accuracy of Whisper Base is limited.
- Not tested: Windows browsers, Safari, physical phones.

## Exact next task
Owner runs docs/RELEASE_CHECKLIST.md on Windows; then tag v1.0.0. Next features after 1.0: reverse playback, background removal (on-device segmentation model, ask first), effect reordering, pinned model revision.

## Not planned / honest gaps
- Effect stacking order is fixed (exposure → … → LUT → vignette); effects cannot be reordered.
