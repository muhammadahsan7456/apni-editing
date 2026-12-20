# Testing Strategy & Report

## Layers
| Layer | Tool | Location |
|---|---|---|
| Feature QA (every editor tool, state verified in IndexedDB / preview pixels) | Playwright | `tests/e2e/qa-editor.spec.ts` |
| Privacy/security (no off-origin or upload requests) | Playwright | `tests/e2e/security.spec.ts` |
| Performance with a 60 MB 1080p file (skipped if fixture missing) | Playwright | `tests/e2e/perf.spec.ts` |
| Unit (engine, history, utils, storage) | Vitest + jsdom + fake-indexeddb | `tests/unit/` |
| End-to-end (real browser) | Playwright (Chromium) | `tests/e2e/` |
| Static checks | `tsc -b`, `oxlint` | — |
| Export verification | `ffprobe` on the downloaded MP4 (optional if not installed) | `tests/e2e/editor.spec.ts` |

Test media in `tests/fixtures/` are synthetic files generated with FFmpeg (colour bars + tones), so no copyrighted footage is used.

## How to run
```bash
npm run typecheck && npm run lint && npm test && npm run build
npx playwright install chromium firefox     # once
npm run test:e2e                            # Chromium desktop + mobile
npx playwright test --project=desktop-firefox
```
On Windows, `ffprobe` is optional: export tests verify the file with it only when installed.

## Results v0.1.1 — 2026-12-20
See `docs/QA_REPORT.md` for the full audit. Final run (Chromium 161 desktop + Pixel 7 emulation + Firefox 162, Linux sandbox): **58 passed, 0 failed** (3.7 min). Plus typecheck 0 errors, lint 0 warnings, 18/18 unit tests, build OK, npm audit 0 vulnerabilities.

## Results v0.1.0 — 2026-12-20 (Linux sandbox, Chromium headless 161)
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
- The owner's Windows laptop with real Chrome/Edge (expected to encode AAC; sandbox fell back to Opus).
- Physical phones/tablets (only Pixel 7 emulation).
- HEVC input, files > 1 GB or > 10 min, 4K, Safari.
- Screen-reader accessibility audit.
