# Changelog

(Same as docs/CHANGELOG.md.)

## Unreleased — Remaining Features Mission (spec: docs/REMAINING_FEATURES_MISSION.md)
### Feature 1 — reverse playback
- **Reverse clip** (Edit → Speed): makes a real reversed copy of the clip's range on the device with WebCodecs (video frames last-to-first, sound reversed), shown with progress and a **Cancel** button. The clip switches to the copy, so the preview, frame-accurate seeking, trimming, speed, effects and the export all play backwards. **Play forward** goes back to the original file and keeps any trim made since; undo works as usual. Reversing the same range again reuses the stored copy. Limit: 3 minutes of source per clip; copies are at most 1920 px on the long side.
- Backups (.apni) keep the link between a reversed copy and its original; removing the original file from the library only removes the Play forward link.

### Feature 6 — export queue
- **Export → New export / Queue**: **Add to queue** lines up several exports (different sizes, shapes, frame rates, file names). They run **one at a time** with status Waiting / Processing / Completed / Failed / Cancelled, a progress bar and an estimated time left (shown only once it is not a guess). Cancel a waiting or running job, Retry a failed/cancelled one, Remove or Clear finished. A plain **Export MP4** now goes through the same queue; you can close the dialog or leave the editor while it runs.
- Each queued export uses a snapshot of the project taken when it was added, so later edits never change it. An identical export (same project, file name and settings) already waiting or running is refused. Before a job starts the browser's free storage is checked against a generous size estimate and the job fails with a clear message instead of crashing. Finished files stay downloadable (several at once) until removed.
- Refresh / closing the tab: the browser warns while exports are active. After a reload the list is restored from small metadata only; jobs that were Waiting/Processing come back as **Failed: Interrupted** with a Retry button (the project is untouched; Retry re-renders from the saved project). Finished files live in this tab's memory/private storage, so after a reload a Completed row says to export again.

### Feature 5 — speaker labels (diarisation)
- **Subtitles → Speakers → Detect speakers**: groups your subtitles by voice (average voice colour + pitch) and labels them Speaker 1, Speaker 2… in order of first appearance. Choose Auto-detect (1–4 speakers; more than one only when the voices are clearly different) or fix the number. Runs on your device, no model download, nothing uploaded, any language. Labelled honestly as a heuristic: similar voices, overlapping speech, music or noise can be mixed up.
- Rename a speaker once and every subtitle of that speaker changes; fix a single subtitle with its Speaker box; **Remove all speaker labels** keeps the text. Labels are part of the caption text, so they appear in the video, the subtitle list, split/merge and the exported SRT. Undo works.

### Feature 4 — smart clip suggestions
- **Smart tab → Clip suggestions**: finds stretches with continuous sound (and cuts long ones at scene changes) and lists start, end, duration and the reason. Preview, edit the times, Accept (adds a new clip at the end of the timeline, original untouched, undoable) or Reject. Clearly labelled as basic heuristics, not AI. Runs on your device.

### Feature 3 — subject-tracking smart reframe
- **Smart reframe** (Edit → Inspector → Smart reframe, video clips): pick a frame shape (16:9, 9:16, 1:1, 4:5; changes the whole project shape, undoable) and press **Track subject and reframe**. The clip is scaled to fill the frame and its Position X/Y keyframes follow the subject, so the preview and the exported file are drawn by the same code and match.
- The subject finder is a local heuristic (motion + contrast on a 24x14 grid every 0.2 s), not face or person recognition and not a trained model: no download, no upload. With several movers it follows the strongest blob; when the subject is lost it holds for 1 s, then eases back to its usual position; if nothing is found the frame stays centred.
- Manual adjustment: Zoom, Move frame left/right and up/down, Camera tight↔steady, Remove reframe. Works with trim, split, speed, flip and crop; rotated clips are refused with a message. Up to 15 minutes per run, with progress and Cancel.

### Feature 2 — AI background removal
- **Remove background (AI)** (Edit → Inspector, video clips): finds the person in every frame with the small MODNet model, running on your device (WASM). The model (~6.6 MB, Xenova/modnet q8) downloads once from huggingface.co after you agree, then is cached; up to 2 minutes of clip per run; no video is ever uploaded. Progress, ETA and **Cancel** are shown; the clip stays unchanged if cancelled.
- Preview and export use the saved matte: the cut-out is transparent in the preview and in the exported file. **Transparent background** in Export gives a WebM (VP9 with alpha); MP4 cannot hold transparency, so MP4 shows the replacement background.
- **Replace background** with a colour, an image or a video: adds a new track below the clip scaled to fill the frame. Edge softness, shift, invert and quality (Fast/Best) can be changed later; turn off / remove any time; undo works; survives reload; included in .apni backups.

## Earlier — Master Development Mission
### Phase 1 — stability, security, deployment (merged 8c2749a, live)
- Vercel: hashed `/assets/*` cached for a year (`immutable`), HTML revalidated on every visit; headers `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, CSP header (same policy as the page + `frame-ancestors 'none'`), `Permissions-Policy`, `Cross-Origin-Opener-Policy`. HSTS comes from Vercel.
- Save failures (e.g. storage full) keep the edit on screen, show **Retry save**, and the browser warns before leaving with unsaved changes.
- Export errors offer **Try again** / **Change settings** with recovery tips; finished export URLs are released.
- Route error screen explains that projects are safe, with Reload and Back to projects.
- Phone bottom sheets show the panel title once.
### Phase 2 — timeline
- **Ripple editing** mode (toolbar or `R`): trimming a clip edge shifts the rest of its track so no gap opens; Delete becomes ripple delete (also for multi-selections).
- **Clip groups** (`Ctrl+G` / `Ctrl+Shift+G`, toolbar, clip menu): grouped clips select, move and delete together; a link badge marks them. Optional `groupId` field — older projects open unchanged.
- **Track menu** (⋮ button or right-click a track header): rename, lock, hide, mute, solo, move up/down, select clips, close gaps, add track, remove track. **Double-click a track name** to rename.
- **Edit-point navigation**: `↑`/`↓` jump to the previous/next clip edge, `End` to the project end; `N` toggles snapping.
- Dragged clips and trims land exactly on frame boundaries when not snapped.

### Phase 3 — keyframes and motion
- **Bezier easing**: keyframes can use Smooth, Snappy and Overshoot curves (CSS-style cubic-bezier) next to Linear / Ease in / Ease out / Ease in-out.
- **Effect keyframes** for video and image clips: Brightness, Contrast, Saturation and Blur can be animated in the Animate tab; preview and export use the same renderer.
- **Speed ramp** (Edit → Speed → Speed ramp…): turns a clip into 3–10 grouped segments whose speeds step from one value to another along a linear or smooth curve; later clips shift so nothing overlaps; undo restores the original clip. Works for video and audio clips with the existing pitch-preserving speed engine.
- Reverse playback is not added yet: see docs/KNOWN_LIMITATIONS.md.

### Phase 4 — effects studio
- **Effects panel** (Effects tool) with **search** (by name or keyword, e.g. "black white"), an **effects stack** for the selected clip with per-effect **enable/disable**, amount slider (type a value; double-click resets), **remove** and **reset all**.
- New effects: **Glow** (soft bloom, scales with output size), **Grayscale**, **Sepia**, **Hue shift**; plus Blur, Sharpen, Vignette, Brightness, Exposure, Contrast, Saturation in the same stack. Disabled effects keep their settings and are skipped in preview and export.
- **Blur transition** (in and out) next to Fade, Dissolve, Slides, Wipe and Zoom.
- Looks (filters), copy/paste grade and saved looks from v0.5 still apply. Effect order is fixed (light/colour → blur → glow → GPU grading) and documented.
- Older projects open with the new fields at 0 (covered by a migration unit test).

### Phase 5 — colour workspace
- **Whites**, **Blacks** and **Vibrance** sliders (Color tab → White balance & tone).
- **Colour wheels** for shadows, midtones and highlights: drag towards a colour, or use the arrow keys (← → hue, ↑ ↓ amount); double-click resets.
- **HSL** per colour band (red, yellow, green, cyan, blue, magenta): hue shift, saturation and luminance; greys are protected.
- **Before / after** split view in the preview toolbar (left = original without colour work or effects, right = graded). Preview only; never affects export.
- Same maths on the GPU (WebGL2 shader) and the CPU fallback (unit-tested twin), so preview and export match; saved looks and copy/paste grade include the new controls. Older projects open with neutral values.

### Phase 6 — audio studio
- **Equalizer** per clip (Audio tab): Low 120 Hz shelf, Mid 1 kHz bell, High 8 kHz shelf (±12 dB) with presets Flat, Voice boost, Bass boost, Bright.
- **Reduce rumble and hiss**: a basic 80 Hz high-pass + 12 kHz low-pass. Clearly labelled as a filter, not AI noise removal.
- **Ducking**: "Duck under other audio" lowers a clip (e.g. music) by up to 24 dB whenever another audible clip plays, with 0.3 s ramps. Based on clip timing, not speech detection.
- **Detach audio** (clip menu or Audio tab): the video's sound becomes its own audio clip (same timing, speed, volume, fades, automation); the video clip is muted and both are grouped. Replace audio = detach (or mute) and drop new audio on the timeline.
- Preview uses Web Audio BiquadFilterNodes; export uses the same cookbook formulas in a stateful filter chain (unit-tested against the target gains), so what you hear is what you export.

### Phase 7 — caption studio
- **Karaoke** and **Current word** highlighting with a highlight colour (Subtitles → Style → Word highlight), plus new **Karaoke** and **Word pop** presets. Word timing is estimated from each subtitle's length (labelled in the app).
- **Caption animation** for all subtitles: Fade, Pop, Slide up, Typewriter.
- **Cue editing**: split a subtitle at the playhead, merge with the next, add a subtitle at the playhead (fits into the gap), and an optional **speaker label** per subtitle ("Name: " prefix, kept in SRT export).
- Existing on-device Whisper generation (consent, progress, offline handling), style controls, timing fields, sync shift and SRT import/export are unchanged.

### Phase 8 — smart tools
- **Normalize loudness** (Smart tab): measures the clip on your device (gated 400 ms windows) and sets its volume to a steady −18 dB level with peaks kept below −1 dB; volume automation keeps its shape.
- **Clean voice**: normalize + rumble/hiss filter + Voice boost EQ in one click.
- Existing: silence removal, scene-cut detection with split, on-device subtitles; export **Fit/Fill** reframing changes aspect ratio (16:9 ↔ 9:16 ↔ 1:1 ↔ 4:5).
- Not built (documented in KNOWN_LIMITATIONS): subject-tracking smart reframe, background removal / segmentation, smart clip suggestions.

### Phase 9 — text and graphics
- **Font upload** (.ttf/.otf/.woff/.woff2, up to 15 MB): stored on this device with the project, listed under "Your fonts", used by the preview and by the export worker; included in backups.
- **Letter spacing** (−10…40 px) and **line spacing** (0.8–2.5×) for text, also respected by karaoke highlighting and background boxes.
- **Shapes**: rectangle, rounded box, circle, frame, line, arrow in any colour, added as image overlays (move, resize, rotate, animate, keyframe like stickers).
- Existing: title presets incl. two lower thirds, quote, outline/shadow/box, built-in text animations, stickers, keyframes. Fixed a stale "Auto subtitles coming soon" note in the Text tool.

### Phase 10 — masks and chroma key
- **Masks** (Edit tab → Mask): rectangle or ellipse, position and size as a share of the picture, **feather** (soft edge) and **invert**. Rendered on a scratch canvas with the same code in preview and export.
- **Chroma key** (Edit tab → Chroma key): remove a green or blue screen (or any picked colour) with similarity, smoothness and spill removal; GPU shader with an identical CPU fallback. Put the keyed clip on the Overlay track above a background.
- Existing: crop, transform (position, scale, rotation, flip), overlay tracks for picture-in-picture, opacity keyframes.
- Background removal without a green screen is not available (see KNOWN_LIMITATIONS).

### Phase 11 — export studio
- **Custom aspect ratio** (any ratio from 1:4 to 4:1, e.g. 21:9) next to Project, 16:9, 9:16, 1:1, 4:5, with Fit/Fill reframing.
- **File name** for the download, and **audio quality** (96–320 kbps).
- Existing and re-verified: 720p/1080p/1440p/4K (each probed; unsupported sizes are disabled), 24/25/30/50/60 fps, quality presets, bitrate, codec choice (only encodable codecs enabled), progress, cancel, error recovery. Dimensions, frame rate, audio bitrate and A/V duration are checked with ffprobe in tests.
- Export queue is not built (one export at a time uses the whole encoder); see KNOWN_LIMITATIONS.

### Phase 12 — projects
- **Templates** on New project: YouTube intro (16:9), Reel with hook (9:16), Square promo (1:1). They set the shape and add ordinary, editable text layers.
- **Undo after reload**: the last 30 undo/redo steps are kept with each save (project data only, ~1.5 MB cap, in this browser) and restored when the editor reopens; cleared when the project is deleted.
- Existing and re-tested: autosave + manual save, save Retry and leave warning, duplicate, rename, delete confirmation, .apni backup/restore with versioned schema and migration, storage usage display and persistent-storage request, safe cleanup of unused media.

### Phase 13–14 — UI and performance checks
- Responsive suite now also covers **1280×720** (9 viewports, Chromium touch emulation and Firefox): no horizontal overflow, controls in view, panels and dialogs usable.
- New performance test: an **84-clip timeline** stays responsive (select all ≈ 0.1 s, delete ≈ 0.1 s, undo ≈ 0.7 s in the test browser).

## UI/UX redesign (after 1.0.0-rc.1)
Changed — design system
- Neutral professional greys, semantic colour tokens (app, panel, raised, line, text, accent, selection, track colours, states) and documented z-index layers in `src/styles/index.css`; solid accent buttons (no gradients or glow), 6 px radius, slim sliders.
- Sliders show an editable number (type a value + Enter; Escape cancels); double-click still resets.
- New shared components: `Menu` (dropdown + context menu, keyboard and outside-click aware, viewport-clamped), `Sheet` (tablet drawer / phone bottom sheet). `Dialog` becomes a bottom sheet on phones with a sticky header, scrollable body, optional footer, focus trap and focus restore.
Changed — screens
- Home: compact header, Start row (open media + format presets with real sizes), recent projects with real metadata (dimensions, fps, duration, media/clip counts, last edited) and a card menu (Open, Rename, Duplicate, Back up, Delete), backup import, empty state.
- Projects: same cards and menu, sort (last edited, newest, name), search, import backup.
- App shell: sidebar on desktop; top bar + bottom tab bar on phones (safe-area aware).
- Editor top bar: compact, project menu (save, shortcuts, mode, home, settings), Properties toggle on narrow tablets, icon Export on phones.
- Editor layouts: desktop (≥1280) docked tools / preview / inspector with a resizable timeline; tablet (768–1279) tool rail with slide-over tool drawer, inspector docked from 1024 px or as a drawer; phone (<768) preview + transport + compact timeline + bottom tool bar opening bottom sheets for tools and properties.
- Timeline: right-click / long-press / ContextMenu-key clip menu (split, duplicate, mute, select all, delete, ripple delete), readable clip labels, narrower track headers on phones, scrollable toolbar, larger trim handles on touch screens.
- Preview transport adapts to its width (container queries); export dialog has a sticky Export footer; subtitles panel shows model status (not downloaded / ready / downloading / transcribing) and completed / failed / cancelled results, plus alignment controls.
Fixed
- The preview disappeared completely on phones (≤430 px) — now always visible and aspect-correct.
- Route chunks that fail to load (seen intermittently in Firefox) are retried, then the page reloads once; a friendly error screen replaces the router's default.
- Settings selects had no accessible names.

## 1.0.0-rc.1 — 2026-12-22 — Release candidate (includes 0.3–0.6 work)
Added — export, projects, site (tested in Chromium + Firefox)
- Export frame shapes: a project can be exported as 16:9, 9:16, 1:1 or 4:5 in addition to its own shape, with Fit (bars) or Fill (centre crop); resolution support is probed per shape.
- Project backup: Projects → Back up downloads one `.apni` file with the project and all its media; Import backup restores it as a new project (validated: wrong or truncated files are rejected with a message).
- Preview time display is labelled for assistive tech ("Current time").
Changed — honesty pass for release
- Public Features, AI Tools, Pricing and Home pages updated to what actually works now (subtitles, silence removal, scene detection, 4K-if-supported, frame shapes); disabled fake login/sign-up fields removed from the account pages (accounts remain "planned").

Added (tested in Chromium + Firefox on Linux)
- Auto subtitles: on-device speech recognition with Whisper Base (multilingual, quantised, ~77 MB, MIT) running in ONNX Runtime Web via transformers.js inside a Web Worker. Audio never leaves the device; the model is downloaded once from huggingface.co only after the user confirms, then cached by the browser. Languages: English, Urdu, Hindi, Arabic, Punjabi, Bengali, Turkish, Spanish, French, German (chosen by the user; no auto-detect).
- Subtitles panel: pick the clip and language, progress for download / reading audio / recognising, cancel; editable text and start/end times per subtitle; click to jump; delete; sync shift (±0.1 s for all); style presets (Classic, Boxed, Bold yellow, Minimal), font, size, position, outline, colour, box, bold.
- Subtitles live on a dedicated "Subtitles" text track, so they can be moved, trimmed, split and undone on the timeline, saved with the project and burned into the exported MP4.
- SRT import (also simple WebVTT) and SRT export.
Added — editing (tested in Chromium + Firefox)
- Multi-select: Shift/Ctrl-click to add or remove clips, Ctrl+A selects all clips on unlocked tracks; group move (drag), duplicate (Ctrl+D) and delete, each one undo step; "N selected" badge.
- Snapping toggle (magnet) with a visible snap guide line; snapping to clip edges, playhead and 0.
- Overlap handling: dropping a clip so it covers more than half of a neighbour moves it to the nearest free gap; small overlaps (cross dissolves) are kept.
- Track reordering (move up/down within the same track type), which changes the draw order; saved with the project.
- Zoom to fit.
Added — effects and audio (tested in Chromium + Firefox)
- Sharpen (unsharp mask) in the GPU grading pass with an identical CPU fallback; preview and export both measured crisper.
- Looks: save the current grade under a name (stored in this browser, usable in every project), apply or delete it; Copy grade / Paste grade between clips.
- Volume automation: volume keyframes (linear) on audio and video clips, previous/next navigation, clear; diamonds on the timeline; the curve is kept when clips are split or start-trimmed; used by the preview and the export mix.

Changed — UI
- Editor top bar: format chip (resolution · fps), grouped undo/redo, keyboard-shortcuts dialog (button or "?").
- Preview: frame-accurate transport (go to start/end, ±1 s, ±1 frame), safe-zone guides, empty-project drop area that imports at the playhead.
- Timeline: wider two-line track headers with type colour, clearer selection rings.
- Media library: larger thumbnails with duration badge, type/size/resolution line, "Not on the timeline" hint.
- Dashboard: decorative feature cards removed; project count header.
Fixed
- Timecode frames could show one frame less because of floating-point rounding (2/30 s showed frame 01).

Security
- CSP: `wasm-unsafe-eval` added for WebAssembly; `connect-src` allows huggingface.co / *.hf.co for the user-approved model download only.

## 0.2.0 — 2026-12-20 — Creative tools
Added (completed and tested in Chromium + Firefox on Linux, see QA_REPORT)
- Image layers: import PNG/JPEG/WebP (magic-byte check, 50 MB / 8192 px limits). Images go on an Overlay track on top of video (or the main track for a photo-only project), default 5 s, resizable/rotatable/opacity.
- Stickers: 9 original built-in stickers (Star, Heart, Arrow, Speech bubble, NEW badge, Highlight circle, Sparkle, Check, Subscribe button).
- Keyframes for position X/Y, scale, rotation and opacity on video, image and text clips; linear / ease-in / ease-out / ease-in-out; keyframe markers on the timeline.
- Transitions: fade, dissolve, slide (4 directions) and wipe, in and out, with duration; one-click cross dissolve between neighbouring clips.
- Colour grading: temperature, tint, highlights, shadows, red/green/blue, tone curves (master + RGB), vignette, .cube LUT import (up to 65³, broken files rejected with a message) with intensity, and new looks (Noir, Golden hour, Teal & orange, Vintage). Runs on the GPU (WebGL2) with an identical CPU fallback; the export uses the same code so it matches the preview.
- Text: weight, italic, outline, shadow, rotation, scale, opacity; presets Clean, Outlined, Lower third (dark), Quote.
- Tracks: lock (clips can be selected but not moved, trimmed or deleted) and solo.
- Speed: pitch-preserving option (WSOLA time-stretch) for audio and video sound, up to 10-minute clips.
- Export: 720p, 1080p, 1440p, 4K (2160p) when the browser can encode it (buttons are disabled otherwise); 24/25/30/50/60 fps; four quality levels or exact Mbps; codec choice (H.264, HEVC, VP9, AV1; AAC, Opus) with unsupported options marked.
- Dashboard: drop or pick files to start a project in one step (portrait video makes a 9:16 project); feature overview cards; project cards show media and clip counts.
- Smart tools (local, no AI model, nothing uploaded): silence detection + one-step removal with ripple; scene-cut detection + split at cuts.
Changed
- Inspector reorganised into tabs (Edit, Color, Animate, Audio, Style); duplicate speed buttons removed from the Inspector (they stay in Effects).
- Project format version 2; version 1 projects are migrated automatically when opened.
Planned (not built)
- Auto subtitles and background removal (need an on-device AI model; will ask before downloading), accounts and cloud sync, Safari support.

## 0.1.1 — 2026-12-20 — QA audit
Fixed
- Firefox: New project / import hung on the storage-persistence prompt.
- Firefox: `.ogg` audio rejected because of its `application/ogg` MIME type.
- Undo after "Remove media" left clips without media (blob was deleted immediately).
- Repeated split (S) with a selected clip only worked once.
- Preview could go black while seeking / after pause (Firefox).
- Dev mode (StrictMode) could leave preview audio on a closed AudioContext.
- Timeline drag didn't work with touch.
Improved
- Export audio is mixed in 10-second windows (flat memory use).
- Exported MP4 is streamed to disk (OPFS) instead of RAM where supported.
Tests
- New Playwright suites: `qa-editor` (9 feature tests), `security` (no network uploads), `perf` (60 MB 1080p file); optional Firefox project; MIME unit test.
Docs
- New `docs/QA_REPORT.md`; updated testing, roadmap, security, README.

## 0.1.0 — 2026-12-20
First working MVP.
- Public website: Home, Features, AI Tools, Pricing, About, Help/FAQ, Contact, Privacy, Terms, Login, Register, 404.
- App: Dashboard (quick-start presets, recent projects, storage meter), New Project, Projects (search/rename/duplicate/delete), Settings (theme, mode, autosave, export default, storage, delete-all, compatibility).
- Editor: multi-track timeline, import video/audio with validation, thumbnails & waveforms, preview with Web Audio, split/trim/move/snap/reorder/duplicate/delete/speed, crop/rotate/flip/scale/position, brightness/contrast/saturation/exposure/blur, 6 filter looks, text overlays with 5 animations, volume up to 200%, fades, mute/hide tracks, undo/redo, autosave, keyboard shortcuts, beginner/advanced modes, responsive mobile layout.
- Export: on-device MP4 (H.264 + AAC where supported) at 720p/1080p, progress, cancel, error handling, in-app preview and download.
- Tests: Vitest unit tests (timeline, history, storage, utils) and Playwright e2e (site pages, full editor workflow incl. export verification with ffprobe, cancel, mobile).
