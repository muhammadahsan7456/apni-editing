# Dependencies

All dependencies are free and open-source. `npm audit`: 0 vulnerabilities (2026-12-20).

## Runtime (shipped to users)
| Package | Version | Licence | Purpose |
|---|---|---|---|
| react, react-dom | 19.3 | MIT | UI |
| react-router-dom | 7.18 | MIT | Routing, lazy routes |
| zustand | 5.1 | MIT | State (project, history, settings) |
| idb | 8.0 | ISC | Promise wrapper for IndexedDB |
| mediabunny | 1.66 | MPL-2.0 | Read/decode/encode/mux media via WebCodecs. MPL-2.0 is file-level copyleft: you may use it in a closed-source commercial product; only modifications to mediabunny's own files must be shared. |
| lucide-react | 1.94 | ISC | Icons |

## Development only
| Package | Licence | Purpose |
|---|---|---|
| vite 8, @vitejs/plugin-react | MIT | Dev server and build |
| typescript 7 | Apache-2.0 | Type checking |
| tailwindcss 4, @tailwindcss/vite | MIT | Styling |
| vitest, jsdom, @testing-library/react, @testing-library/jest-dom, fake-indexeddb | MIT | Unit tests |
| @playwright/test | Apache-2.0 | Browser end-to-end tests |
| oxlint | MIT | Linting |

## Deliberately NOT used
| Option | Reason |
|---|---|
| FFmpeg.wasm | Much slower than hardware WebCodecs, ~30 MB download, LGPL/GPL obligations depending on build (GPL if x264/x265 included). May be reconsidered as an optional fallback for exotic formats. |
| shadcn/ui, Framer Motion | Not needed for current UI; kept bundle smaller. Can be added later. |
| Backend (NestJS, PostgreSQL, Redis) | No backend requirement yet (local-first MVP). |

## Codec / patent note
Exports use the browser's built-in encoders (H.264 / AAC on Chrome & Edge). The browser vendor licenses those codecs; the app ships no codec of its own. Get legal advice before large-scale commercial launch.

## Added in 0.3.0
| Package | Version | Licence | Why |
|---|---|---|---|
| @huggingface/transformers | 4.3.2 | Apache-2.0 | Runs the Whisper speech model in the browser (ONNX Runtime Web, WebAssembly) for auto subtitles. Only loaded inside the subtitle worker, so the main app bundle is unchanged. Brings onnxruntime-web (MIT) and, for Node only, onnxruntime-node and sharp (not used by the app, ~300 MB in node_modules). |

Model (not an npm package): onnx-community/whisper-base, q8 (encoder 23 MB + decoder 54 MB), MIT licence (OpenAI Whisper). Downloaded at runtime only after consent.
