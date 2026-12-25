# Feature status (Master Development Mission, 2026-12-24)

Legend: ✅ working and tested · 🟡 partial (limits in KNOWN_LIMITATIONS.md) · ⛔ not built · NOT TESTED = no environment here.

Tested in: Linux Chromium (desktop + Pixel 7 emulation) and Linux Firefox, locally and on https://apni-editing.vercel.app. **NOT TESTED:** Windows Chrome/Edge, macOS, Safari/iOS, real phones, screen readers.

| Area | Feature | Status | How to use | Evidence (tests/e2e) |
|---|---|---|---|---|
| Deploy | SPA routes, refresh, back/forward | ✅ | — | live-routes (live), site.spec |
| Deploy | Asset caching, security headers (CSP, nosniff, frame protection, HSTS) | ✅ | — | unit deploy-config, live curl |
| Reliability | Save failure Retry, leave warning, export error recovery, route error screen | ✅ | automatic | v07-reliability |
| Timeline | Multi-select, snapping, move, trim, split, duplicate, delete, ripple delete | ✅ | timeline toolbar / keys | v03-editing, qa-editor |
| Timeline | Ripple editing mode (trim + delete close gaps) | ✅ | toolbar ↔ or `R` | v07-timeline |
| Timeline | Clip groups | ✅ | `Ctrl+G` / `Ctrl+Shift+G`, clip menu | v07-timeline |
| Timeline | Track rename, menu (lock, hide, mute, solo, move, select, close gaps, add/remove) | ✅ | ⋮ on a track, right-click, double-click name | v07-timeline |
| Timeline | Edit-point navigation, frame-accurate drops, zoom, fit | ✅ | `↑`/`↓`, `End`, +/− | v07-timeline |
| Motion | Keyframes: position, scale, rotation, opacity, brightness, contrast, saturation, blur; volume automation | ✅ | Animate tab ◆ | v02-features, v07-motion |
| Motion | Eases incl. bezier (smooth, snappy, overshoot) | ✅ | keyframe easing menu | unit v07-animation, v07-motion |
| Motion | Speed 0.25–4× with pitch keep, speed ramp | ✅ (ramp is stepped) | Edit → Speed | v07-motion |
| Motion | Reverse playback (real reversed copy: preview, seek, trim, speed, export, reversed sound; Play forward; cancel) | ✅ (up to 3 min per clip) | Edit → Speed → Reverse clip | unit reverse, v08-reverse (Chromium + Firefox) |
| Motion | AI background removal (MODNet on device; cut-out in preview + export; transparent WebM; colour/image/video replacement; edge softness/shift/invert; cancel) | ✅ (up to 2 min per run; person-style subjects) | Inspector → Remove background (AI) | v08-bgremoval (Chromium + Firefox) |
| Effects | Searchable effects stack with enable/disable/remove/reset; glow, grayscale, sepia, hue, blur, sharpen, vignette… | ✅ | Effects tool | v07-effects |
| Effects | Transitions incl. blur; looks/filters; saved looks | ✅ | Animate tab, Filters, Color → Looks | v02-features, v05, v07-effects |
| Colour | Temp, tint, exposure, highlights, shadows, whites, blacks, vibrance, RGB, HSL, wheels, curves, LUT, before/after | ✅ | Color tab, preview ◫ | v05, v07-color |
| Audio | Waveform, volume, fades, automation, mute/solo, EQ, rumble/hiss filter, ducking, detach audio | ✅ (clean-up is a basic filter) | Audio tab | v05, v07-audio |
| Subtitles | On-device Whisper (consent, progress), edit, timing, sync, SRT in/out, styles, fonts | ✅ | Subtitles tool | subtitles.spec, live-hf (live) |
| Subtitles | Karaoke / current-word highlight, caption animation, split/merge/add, speaker labels | ✅ (word timing estimated) | Subtitles → Style / list | v07-subtitles |
| Subtitles | Speaker diarisation (heuristic voice colour + pitch grouping, Speaker 1/2…; rename, per-cue correction, SRT; local, no model) | ✅ (similar voices / overlap can be mixed up) | Subtitles → Speakers | v08-speakers (Chromium + Firefox), unit voice |
| Smart | Silence removal, scene cuts, loudness normalise, clean voice | ✅ | Smart tool | v02-features, v07-smart |
| Export | Export queue (several jobs, one at a time; Waiting/Processing/Completed/Failed/Cancelled, progress, ETA, cancel, retry, duplicate guard, storage check; refresh → Interrupted + Retry) | ✅ (jobs cannot continue after a refresh; finished files not kept across reload) | Export → Queue | v08-queue (Chromium + Firefox), unit exportQueue |
| Smart | Smart clip suggestions (heuristics: continuous sound + scene changes; preview, edit times, accept, reject; accepted ones become new clips, original untouched) | ✅ | Smart tab → Clip suggestions | v08-suggestions (Chromium + Firefox), unit suggest |
| Smart | Subject-tracking smart reframe (16:9, 9:16, 1:1, 4:5; manual zoom/shift/steadiness; heuristic subject finder; export matches preview) | ✅ (up to 15 min per run; upright clips) | Inspector → Smart reframe | v08-reframe (Chromium + Firefox), unit reframe |
| Text | Presets incl. lower thirds, font upload, letter/line spacing, outline/shadow/box, animations | ✅ | Text tool, Text inspector | qa-editor, v07-text |
| Graphics | Stickers, shapes (6 kinds, any colour) | ✅ | Stickers tool, Text tool → Shapes | v02-features, v07-text |
| Visual | Crop, transform, PiP via overlay, masks (rect/ellipse, feather, invert), chroma key | ✅ | Edit tab | v07-masks |
| Export | 720p–4K (probed), 16:9/9:16/1:1/4:5/custom, 24–60 fps, quality, bitrate, codecs, audio quality, file name, cancel, retry | ✅ | Export | v06-export, v07-export, editor.spec |
| Export | AAC audio | 🟡 used when the browser can encode it; Linux test browsers encode Opus | Export → Advanced | v06-export (codec probe) — Windows NOT TESTED |
| Export | Export queue | ⛔ | — | KNOWN_LIMITATIONS |
| Projects | Autosave, manual save, rename, duplicate, delete confirm, .apni backup/restore + migration, storage meter, templates, undo after reload | ✅ | Projects page, Settings, New project | v06-backup, v07-projects |
| UI | Responsive 320×568 → 1920×1080 incl. 1280×720, phone sheets, touch drag | ✅ (emulated) | — | responsive.spec |
| Performance | 60 MB / 60 s 1080p import + export, 84-clip timeline | ✅ | — | perf.spec, v07-perf |
