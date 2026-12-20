# Changelog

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
