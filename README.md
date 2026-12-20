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

## Current features
- Public site: Home, Features, AI Tools, Pricing, About, Help/FAQ, Contact, Privacy, Terms, Login, Register.
- Dashboard, New Project (16:9, 9:16, 1:1, 4:5; 24–60 fps), Projects (search, rename, duplicate, delete), Settings.
- Import MP4/MOV/WebM video and MP3/WAV/M4A/OGG/FLAC audio with validation, thumbnails and waveforms.
- Timeline: multiple video/audio/text tracks, drag to move (snapping), trim handles, split, delete (Shift+Del = ripple), duplicate, reorder, close gaps, zoom, mute/hide tracks.
- Clip tools: speed 0.25–4×, scale, position, rotate, flip, crop, brightness, contrast, saturation, exposure, blur, 6 filter looks.
- Audio: volume 0–200%, mute, fade in/out, multiple audio tracks.
- Text: fonts, size, colour, box, bold, alignment, position, 5 animations; rendered into the export.
- Undo/redo (100 steps), autosave, keyboard shortcuts, Beginner/Advanced modes, responsive layout.
- Export: MP4 at 720p/1080p with progress, cancel, error handling, preview and download.

## Quality
Latest audit: [`docs/QA_REPORT.md`](docs/QA_REPORT.md) (v0.1.1). Changelog: [`docs/CHANGELOG.md`](docs/CHANGELOG.md).

## Updating an existing clone
```powershell
cd C:\Users\hp\Desktop\Apni-Editing\apni-editing
git pull
npm ci
npm run dev
```

## Known limitations
- Export needs WebCodecs (Chrome/Edge 94+, recent Firefox). Safari is not supported yet.
- Audio codec is AAC when the browser can encode it, otherwise Opus-in-MP4 (seen on Linux Chromium/Firefox). Some older players can't play Opus-in-MP4 audio.
- Tested in Chromium 161 and Firefox 162 (Linux); not yet on Windows Chrome/Edge, Safari or real phones.
- Changing speed also changes audio pitch (no time-stretch yet).
- Very large files (>2 GB) and 4K have not been tested.
- AI tools, keyframes, transitions, cloud sync and accounts are planned, not implemented.
- Clearing browser data deletes local projects.

## Documentation
`docs/` contains the audit, architecture, roadmap, dependencies, security plan, testing strategy and changelog.
