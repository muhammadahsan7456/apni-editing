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

## Current features (beta, December 2026)
Full matrix with test evidence: [`docs/FEATURE_STATUS.md`](docs/FEATURE_STATUS.md).
- Projects: templates, autosave, undo that survives reload, rename/duplicate/delete, **backup / restore `.apni`**, storage meter.
- Import video, audio, images and fonts (stays on your device).
- Timeline: multi-select, groups, ripple editing, snapping, track menu (rename, lock, hide, mute, solo, reorder), edit-point navigation, frame-accurate moves, zoom/fit.
- Motion: keyframes for transform, opacity and effects with bezier eases; speed 0.25–4× with pitch keep; speed ramps.
- Effects studio (searchable stack, glow, grayscale, sepia, hue, blur, sharpen, vignette), transitions incl. blur, looks.
- Colour: white balance, tone, whites/blacks, vibrance, RGB, HSL, colour wheels, curves, LUTs, before/after (GPU + CPU fallback).
- Audio: EQ with presets, basic rumble/hiss filter, ducking, detach audio, volume automation, loudness normalise.
- Subtitles on your device (Whisper Base, opt-in download), karaoke/word highlight, caption animation, split/merge, speaker labels (automatic detection is a local heuristic), SRT.
- Text and graphics: presets and lower thirds, letter/line spacing, outline/box/shadow, shapes, stickers.
- Masks (rectangle/ellipse, feather, invert) and chroma key.
- Export MP4: 720p–4K (probed), 16:9/9:16/1:1/4:5/custom ratio, 24–60 fps, quality/bitrate, codec, audio quality, file name, cancel/retry.

## Quality
Latest audit: [`docs/QA_REPORT.md`](docs/QA_REPORT.md). How to test: [`docs/TESTING_GUIDE.md`](docs/TESTING_GUIDE.md). Limits: [`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md). Progress: [`DEVELOPMENT_PROGRESS.md`](DEVELOPMENT_PROGRESS.md). Changelog: [`docs/CHANGELOG.md`](docs/CHANGELOG.md).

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
- Effect order is fixed. Accounts and cloud sync are not implemented; the export queue runs one job at a time and cannot survive a page refresh. Full list: docs/KNOWN_LIMITATIONS.md.
- Clearing browser data deletes local projects — use Projects → Back up.

## Documentation
`docs/` contains the audit, architecture, roadmap, dependencies, security plan, testing strategy and changelog.
