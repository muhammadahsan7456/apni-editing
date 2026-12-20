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

## Known risks / to do
| Risk | Mitigation plan |
|---|---|
| Malformed media could exploit a browser decoder bug | Relies on the browser's sandboxed decoders; keep browsers updated. |
| Browser storage eviction → data loss | `navigator.storage.persist()` requested; users warned to keep originals. |
| `style-src 'unsafe-inline'` in CSP | Needed by React inline styles; acceptable risk, no user HTML is rendered. |
| CSP is a meta tag | Move to HTTP headers when hosted. |
| Future backend (auth, sync) | Use hashed passwords (argon2), HTTP-only cookies, rate limiting, input validation (class-validator in NestJS). |
