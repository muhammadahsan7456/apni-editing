# Technical Architecture

## Principles
- **Local-first**: no account, no server, no upload. Media and projects live in the browser (IndexedDB).
- **Engine independent of UI**: `src/engine/*` are pure TypeScript modules with no React imports. A future Android/desktop shell can reuse them.
- **One compositor**: `engine/render.ts#drawFrame` is used by both the live preview and the exporter, so the export matches the preview.
- **Heavy work off the main thread**: export (decode → composite → encode → mux) runs in a Web Worker.

## Folder map
```
src/
  app/App.tsx                 routes (lazy-loaded pages, code splitting)
  types/project.ts            the project data model (single source of truth)
  engine/
    timeline.ts               pure timeline ops: add/split/trim/move/reorder/delete/duplicate/speed/fades
    history.ts                snapshot undo/redo (100 steps)
    render.ts                 frame compositor: transforms, crop, filters, text animations
    preview.ts                real-time preview engine (HTMLVideoElement + Web Audio + canvas)
  workers/export.worker.ts    export pipeline (mediabunny + WebCodecs + OffscreenCanvas)
  services/
    storage.ts                IndexedDB (projects + media blobs), quota checks, persistence
    media.ts                  import: validation (ext + MIME + magic bytes), probing, thumbnails, waveforms
    exporter.ts               main-thread export driver, presets
    projects.ts               create/validate projects
    compat.ts                 browser feature detection
  stores/                     zustand: editorStore (project + history + selection), settingsStore (prefs)
  features/
    editor/                   TopBar, LeftPanel (Media/Audio/Text/Filters/Effects), Preview, Inspector
    timeline/Timeline.tsx     multi-track timeline (drag, trim, snap, zoom, playhead)
    exports/ExportDialog.tsx
    media/importMedia.ts
    settings/CompatibilityBanner.tsx
  pages/site/*                public website
  pages/app/*                 dashboard, projects, new project, settings, editor
  components/ui/*             design-system primitives (Button, Dialog, Toast, Slider, Logo)
```

## Data model (summary)
`Project { settings{width,height,fps,background}, assets: MediaAsset[], tracks: Track[] }`
`Track { type: video|audio|text, muted, hidden, clips[] }`
Clips store `start` (timeline seconds), `in`/`out` (source seconds), `speed`, `volume`, fades, and for video `adjustments` + `transform`; text clips store their style and animation. Media binaries are stored once per asset in the `media` IndexedDB store keyed by asset id.

## Technology choices (evaluated)
| Need | Chosen | Why / rejected alternatives |
|---|---|---|
| Decode/encode/mux | **mediabunny** (MPL-2.0) over **WebCodecs** | Hardware-accelerated, fast, permissive licence. **FFmpeg.wasm rejected for now**: ~30 MB core, 10–50× slower than WebCodecs, single-threaded unless COOP/COEP headers, and LGPL/GPL obligations depending on the build (x264 is GPL). |
| Preview playback | HTMLVideoElement + canvas | Native hardware decoding, smooth playback, no extra memory. |
| Audio in preview | Web Audio GainNode per clip | Allows volume up to 200% and fades. |
| Audio in export | Decoded with mediabunny `AudioSampleSink`, mixed in the worker (linear-interpolation resampling for speed changes), encoded AAC (fallback Opus) | Works inside a worker (OfflineAudioContext isn't available there). |
| Storage | IndexedDB via `idb` | Stores Blobs without copying into memory; OPFS kept as a future option for very large files. |
| State | zustand | Tiny, no boilerplate, snapshot history friendly. |
| Styling | Tailwind CSS v4 with custom tokens | Own design system (ink/ember/saffron/lagoon palette). shadcn/ui and Framer Motion were not needed: primitives are small and CSS animations suffice, saving bundle size. |

## Export pipeline
1. Main thread reads used media Blobs from IndexedDB and posts them with the project to the worker.
2. Worker picks the first encodable codec: video `avc → vp9 → av1 → hevc`, audio `aac → opus`.
3. Audio: every audible clip is decoded and mixed into a 48 kHz stereo buffer with speed, volume, mute and fades.
4. Video: for each output frame, active clips pull the frame at their source time from `CanvasSink.canvasesAtTimestamps` (sequential, efficient), `drawFrame` composites onto an `OffscreenCanvas`, `CanvasSource` encodes it.
5. MP4 is muxed in memory (`fastStart`) and transferred back; the user previews and downloads it.
6. Cancel: the worker cancels the output; a 3-second hard stop terminates it if needed.

## Interfaces for future platforms
- `engine/*` has no DOM dependency except `preview.ts` (which is the browser implementation of a preview). An Android app can implement the same `Project` model and reuse `timeline.ts`/`history.ts` logic, or embed the web editor in a WebView.
- `features/ai/` is reserved; AI services will implement a provider-independent interface (see roadmap).
