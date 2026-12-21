# Apni Editing

A local-first, AI-ready video editor that runs entirely in the browser. Import clips and music, edit on a multi-track timeline, add text, colour and audio effects, and export a real MP4 on your own computer. No account, no upload.

## Requirements
- **Node.js 20.19+ or 22.12+** (`node -v`)
- **npm 10+** (comes with Node)
- **Git**
- **Google Chrome or Microsoft Edge (latest)** for editing and export

## Install (Windows)
```powershell
cd C:\ApniEditing_Development
# if an empty "apni-editing" template folder exists, rename it first:
ren apni-editing apni-editing-old
git clone https://github.com/muhammadahsan7456/apni-editing.git
cd apni-editing
npm install
npm run dev
```
Open **http://localhost:5173** in Chrome or Edge.

## Commands
| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server at http://localhost:5173 |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | Lint with oxlint |
| `npm test` | Unit tests (Vitest) |
| `npx playwright install chromium` | One-time: download the test browser |
| `npm run test:e2e` | Browser tests (builds, serves and drives Chromium; includes real exports) |
| `npx playwright test --project=desktop-firefox` | Same suite in Firefox (after `npx playwright install firefox`) |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build at http://localhost:4173 |

## Architecture
See [`docs/TECHNICAL_ARCHITECTURE.md`](docs/TECHNICAL_ARCHITECTURE.md). In short: React UI → zustand store → pure timeline engine (`src/engine`) → preview engine (HTML video + Web Audio + canvas) and an export Web Worker (mediabunny + WebCodecs + OffscreenCanvas). Projects and media are stored in IndexedDB.

## Current features (v1.0.0-rc.1)
- Dashboard with drop-to-start, project cards, Projects page (search, rename, duplicate, delete, **backup / restore `.apni` files**), Settings.
- Import video (MP4/MOV/WebM), audio (MP3/WAV/M4A/OGG/FLAC) and images (PNG/JPG/WebP) with validation, thumbnails and waveforms.
- Multi-track timeline: move between tracks, trim, split, ripple delete, duplicate, multi-select (Shift/Ctrl-click, Ctrl+A), snapping with guide (toggle), overlap handling, track lock/hide/mute/solo/reorder, zoom and zoom-to-fit.
- Image and sticker layers; keyframes (position, scale, rotation, opacity; linear/ease); transitions (fade, dissolve, slide, wipe, zoom, cross dissolve).
- Colour: exposure, brightness, contrast, saturation, blur, sharpen, temperature, tint, highlights, shadows, RGB, curves, vignette, .cube LUTs, filters, saved looks, copy/paste grade (GPU with CPU fallback).
- Audio: multiple tracks, volume 0–200 %, volume automation, mute/solo, fades, pitch-preserving speed (WSOLA).
- Text: fonts, weight, colour, outline, shadow, box, animations, lower thirds.
- **Auto subtitles** on your device (Whisper Base via transformers.js, one-time ~77 MB model download after you agree), editable text/timing/style, SRT import/export, burned into the export.
- Smart tools: silence removal, scene-cut split (no model, no network).
- Export MP4: 720p–4K where the browser can encode it, frame shape project/16:9/9:16/1:1/4:5 (fit or fill), 24–60 fps, quality or bitrate, codec choice, progress, cancel.
- Undo/redo (100 steps), autosave, keyboard shortcuts (press `?`), Beginner/Advanced modes, responsive layout.

## Quality
Latest audit: [`docs/QA_REPORT.md`](docs/QA_REPORT.md). Progress: [`DEVELOPMENT_PROGRESS.md`](DEVELOPMENT_PROGRESS.md). Changelog: [`docs/CHANGELOG.md`](docs/CHANGELOG.md).

## Updating an existing clone
```powershell
cd C:\Users\hp\Desktop\Apni-Editing\apni-editing
git pull
npm ci
npm run dev
```

## Known limitations
- Export needs WebCodecs (Chrome/Edge 94+, recent Firefox). Safari is not supported or tested.
- Tested automatically in Chromium 161 and Firefox 162 on Linux only. Windows Chrome/Edge, Safari and real phones still need a manual check.
- Audio is AAC when the browser can encode it, otherwise Opus-in-MP4 (Linux browsers). HEVC export depends on the browser.
- Without WebGL2 (e.g. Firefox on some systems) colour grading runs on the CPU, so preview can be slower.
- Auto subtitles need internet once for the model download; accuracy depends on audio quality, and Urdu accuracy of Whisper Base is limited. There is no automatic language detection (choose the language).
- Pitch-preserving speed works for clips up to 10 minutes; longer clips change pitch.
- Effect order is fixed (effects can't be reordered). Reverse playback, background removal, accounts and cloud sync are not implemented.
- Clearing browser data deletes local projects — use Projects → Back up.

## Documentation
`docs/` contains the audit, architecture, roadmap, dependencies, security plan, testing strategy and changelog.
