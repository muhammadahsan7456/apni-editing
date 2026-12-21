# Changelog

(Same as docs/CHANGELOG.md.)

## Unreleased (0.3.0 in progress)
Added (tested in Chromium + Firefox on Linux)
- Auto subtitles: on-device speech recognition with Whisper Base (multilingual, quantised, ~77 MB, MIT) running in ONNX Runtime Web via transformers.js inside a Web Worker. Audio never leaves the device; the model is downloaded once from huggingface.co only after the user confirms, then cached by the browser. Languages: English, Urdu, Hindi, Arabic, Punjabi, Bengali, Turkish, Spanish, French, German (chosen by the user; no auto-detect).
- Subtitles panel: pick the clip and language, progress for download / reading audio / recognising, cancel; editable text and start/end times per subtitle; click to jump; delete; sync shift (±0.1 s for all); style presets (Classic, Boxed, Bold yellow, Minimal), font, size, position, outline, colour, box, bold.
- Subtitles live on a dedicated "Subtitles" text track, so they can be moved, trimmed, split and undone on the timeline, saved with the project and burned into the exported MP4.
- SRT import (also simple WebVTT) and SRT export.
Security
- CSP: `wasm-unsafe-eval` added for WebAssembly; `connect-src` allows huggingface.co / *.hf.co for the user-approved model download only.

## 0.2.0 — 2026-12-20 — Creative tools
Added (completed and tested in Chromium + Firefox on Linux, see QA_REPORT)
- Image layers: import PNG/JPEG/WebP (magic-byte check, 50 MB / 8192 px limits). Images go on an Overlay track on top of video (or the main track for a photo-only project), default 5 s, resizable/rotatable/opacity.
- Stickers: 9 original built-in stickers (Star, Heart, Arrow, Speech bubble, NEW badge, Highlight circle, Sparkle, Check, Subscribe button).
- Keyframes for position X/Y, scale, rotation and opacity on video, image and text clips; linear / ease-in / ease-out / ease-in-out; keyframe markers on the timeline.
- Transitions: fade, dissolve, slide (4 directions) and wipe, in and out, with duration; one-click cross dissolve between neighbouring clips.
- Colour grading: temperature, tint, highlights, shadows, red/green/blue, tone curves (master + RGB), vignette, .cube LUT import (up to 65³, broken files rejected with a message) with intensity, and new looks (Noir, Golden hour, Teal & orange, Vintage). Runs on the GPU (WebGL2) with an identical CPU fallback; the export uses the same code so it matches the preview.
- Text: weight, italic, outline, shadow, rotation, scale, opacity; presets Clean, Outlined, Lower third (dark), Quote.
- Tracks: lock (clips can be selected but not moved, trimmed or deleted) and solo.
- Speed: pitch-preserving option (WSOLA time-stretch) for audio and video sound, up to 10-minute clips.
- Export: 720p, 1080p, 1440p, 4K (2160p) when the browser can encode it (buttons are disabled otherwise); 24/25/30/50/60 fps; four quality levels or exact Mbps; codec choice (H.264, HEVC, VP9, AV1; AAC, Opus) with unsupported options marked.
- Dashboard: drop or pick files to start a project in one step (portrait video makes a 9:16 project); feature overview cards; project cards show media and clip counts.
- Smart tools (local, no AI model, nothing uploaded): silence detection + one-step removal with ripple; scene-cut detection + split at cuts.
Changed
- Inspector reorganised into tabs (Edit, Color, Animate, Audio, Style); duplicate speed buttons removed from the Inspector (they stay in Effects).
- Project format version 2; version 1 projects are migrated automatically when opened.
Planned (not built)
- Auto subtitles and background removal (need an on-device AI model; will ask before downloading), accounts and cloud sync, Safari support.

## 0.1.1 — 2026-12-20 — QA audit
Fixed
- Firefox: New project / import hung on the storage-persistence prompt.
- Firefox: `.ogg` audio rejected because of its `application/ogg` MIME type.
- Undo after "Remove media" left clips without media (blob was deleted immediately).
- Repeated split (S) with a selected clip only worked once.
- Preview could go black while seeking / after pause (Firefox).
- Dev mode (StrictMode) could leave preview audio on a closed AudioContext.
- Timeline drag didn't work with touch.
Improved
- Export audio is mixed in 10-second windows (flat memory use).
- Exported MP4 is streamed to disk (OPFS) instead of RAM where supported.
Tests
- New Playwright suites: `qa-editor` (9 feature tests), `security` (no network uploads), `perf` (60 MB 1080p file); optional Firefox project; MIME unit test.
Docs
- New `docs/QA_REPORT.md`; updated testing, roadmap, security, README.

## 0.1.0 — 2026-12-20
First working MVP.
- Public website: Home, Features, AI Tools, Pricing, About, Help/FAQ, Contact, Privacy, Terms, Login, Register, 404.
- App: Dashboard (quick-start presets, recent projects, storage meter), New Project, Projects (search/rename/duplicate/delete), Settings (theme, mode, autosave, export default, storage, delete-all, compatibility).
- Editor: multi-track timeline, import video/audio with validation, thumbnails & waveforms, preview with Web Audio, split/trim/move/snap/reorder/duplicate/delete/speed, crop/rotate/flip/scale/position, brightness/contrast/saturation/exposure/blur, 6 filter looks, text overlays with 5 animations, volume up to 200%, fades, mute/hide tracks, undo/redo, autosave, keyboard shortcuts, beginner/advanced modes, responsive mobile layout.
- Export: on-device MP4 (H.264 + AAC where supported) at 720p/1080p, progress, cancel, error handling, in-app preview and download.
- Tests: Vitest unit tests (timeline, history, storage, utils) and Playwright e2e (site pages, full editor workflow incl. export verification with ffprobe, cancel, mobile).
