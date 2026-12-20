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
| 7 | Keyframes, transitions (fade/dissolve/slide/wipe + cross-dissolve), colour curves/LUTs/temperature/tint/HSL-style controls, image & sticker layers, track lock/solo, 4K/1440p export, fps/bitrate/codec choice, pitch-preserving speed (v0.2.0) | ✅ e2e-tested in Chromium + Firefox (Linux) · 🟡 4K export only probed, not run · ⏳ audio ducking, multi-select, reverse |
| 8 | Smart tools: silence removal and scene detection (local, no model) | ✅ (v0.2.0) |
| 8b | AI: auto subtitles (Whisper via transformers.js, on-device, asks before ~40–150 MB model download), background removal | ⏳ planned |
| 9 | QA audit v0.1.1: feature suite, Firefox, security, 60 MB performance test, 7 bugs + 2 perf fixes | ✅ (see QA_REPORT) · ⏳ Windows Chrome/Edge, Safari, real phones, accessibility |
| 10 | Hosting on a free static host (Cloudflare Pages / Netlify / GitHub Pages), custom domain later | ⏳ |

## Next session — start here
1. Owner: get v0.2.0 (`git clone`/`git pull`), `npm ci`, `npm run dev`; try images, stickers, keyframes, transitions, colour + a real .cube LUT, Smart tools on real phone footage in Chrome **and** Edge. Report anything odd.
2. Owner: try a 4K export on Windows Chrome (the 4K button is enabled only if the browser can encode it).
3. Next build items: auto subtitles (on-device Whisper, opt-in download), multi-select on the timeline, audio ducking, OPFS storage for files > 1 GB, dashboard redesign.
