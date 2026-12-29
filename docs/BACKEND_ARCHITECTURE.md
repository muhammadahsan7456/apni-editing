# Backend Architecture — Apni Editing

## 1. Overview
Apni Editing uses a **hybrid local-first architecture**:
- **Frontend (`src/`):** React 19 + TypeScript + Vite + Tailwind CSS + Zustand + IndexedDB (`idb`) + WebCodecs/WebGL2/Web Workers. Video editing, preview, effects, subtitles, background removal, and MP4/WebM export run **100% locally in the browser** without requiring a backend connection.
- **Backend (`backend/`):** Independently deployable **NestJS + TypeScript + Prisma + PostgreSQL** REST API (`/api/v1`) providing accounts, authentication, project metadata & version sync, storage metadata/signed-URLs, future server-side export job tracking, usage/plan tracking, and audit logs.

## 2. Module Structure (`backend/src/`)
- `prisma/` — Global `PrismaModule` & `PrismaService` managing PostgreSQL connection lifecycle.
- `common/` — `AllExceptionsFilter` (structured JSON error envelope & error logging), `CsrfGuard` (double-submit CSRF protection for cookie-authenticated mutations), `@CurrentUser()` decorator, `AuditService`.
- `health/` — `GET /api/v1/health` (verifies NestJS + PostgreSQL `SELECT 1`).
- `auth/` — Registration, email verification, login, Argon2id hashing, JWT access tokens, rotating HTTP-only refresh tokens with reuse detection, forgot/reset password, session listing & revocation.
- `users/` — `GET/PATCH/DELETE /api/v1/users/me` (profile, storage usage, password-verified soft deletion).
- `settings/` — `GET/PATCH /api/v1/settings` (theme, editorMode, defaultExport, defaultFps, autosaveSec).
- `projects/` — `GET/POST/GET:id/PATCH:id/DELETE:id /api/v1/projects`, plus `/versions` and `/versions/:versionId/restore` with optimistic concurrency (`expectedVersion` -> `409 Conflict`).
- `storage/` — Provider-independent `ObjectStorageProvider` (`LocalSignedStorageProvider` in dev), MIME/size/quota validation, `PENDING` -> `READY` upload completion, signed download URLs, safe deletion.
- `exports/` — Server-side export job metadata tracking (`QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`, `CANCELLED`) with `cancel` and `retry` endpoints. Browser-side export queue remains independent.
- `usage/` — Plan & quota summary (`FREE` / `PRO`, `billingActive: false`).
- `integrations/` — Provider-independent abstractions for future Pakistan payments (`StubPaymentProvider`) and optional future Google Cloud AI (`GoogleAiStubProvider`).
