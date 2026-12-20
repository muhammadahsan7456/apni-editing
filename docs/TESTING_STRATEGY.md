# Testing Strategy & Report

## Layers
| Layer | Tool | Location |
|---|---|---|
| Unit (engine, history, utils, storage) | Vitest + jsdom + fake-indexeddb | `tests/unit/` |
| End-to-end (real browser) | Playwright (Chromium) | `tests/e2e/` |
| Static checks | `tsc -b`, `oxlint` | — |
| Export verification | `ffprobe` on the downloaded MP4 (optional if not installed) | `tests/e2e/editor.spec.ts` |

Test media in `tests/fixtures/` are synthetic files generated with FFmpeg (colour bars + tones), so no copyrighted footage is used.

## Results — 2026-12-20 (Linux sandbox, Chromium headless 161)
| Check | Result |
|---|---|
| TypeScript (`npm run typecheck`) | ✅ 0 errors |
| Lint (`npm run lint`) | ✅ 0 warnings, 0 errors |
| Unit tests (`npm test`) | ✅ 17/17 passed |
| Production build (`npm run build`) | ✅ success, code-split per page; export worker is a separate chunk |
| `npm audit` | ✅ 0 vulnerabilities |
| E2E: all 16 public/app routes render with **zero console errors** | ✅ |
| E2E: full workflow — create 16:9 project, import WebM (VP9+Opus) + OGG music, reject a fake MP4 by header, add & edit text, split with `S`, undo/redo, apply Warm filter, play, autosave, **reload and project persists**, export 720p, download | ✅ |
| Exported file (ffprobe) | ✅ MP4, H.264 1280×720, audio track present, 6.01 s (= longest clip), audio level −18.8 dB mean |
| Visual check of exported frames | ✅ text overlay at the right place/time, filter applied only to first split part, video ends at 4 s and music continues |
| E2E: cancel export | ✅ returns to the export form |
| E2E: mobile (Pixel 7) — menu navigation and editor layout | ✅ |

## Not yet tested (honest gaps)
- On the owner's Windows laptop / Chrome / Edge (sandbox used Linux Chromium; here AAC encoding was unavailable so audio fell back to **Opus**; Chrome/Edge on Windows normally encode **AAC**).
- H.264/HEVC **input** files (Linux test Chromium lacks proprietary decoders; Chrome/Edge on Windows have them).
- Mouse drag-to-move and trim handles (engine logic is unit-tested; UI drag not automated).
- Long (>10 min) or large (>1 GB) media, 1080p export performance, Firefox and Safari.
- Accessibility audit with a screen reader.
