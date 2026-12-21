# Development progress

Current version: 0.2.0 released (2fd3ada) · 0.3.0 in progress
Latest verified commit: see `git log -1` (updated per milestone below)

## Milestones
| Milestone | Status | Tests |
|---|---|---|
| 0.2.0 creative tools | Completed and tested | unit 37/37, e2e 75/75 |
| 0.3.0 auto subtitles | Completed and tested (Chromium, Firefox; Linux) | unit 43/43; e2e subtitles 2/2 in each browser; full suite 76 passed + 3 fixed and re-run (8/8) |
| 0.3.0 UI redesign (editor, preview, timeline, media, dashboard) | Completed and tested | e2e full suite 89/89 (Chromium desktop, Pixel 7, Firefox) |
| 0.4.0 timeline: multi-select, track reorder, snapping toggle, overlap handling | Completed and tested | unit 48/48; v03-editing 5/5 Chromium + Firefox |
| 0.5.0 sharpen, saved looks, copy/paste grade, volume automation | Completed and tested | unit 51/51; v05 spec 4/4 (Chromium GPU, Firefox CPU); full suite 93/93 |
| 0.6.0 export presets 9:16 / 1:1, AAC, perf | Pending | – |
| 1.0.0 QA + release | Pending | – |

## Already done before this roadmap (0.2.0)
Keyframes (x, y, scale, rotation, opacity; linear/ease), transitions (fade, dissolve, slide, wipe, cross dissolve), colour (brightness … curves, RGB, LUT .cube), track lock/mute/solo/hide, waveforms, fades, pitch-preserving speed, export fps/bitrate/codec/4K-if-supported, silence + scene detection.

## Dependencies added
- @huggingface/transformers 4.3.2 (Apache-2.0) — on-device speech recognition (0.3.0).

## Known limitations
- Speech model download needs internet once (~77 MB); afterwards works offline. Accuracy depends on audio quality; Urdu accuracy of Whisper Base is limited.
- Not tested: Windows browsers, Safari, physical phones.

## Exact next task
v0.6: export frame shapes 9:16 / 1:1 / 4:5 (fit or fill) — implemented, being tested; then performance review and v1.0 QA.

## Not planned / honest gaps
- Effect stacking order is fixed (exposure → … → LUT → vignette); effects cannot be reordered.
