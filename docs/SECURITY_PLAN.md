# Security Plan

No system is completely secure. This documents what is done and what remains.

## Implemented
- **Media validation**: extension allow-list, MIME check, magic-byte sniffing (MP4/MOV, WebM/MKV, WAV, OGG, FLAC, MP3, ADTS), size limit (4 GB), codec decodability check before import.
- **No uploads**: media never leaves the device; no network calls are made by the editor.
- **Content Security Policy** (production builds): `default-src 'self'`, no inline scripts, `object-src 'none'`, `media-src/img-src` limited to `self blob: data:`.
- **Referrer policy** `no-referrer`.
- **Text sanitisation**: control characters stripped, lengths capped; React escapes output; canvas text is not HTML.
- **Safe download names**: `safeFileName` strips path separators and reserved characters (prevents path traversal on download).
- **No command construction**: no shell/FFmpeg command strings are built from user input.
- **No secrets**: no API keys exist; `.env*` ignored by Git.
- **Schema check** for projects loaded from storage.
- **Dependency audit**: `npm audit` → 0 vulnerabilities at time of writing.

## Audit v0.1.1 (2026-12-20) — verified
- `npm audit`: 0 vulnerabilities.
- Source and built bundle contain **no** `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket` or `EventSource` calls (grep). URLs in the bundle are only library comments/error-doc links.
- Automated test (`tests/e2e/security.spec.ts`, Chromium + Firefox): import → play → export made **0 requests to other origins and 0 non-GET requests**.
- No secrets, `.env` or key files in the repository (pattern scan + `git ls-files`).
- Storage: projects + media in IndexedDB (`apni-editing` DB), UI preferences only in localStorage (`apni-editing-settings`), exports streamed to the Origin Private File System (`apni-export-*.mp4`, auto-cleaned on next export). All are origin-scoped and never leave the device.
- Fixed: media removed from a project is no longer hard-deleted while undo can still reference it; orphans are purged on next open.

## Audit v1.0.0-rc.1 (2026-12-22) — verified
- `npm audit`: 0 vulnerabilities (production and dev).
- Network: the main bundle has no request code except Vite's same-origin module-preload helper. The only code that contacts another origin is the subtitle worker (`transcribe.worker-*.js`), which downloads the Whisper model from huggingface.co **only after the user confirms** the download dialog; it sends no user data (GET of public model files only). Audio is decoded and recognised inside the worker. ONNX Runtime's WebAssembly is served from our own origin (no CDN).
- CSP (production): `script-src 'self' 'wasm-unsafe-eval'` (WebAssembly for speech recognition), `connect-src 'self' blob: data: https://huggingface.co https://*.huggingface.co https://*.hf.co`.
- Automated tests: `security.spec.ts` (0 off-origin and 0 non-GET requests during import/edit/export, Chromium + Firefox); `subtitles.spec.ts` asserts no model request happens before consent and that SRT import makes none.
- Imports validated: media (magic bytes, size limits), images (≤50 MB, ≤8192²), LUTs (.cube parser, ≤20 MB), SRT (≤2 MB, tags stripped, 500 chars per cue), backups (magic header, header ≤20 MB, exact size check, schema check, new ids so nothing is overwritten).
- Storage: IndexedDB (projects, media), localStorage (UI settings, saved looks), Cache Storage `transformers-cache` (speech model), OPFS (export temp files). All origin-scoped.

## Known risks / to do
| Risk | Mitigation plan |
|---|---|
| Malformed media could exploit a browser decoder bug | Relies on the browser's sandboxed decoders; keep browsers updated. |
| Browser storage eviction → data loss | `navigator.storage.persist()` requested (non-blocking); users warned to keep originals. |
| OPFS export files persist until the next export | Cleaned automatically on next export; add a Settings button later. |
| `style-src 'unsafe-inline'` in CSP | Needed by React inline styles; acceptable risk, no user HTML is rendered. |
| CSP is a meta tag | Move to HTTP headers when hosted. |
| Speech model integrity | Downloaded over HTTPS from huggingface.co (onnx-community/whisper-base); not pinned to a hash yet — pin the revision before a public launch. |
| Future backend (auth, sync) | Use hashed passwords (argon2), HTTP-only cookies, rate limiting, input validation (class-validator in NestJS). |
