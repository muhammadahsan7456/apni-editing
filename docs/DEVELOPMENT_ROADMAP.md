# Development Roadmap

Status legend: ✅ Completed and tested · 🟡 Implemented but not fully tested · 🟠 Partially implemented · ⏳ Planned · ⛔ Blocked

| Phase | Item | Status |
|---|---|---|
| 0 | Audit, architecture, docs, MVP definition | ✅ |
| 1 | Vite + React + TS + Tailwind, routing, design system, Vitest + Playwright | ✅ |
| 2 | Public website (11 pages), responsive nav | ✅ (all pages load with zero console errors in e2e) |
| 3 | Dashboard, new project, project management (rename/duplicate/delete/search), IndexedDB storage, autosave | ✅ create/autosave/recovery tested · 🟡 rename/duplicate project UI not e2e-tested |
| 4 | Media import (validation, metadata, thumbnails, waveforms), preview player | ✅ |
| 5 | Timeline (multi-track, drag move, trim handles, snapping, zoom, playhead), split, delete, duplicate, reorder, speed, text overlays, audio volume/fades, undo/redo | ✅ all e2e-tested in Chromium + Firefox (v0.1.1) |
| 6 | Export worker, 720p/1080p presets, progress, cancel, errors, download | ✅ (see TESTING_STRATEGY for results) |
| 7 | Keyframes, transitions (cross-dissolve), color curves/LUTs, image & sticker layers, 4K, audio ducking | ⏳ |
| 8 | AI: auto subtitles (Whisper via transformers.js / whisper.cpp WASM), silence removal (energy-based VAD, no model needed), scene detection | ⏳ next — silence removal is the cheapest first win |
| 9 | QA audit v0.1.1: feature suite, Firefox, security, 60 MB performance test, 7 bugs + 2 perf fixes | ✅ (see QA_REPORT) · ⏳ Windows Chrome/Edge, Safari, real phones, accessibility |
| 10 | Hosting on a free static host (Cloudflare Pages / Netlify / GitHub Pages), custom domain later | ⏳ |

## Next session — start here
1. Owner: `git pull`, `npm ci`, `npm run dev`; test with real phone footage (H.264/HEVC, 1–5 min) in Chrome **and** Edge; confirm the export dialog shows **AVC + AAC**; note export time.
2. Owner (optional): `npx playwright install chromium` then `npm run test:e2e` on Windows.
3. Implement **silence removal** (Phase 8, no model download).
4. Add clip **transitions** and **keyframes** (Phase 7).
5. Add OPFS storage path for files > 1 GB.
