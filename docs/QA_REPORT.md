# QA Report — Remaining Features Mission

## Feature 6 — Export queue (2026-12-25)

| Check | Result |
|---|---|
| typecheck / lint / build | ✅ |
| Unit (Vitest) | ✅ 123/123 (adds tests/unit/exportQueue.test.ts: one job at a time in order, duplicate refused, cancel waiting/running + retry, low storage fails the job safely, jobs active at reload come back as interrupted/failed, ETA only when not a guess) |
| v08-queue (Chromium + Firefox) | ✅ 4/4 each: two queued exports (24 and 30 fps) run one after another, never two Processing, duplicate refused, both finished files valid (ffprobe: 1280 wide, right fps, duration) ; cancel waiting + running, retry to completion, remove; refresh mid-export → Failed (Interrupted) → Retry completes; plain Export still works |
| Full regression E2E | ✅ 199/199 (desktop Chromium 89, Firefox 99, mobile Chromium 11) |

Bugs found and fixed on the way: finishing a second export deleted the first export's temporary file (earlier download became invalid) — the worker now keeps files the queue still offers; the dialog re-opened on an old result — it now starts fresh after a finished job; the two-button footer overflowed a 320 px phone — wraps now.

Not tested: Windows Chrome/Edge, Safari, phones, really long exports, truly full disks (storage check unit-tested with a simulated error).

## Feature 5 — Speaker diarisation (2026-12-25)

| Check | Result |
|---|---|
| typecheck / lint / build | ✅ |
| Unit (Vitest) | ✅ 117/117 (adds tests/unit/voice.test.ts: two synthetic voices separated and numbered by first appearance, one voice stays one speaker, forced count, silence/short audio → no print and neighbour label, label/rename/SRT/clear) |
| v08-speakers (Chromium + Firefox) | ✅ 6/6: heuristic label, Detect speakers on a two-voice fixture labels cues Speaker 1/2/1/2, rename applies to every cue, per-cue correction, exported SRT carries names, exported MP4 valid with the right duration, forced 1 speaker, remove labels, undo, no-subtitles message |
| Full regression E2E | ✅ 191/191 (desktop Chromium 85, Firefox + mobile Chromium 106) |

Not tested: real recorded conversations (fixture is two synthetic harmonic voices), similar-sounding speakers, Windows Chrome/Edge, Safari, phones.

## Feature 4 — Smart clip suggestions (2026-12-25)

| Check | Result |
|---|---|
| typecheck / lint / build | ✅ |
| Unit (Vitest) | ✅ 113/113 (adds tests/unit/suggest.test.ts: activity ranges, short ones dropped, scene fallback, 30 s cap, range validation, add-as-new-clip leaves original) |
| v08-suggestions (Chromium + Firefox) | ✅ 4/4: heuristic label, list with reason, invalid edit blocks Accept, preview, reject, edited accept adds a new clip while the original keeps in/out/start, exported MP4 duration matches, undo |
| Full regression E2E | ✅ 185/185 (desktop Chromium 82, Firefox + mobile Chromium 103) |

Not tested: Windows Chrome/Edge, Safari, phones, long real-world footage.

## Feature 3 — Subject-tracking smart reframe (2026-12-25)

| Check | Result |
|---|---|
| typecheck / lint / build | ✅ |
| Unit (Vitest) | ✅ 107/107 (adds tests/unit/reframe.test.ts: cover scale, no empty edges, follow, hold-then-drift on loss, speed mapping, manual shift) |
| v08-reframe (Chromium + Firefox) | ✅ 4/4: 9:16 tracking, preview centre pixel on the moving red box at 0.5/2/3.4 s, manual shift + undo, exported MP4 (ffmpeg) has the box centred at the same times, remove reframe, 1:1 → 4:5, cancel, rotated clip refused |
| Full regression E2E | ✅ 181/181 (desktop Chromium 80, Firefox + mobile Chromium 101) |

Not tested: real people footage (fixture is a synthetic moving box), Windows Chrome/Edge, Safari, phones.

## Feature 2 — AI background removal (2026-12-25)

Environment as below. Model served from a local mirror in tests (the real download path was exercised in the app; live test checks the deployed bundle).

| Check | Result |
|---|---|
| typecheck / lint / build | ✅ |
| Unit (Vitest) | ✅ 100/100 |
| v08-bgremoval (Chromium + Firefox) | ✅ 4/4: consent + one-time download, progress, cut-out preview pixels (backdrop transparent, face kept), transparent WebM export (ffprobe vp9; alpha low at backdrop, high on face), green background in preview and exported MP4, turn off, softness, reload, undo, cancel, remove |
| Full regression E2E | ✅ 177/177 (desktop Chromium 78, Firefox + mobile Chromium 99) |

## Feature 1 — Reverse playback (2026-12-24)

Environment: Linux arm64 sandbox; Playwright Chromium (desktop + Pixel 7 emulation) and Firefox; ffmpeg/ffprobe for output checks. **NOT TESTED:** Windows Chrome/Edge, macOS, Safari/iOS, real phones.

| Check | Result |
|---|---|
| typecheck / lint (oxlint) / build | ✅ 0 errors, 0 warnings |
| Unit (Vitest) | ✅ 100/100 (adds tests/unit/reverse.test.ts) |
| v08-reverse (Chromium + Firefox) | ✅ 6/6 |
| E2E full suite | ✅ 173/173 (desktop Chromium 76 incl. perf, Firefox + mobile Chromium 97) |
| Perf (60 MB / 60 s 1080p) | ✅ import 1.1 s · 10 splits 3.2 s · 10 undos 0.67 s · 720p export 51 s · heap 10–16 MB |

Output checks on the exported MP4: first frame bright / last frame dark (source ramps dark → bright), the beep moves from the start to the end, video and audio durations match (±0.15 s); trimmed + 2× speed reversed export; reload keeps the reversed clip; undo restores forward play; Cancel leaves the clip and media library unchanged; reversing the same range again reuses the stored copy.

---

# Independent Full Project Audit (2026-12-25)

- **Branch:** `qa/full-project-audit-fixes` (from `main` `8c72298`) · **Environment:** Windows 11 x64 (`Node v26.15.1`), Playwright Chromium `161.0.8219.4` (desktop + 9 responsive viewports) & Firefox `162.0.1`.
- **Checks:** `npm run typecheck` ✅ · `npm run lint` ✅ (0 warnings, 0 errors across 160 files) · `npm test` ✅ (19/19 files, 123/123 tests) · `mobile-chromium` (`responsive.spec.ts`) ✅ (11/11) · `v08-bgremoval.spec.ts` ✅ (2/2 after fetching `Xenova/modnet`) · `desktop-firefox` (`site`, `editor`, `security`) ✅ (19/19) · `desktop-chromium` (`v02`–`v08` + core) ✅ (71/72 on combined run; `v07-effects.spec.ts` 2/2 when re-run without parallel CPU contention).
- **Live Vercel (`https://apni-editing.vercel.app/`):** `200 OK` with CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `COOP: same-origin`.
- **Fixes applied:** Removed stale `Background removal: Planned` badge in `LeftPanel.tsx`, updated `/features` and `/ai-tools` status pills to match implemented features, and aligned `v08-bgremoval.spec.ts` model fallback with `subtitles.spec.ts`. See `docs/FULL_PROJECT_AUDIT.md`.

---

# QA Report — Master Development Mission (2026-12-24)

Environment: Linux arm64 sandbox; Playwright Chromium (desktop 1440×900 and Pixel 7 emulation) and Firefox (no WebGL2 → CPU colour path); ffmpeg/ffprobe for output checks. Live checks against https://apni-editing.vercel.app through the machine's proxy (`playwright.live.config.ts`).
**NOT TESTED:** Windows Chrome/Edge, macOS, Safari/iOS, real phones/tablets, screen readers, 4K export on real GPUs, files above 1 GB. See docs/TESTING_GUIDE.md for the Windows checklist.

| Check | Result |
|---|---|
| typecheck / lint (oxlint) | ✅ 0 errors, 0 warnings |
| Unit (Vitest) | ✅ 94/94 |
| Build | ✅ |
| E2E full suite (Chromium desktop, mobile emulation, Firefox) without the 60 MB file | ✅ 166 tests: 165 passed in the full run (the job hit the 20-min limit on the last test), that last file re-run separately ✅ |
| Perf (60 MB / 60 s 1080p) | ✅ import 1.1 s · 10 splits 2.9 s · 10 undos 0.56 s · 720p export 45 s (AVC + Opus, 20.8 MB) · JS heap 10–16 MB |
| Perf (84-clip timeline) | ✅ select all 62 ms · delete 98 ms · undo 486 ms (alone); ≤ 2.4 s with 3 browsers in parallel |
| Live after each merge | ✅ Phase 1: 124/124 incl. real model download (Chromium 54 s, Firefox 38 s) · Phase 2–3 · Phase 4: 20/20 · Phase 5: 8/8 · Phase 6–7: 12/12 · Phase 8–10: 12/12 · Phase 11–14: 14/14 (Chromium + Firefox) |
| Security headers live | ✅ CSP, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, COOP, HSTS; hashed assets `immutable`, HTML revalidated |

Output checks performed on real MP4s: dimensions (incl. custom 21:9 → 1680×720), frame rate (25/1), audio bitrate (128 kbps), A/V duration match, brightness keyframes, grayscale/glow, colour workspace, masks, chroma key, karaoke caption pixels, uploaded font width, ducking (−12 dB ±), EQ level change, loudness normalisation (−18 dB ±1), detached audio frequency.

Bugs found and fixed during the mission: deep links returned 404 on Vercel (rewrite); assets not cached; no security headers; save failures had no retry; duplicate phone sheet titles; stale "Auto subtitles coming soon" note in the Text tool; Firefox preview timing race in tests (polling); preview created a video element for every clip at once (now only near the playhead), which made undo slow on long timelines; live-test proxy authentication.

---

# QA Report — UI/UX redesign (2026-12-23, after 1.0.0-rc.1)

| Check | Result |
|---|---|
| `npm ci` | ✅ |
| `npm run typecheck` / `npm run lint` | ✅ 0 errors / 0 warnings |
| `npm test` (Vitest) | ✅ 51/51 |
| `npm run build`, `npm audit` | ✅, 0 vulnerabilities |
| Playwright full suite (Chromium desktop 1440×900, Chromium mobile emulation, Firefox desktop) incl. 60 MB perf test | ✅ 117 passed, 0 failed |
| Responsive suite (`tests/e2e/responsive.spec.ts`) at 320×568, 375×812, 430×932, 768×1024, 1024×768, 1366×768, 1440×900, 1920×1080 | ✅ in Chromium (mobile emulation, touch on <1024) and Firefox |
| Perf alone (Chromium) | import 61 MB 1.0 s · 10 splits 2.4 s · 10 undos 0.5 s · 720p export of 60 s 1080p 43.5 s (rc.1: 43.2 s) · heap 11–15 MB |

Responsive assertions per viewport: no horizontal overflow (document and body), preview visible with 16:9 ratio, Play/Export/Undo/Split inside the viewport, Play ≥ 40 px on touch layouts, play/pause advances time, Media/Subtitles/Text panels open, inspector opens and a slider takes a typed value, clip context menu fits, export dialog fits with its Close and Export MP4 visible and 9:16 selectable, shortcuts dialog from the project menu, Settings page, delete-confirmation dialog from a project card menu, no console errors. Plus a phone touch-drag test (pointerType touch) that moves a clip and checks the saved project.

Found and fixed: preview collapsed to 0 px on phones; `.field` style lost during the token refactor (caught in screenshots); intermittent Firefox lazy-chunk load failure now retried; unlabelled Settings selects.

Not tested here: real phones/tablets (emulation only), Safari/iOS, Windows Chrome/Edge, screen readers.

---

# QA Report — v1.0.0-rc.1 (2026-12-22)

Environment: Linux arm64 sandbox, Chromium 161 + Firefox 162 headless (Playwright), Pixel 7 emulation. Not available here: Windows Chrome/Edge, Safari, real phones.

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ 0 errors |
| `npm run lint` (oxlint) | ✅ 0 warnings, 0 errors |
| `npm test` (Vitest) | ✅ 51/51 |
| `npm run build` | ✅ |
| `npm audit` (all deps) | ✅ 0 vulnerabilities |
| Playwright full suite incl. 60 MB / 1080p perf test (Chromium desktop, Pixel 7, Firefox; 3 workers) | ✅ 98 passed, 0 failed (11.2 min) |
| Perf test alone (Chromium) | import 61 MB 1.2 s · heap 10–13 MB · 10 splits 3.1 s · 10 undos 0.6 s · 720p export of 60 s 1080p in 43.2 s (v0.1.1: 42 s) |

New e2e suites since 0.2.0: `subtitles` (on-device Whisper transcription of a spoken test clip — transcript "hello and welcome to the editing. this video was edited in the browser." — edit, style, undo, save/reload, SRT round trip, burned-in subtitles found in the exported MP4), `v03-editing` (multi-select, snapping, overlap, track reorder + reload, transport, shortcuts, empty-preview import), `v05-effects-audio` (sharpen measured on preview and exported frames, looks, copy/paste grade, volume automation measured on exported audio RMS), `v06-export` (9:16 fit/fill and 1:1 sizes and pixels), `v06-backup` (backup → delete → restore → play; damaged files rejected). All run in Chromium and Firefox.

Bugs found and fixed in this cycle: timecode frame off-by-one from floating point; "Subtitle" text preset vs "Subtitles" tab name clash in tests; Firefox preview frame arriving late under load (tests now wait for the decoded frame); perf test read the wrong timecode element after the redesign (now uses the labelled "Current time").

Release decision: tagged **v1.0.0-rc.1**, not v1.0.0. Every automated criterion passes, but the release checklist requires a real-browser check on Windows Chrome/Edge (the owner's platform), which cannot be run from this environment. See `docs/RELEASE_CHECKLIST.md`.

---

# QA Report — v0.2.0 addendum (2026-12-20)

Environment: same Linux arm64 sandbox, Chromium 161 + Firefox 162 headless (no GPU). Not tested: Windows Chrome/Edge, Safari, real phones.

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ 0 errors |
| `npm run lint` | ✅ 0 warnings, 0 errors |
| `npm test` (Vitest) | ✅ 37/37 (18 at v0.1.1; new: keyframes, transitions, image clips, LUT parse + CPU sampling, curves, WSOLA 2×/0.5×, migration v1→v2, silence ripple, multi-split) |
| `npm run build` | ✅ |
| `npm audit` | ✅ 0 vulnerabilities |
| Playwright, Chromium desktop + Pixel 7 + Firefox (excluding the 60 MB perf test) | ✅ 75 passed, 0 failed (5.0 min) — baseline v0.1.1 was 58 |

New e2e tests (`tests/e2e/v02-features.spec.ts`, both Chromium and Firefox): image layer on Overlay track + opacity + undo + export pixel check; keyframed position (preview + exported frame); fade/dissolve transitions + cross dissolve (export duration and first frame black); temperature, broken + valid .cube LUT, export vs preview pixel match; text weight/outline/rotation + lower-third; stickers, track lock and solo; export fps, 4K probe, pitch after 2× speed; silence removal and scene detection on a synthetic clip.

Measured: 4K (2160p) H.264 encoding reported as supported by Chromium (probe only, no 4K export run). Pitch after 2× with "keep pitch": 660.5 Hz for a 660 Hz source tone (without it, the pitch doubles).

Findings fixed during v0.2: colour processor failed to initialise (LUT texture created before the GL context was stored); Firefox headless has no WebGL → added a CPU fallback with identical maths; dashboard-imported images landed on the main track instead of the Overlay track; 1×1 ffmpeg crop failed in the test helper (test fix).

Known limits: grading on the CPU path is slower (1080p preview may stutter); pitch-preserving stretch is limited to 10-minute clips; smart tools analyse one clip at a time; AAC and HEVC are not encodable in Linux test browsers (Opus/H.264 used).

---

# QA Report — Apni Editing v0.1.1

Date: 2026-12-20 · Auditor: Hark (automated + scripted browser testing)

## 1. Where and how this was tested (read first)
- The owner's Windows laptop (`C:\Users\hp\Desktop\Apni-Editing\apni-editing`) is **not reachable** from the audit environment. The audit ran on an identical copy of the code (GitHub `main`, commit `19b71c8`) in a Linux (arm64) sandbox.
- Browsers used: **Chromium 161** (Playwright headless shell) and **Firefox 162** (Playwright build), both headless, software rendering, no GPU.
- **Not tested:** Google Chrome or Microsoft Edge on Windows, Safari, any physical phone or tablet. Edge is Chromium-based, so Chromium results are a strong but **unverified** indicator for Chrome/Edge.
- Test media are synthetic (FFmpeg colour bars + tones): VP9/Opus WebM 640×360 4 s, H.264/AAC MP4 640×360 3 s, Vorbis OGG 6 s, a fake `.mp4`, a `.txt`, and a **61 MB VP8/Opus 1080p 60 s** WebM for performance.

## 2. Commands executed and results
| # | Command | Result |
|---|---|---|
| 1 | `npm ci` | ✅ installed, 0 vulnerabilities |
| 2 | `npm run typecheck` | ✅ 0 errors |
| 3 | `npm run lint` | ✅ 0 warnings, 0 errors (68 files, 116 rules) |
| 4 | `npm test` | ✅ 18/18 unit tests (was 17; +1 for the MIME fix) |
| 5 | `npm run build` | ✅ success |
| 6 | `npm audit` | ✅ 0 vulnerabilities |
| 7 | `npx playwright test --project=desktop-chromium --project=mobile-chromium --project=desktop-firefox` | see §3 (final run) |

Phase 1 found **no** type, lint, unit or build errors before changes.

## 3. End-to-end tests executed (real browser, real files)
Suites: `site.spec` (16 routes), `editor.spec` (full workflow + cancel), `qa-editor.spec` (9 feature tests, new), `security.spec` (new), `perf.spec` (new), `responsive.spec`.

| Area | Test | Chromium | Firefox |
|---|---|---|---|
| Website | 16 routes render with zero console errors | ✅ | ✅ |
| Import | video + audio accepted; metadata, thumbnail, 400-point waveform saved; fake MP4 rejected (header); `.txt` rejected | ✅ | ✅ (after fix B4) |
| Import | H.264 MP4 input | ✅ decoder available | ✅ decoder available |
| Preview | play 1.5 s → time advances, frame drawn (not black) | ✅ | ✅ (after fix B6) |
| Timeline | mouse drag-move (+2 s, snapping), undo = 1 step, trim right edge, trim left edge, duplicate, delete, reorder, zoom | ✅ | ✅ |
| Split | split at playhead; repeated splits | ✅ (after fix B3) | ✅ |
| Clip tools | brightness changes preview pixels; contrast, saturation, exposure, blur, speed 2×, scale, crop L/T, rotate, flip saved | ✅ | ✅ |
| Undo | a mouse drag on a slider = one undo step | ✅ | ✅ |
| Text | content, font, size, vertical position, typewriter animation, alignment saved and on timeline | ✅ | ✅ |
| Audio | volume 150 %, fade in 1.5 s, fade out 2 s, clip mute, track mute saved | ✅ | ✅ |
| Autosave | reload after 1.5 s → edits recovered | ✅ | ✅ |
| Media removal | remove asset → undo → clip back **and** media still stored | ✅ (after fix B2) | ✅ |
| Export 720p | 16:9 → MP4 H.264 1280×720 + audio, 6.01 s (ffprobe) | ✅ | ✅ |
| Export 1080p | 9:16 with 2× speed + rotation + fade → H.264 1080×1920, 180 frames, 6.01 s (ffprobe) | ✅ | ✅ |
| Export cancel | cancel returns to form | ✅ | ✅ |
| Security | zero requests off-origin, zero non-GET requests during import → edit → export; CSP present in build | ✅ | ✅ |
| Mobile | Pixel 7 emulation: menu navigation, editor layout | ✅ | — |
| Performance | 61 MB 1080p 60 s file (see §6) | ✅ | not run |

**Final full run (after all fixes): 58 passed, 0 failed** — Chromium desktop 30, Pixel 7 emulation 1, Firefox 27 (perf runs in Chromium only).

## 4. Failed tests during the audit (and why)
| Failure | Cause | Resolution |
|---|---|---|
| Firefox: project creation stuck on "Creating project…" | **Bug B5** | fixed |
| Firefox: `.ogg` import rejected | **Bug B4** | fixed |
| Firefox: preview black after pause | **Bug B6** | fixed |
| Chromium: 10 consecutive splits produced 2 clips | **Bug B3** | fixed |
| Remove media → undo → media blob gone | **Bug B2** | fixed |
| Brightness +60 didn't raise luma | Test design: colour bars are saturated; brightness multiplies, so they can't get brighter. Switched to −60 (darken) | test corrected, feature works |
| Keyboard slider test expected 1 undo step | Each arrow-key press is its own step (by design); mouse drag is one step | test corrected |
| Several "strict mode" locator errors | Test selectors too loose | tests corrected |

## 5. Bugs discovered and fixes implemented
| ID | Severity | Bug | Fix |
|---|---|---|---|
| B1 | Medium | In development mode (React StrictMode) the preview engine was destroyed and reused with a **closed AudioContext** → preview audio could be silent in `npm run dev`. | `PreviewEngine.destroy()` now fully resets (AudioContext, project, time) so the instance is safely reusable. |
| B2 | High | "Remove media" deleted the file from storage immediately; **Undo** brought the clip back with no media (broken preview/export). | Removal no longer deletes the blob; orphaned media is purged when the project is next opened (`purgeOrphanMedia`). |
| B3 | Medium | With a clip selected, pressing **S** a second time later in the clip did nothing (selection stayed on the left part). | Split targets the selected clip only if the playhead is over it, otherwise all clips under the playhead; the right-hand part becomes selected. |
| B4 | High (Firefox) | Firefox reports `.ogg` as `application/ogg`; the MIME check rejected valid audio. | MIME check now only rejects clearly non-media types; magic bytes remain the real check. Unit test added. |
| B5 | Critical (Firefox) | `navigator.storage.persist()` stays pending until the user answers Firefox's prompt → **New project / import hung forever**. | Persistence request is fire-and-forget. |
| B6 | Medium | Preview could flash/stay black while a video element was seeking (seen in Firefox after pause). | Renderer keeps the last good frame while seeking and re-syncs on pause. |
| B7 | Low | Timeline clips couldn't be dragged by touch (page scrolled instead). | `touch-action: none` on clips and ruler. |
| P1 | Perf | Export mixed **all** audio for the whole project in memory (~23 MB per minute). | Audio is mixed in 10-second windows (constant memory). |
| P2 | Perf | Exported MP4 was built entirely in RAM. | MP4 is streamed to disk via the Origin Private File System when available (fallback: memory). Old export files are cleaned up on the next export. |

## 6. Performance (Chromium, sandbox CPU, no GPU — real laptops with hardware encoders should be faster)
| Measure | Value |
|---|---|
| Import 61 MB 1080p/60 s | 1.1–2.2 s (header-only probe + thumbnail; file is not loaded into memory) |
| JS heap after import | 10 MB |
| 10 splits (keyboard, incl. playhead moves) | 2.8–7.9 s total (UI automation time dominates) |
| 10 undos | 1.3 s total |
| Playback 3 s wall clock | playhead at 3 s (real-time) |
| Export 60 s → 720p H.264 | 42 s single run; 132 s while 3 browsers ran in parallel |
| Output size | 20.4 MB |
| JS heap after export / after leaving editor | 10–16 MB / 10–20 MB → **no leak observed** |
| Cancel mid-export then export again | ✅ |

## 7. Browser compatibility (measured with `VideoEncoder/AudioEncoder.isConfigSupported`)
| Capability | Chromium 161 (Linux) | Firefox 162 (Linux) | Chrome/Edge on Windows |
|---|---|---|---|
| WebCodecs, OffscreenCanvas, OPFS, canvas filters | ✅ | ✅ | expected ✅ (not tested) |
| Encode H.264 / VP9 / AV1 | ✅ / ✅ / ✅ | ✅ / ✅ / ✅ | H.264 expected ✅ |
| Encode HEVC | ❌ | ❌ | depends on hardware |
| Encode AAC | ❌ → app falls back to **Opus** | ❌ → Opus | expected ✅ (Windows Media Foundation) |
| Decode H.264, VP9, AV1, AAC, Opus, Vorbis, MP3 | ✅ | ✅ | expected ✅ |
| Mediabunny export end-to-end | ✅ | ✅ | not tested |
| Safari | not tested | | |

Limitations: Opus-in-MP4 plays in browsers, VLC and most social platforms but some older players and Windows "Films & TV" may not play the audio. On Windows Chrome/Edge the app should pick AAC automatically.

## 8. Features that remain incomplete
AI tools (all), keyframes, transitions, colour curves/LUTs, image/sticker layers, audio time-stretch (speed changes pitch), accounts/login, cloud sync, contact form backend, 4K export, Safari support.

## 9. Known limitations
- Untested on the owner's Windows Chrome/Edge and on physical mobile devices.
- Each clip uses its own hidden `<video>` element in preview; projects with dozens of simultaneous clips may use a lot of memory.
- Clips on the same track can overlap (no ripple/collision rules yet).
- Undo history is in memory only (cleared on reload; the project itself is saved).
- Clearing browser site data deletes projects.
