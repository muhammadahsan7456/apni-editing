# Development Roadmap

Status legend: ✅ Completed and tested · 🟡 Implemented but not fully tested · 🟠 Partially implemented · ⏳ Planned · ⛔ Blocked

| Phase | Item | Status |
|---|---|---|
| 0 | Audit, architecture, docs, MVP definition | ✅ |
| 1 | Vite + React + TS + Tailwind, routing, design system, Vitest + Playwright | ✅ |
| 2 | Public website (11 pages), responsive nav | ✅ (all pages load with zero console errors in e2e) |
| 3 | Dashboard, new project, project management (rename/duplicate/delete/search), IndexedDB storage, autosave | ✅ create/autosave/reload tested · 🟡 rename/duplicate UI not e2e-tested |
| 4 | Media import (validation, metadata, thumbnails, waveforms), preview player | ✅ |
| 5 | Timeline (multi-track, drag move, trim handles, snapping, zoom, playhead), split, delete, duplicate, reorder, speed, text overlays, audio volume/fades, undo/redo | ✅ split/undo/redo/text e2e · ✅ engine unit-tested · 🟡 drag & trim by mouse not e2e-tested |
| 6 | Export worker, 720p/1080p presets, progress, cancel, errors, download | ✅ (see TESTING_STRATEGY for results) |
| 7 | Keyframes, transitions (cross-dissolve), color curves/LUTs, image & sticker layers, 4K, audio ducking | ⏳ |
| 8 | AI: auto subtitles (Whisper via transformers.js / whisper.cpp WASM), silence removal (energy-based VAD, no model needed), scene detection | ⏳ next — silence removal is the cheapest first win |
| 9 | Broader QA: Firefox/Safari, long & large files, accessibility audit | ⏳ |
| 10 | Hosting on a free static host (Cloudflare Pages / Netlify / GitHub Pages), custom domain later | ⏳ |

## Next session — start here
1. Clone repo on the Windows laptop and verify `npm run dev` (owner).
2. Test with real phone footage (H.264/HEVC MP4, 1–5 min) in Chrome/Edge; note export speed.
3. Implement **silence removal** (Phase 8, no model download).
4. Add clip **transitions** and **keyframes** (Phase 7).
5. Add OPFS storage path for files > 1 GB.
