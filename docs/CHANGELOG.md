# Changelog

## 0.1.0 — 2026-12-20
First working MVP.
- Public website: Home, Features, AI Tools, Pricing, About, Help/FAQ, Contact, Privacy, Terms, Login, Register, 404.
- App: Dashboard (quick-start presets, recent projects, storage meter), New Project, Projects (search/rename/duplicate/delete), Settings (theme, mode, autosave, export default, storage, delete-all, compatibility).
- Editor: multi-track timeline, import video/audio with validation, thumbnails & waveforms, preview with Web Audio, split/trim/move/snap/reorder/duplicate/delete/speed, crop/rotate/flip/scale/position, brightness/contrast/saturation/exposure/blur, 6 filter looks, text overlays with 5 animations, volume up to 200%, fades, mute/hide tracks, undo/redo, autosave, keyboard shortcuts, beginner/advanced modes, responsive mobile layout.
- Export: on-device MP4 (H.264 + AAC where supported) at 720p/1080p, progress, cancel, error handling, in-app preview and download.
- Tests: Vitest unit tests (timeline, history, storage, utils) and Playwright e2e (site pages, full editor workflow incl. export verification with ffprobe, cancel, mobile).
