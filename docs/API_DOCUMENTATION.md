# REST API v1 Documentation

Base prefix: `/api/v1` · Interactive Swagger/OpenAPI UI: `/api/docs`

## Health
- `GET /api/v1/health` — Checks server and PostgreSQL (`SELECT 1`).

## Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/register` — `{ email, password, displayName }`
- `POST /api/v1/auth/verify-email` — `{ token }`
- `POST /api/v1/auth/login` — `{ email, password }` → sets HTTP-only `apni_refresh` cookie + `apni_csrf` cookie, returns `accessToken` & `user`
- `POST /api/v1/auth/refresh` — Rotates refresh token (cookie or `{ refreshToken }`), detects token reuse
- `POST /api/v1/auth/logout` — Revokes current session and clears cookies (Auth + CSRF)
- `POST /api/v1/auth/forgot-password` — `{ email }`
- `POST /api/v1/auth/reset-password` — `{ token, newPassword }` (revokes all active sessions)
- `GET /api/v1/auth/sessions` — Lists active sessions (Auth)
- `DELETE /api/v1/auth/sessions/:id` — Revokes a specific session (Auth + CSRF)

## Users & Settings
- `GET /api/v1/users/me` — Current user profile, settings, and storage usage (Auth)
- `PATCH /api/v1/users/me` — Update `displayName`, `bio`, `locale` (Auth + CSRF)
- `DELETE /api/v1/users/me` — `{ password }` soft-deletes account and revokes all sessions (Auth + CSRF)
- `GET /api/v1/settings` — Fetch user editor settings (Auth)
- `PATCH /api/v1/settings` — Update `theme`, `editorMode`, `defaultExport`, `defaultFps`, `autosaveSec` (Auth + CSRF)

## Projects & Versions (`/api/v1/projects`, Auth required)
- `GET /api/v1/projects?page=1&limit=20&search=&sort=updatedAt` — Paginated list scoped to user
- `POST /api/v1/projects` — Create project metadata + initial version 1
- `GET /api/v1/projects/:id` — Get project + latest version
- `PATCH /api/v1/projects/:id` — Update metadata (supports `expectedVersion` → `409 Conflict` on mismatch)
- `DELETE /api/v1/projects/:id` — Soft-delete project
- `GET /api/v1/projects/:id/versions` — List project versions
- `POST /api/v1/projects/:id/versions` — Save new version snapshot (`expectedVersion` supported)
- `POST /api/v1/projects/:id/versions/:versionId/restore` — Restore a previous version as a new version

## Storage (`/api/v1/storage`, Auth required)
- `GET /api/v1/storage` — List cloud media metadata and storage quota
- `POST /api/v1/storage/upload-url` — Validate MIME/size/quota and issue signed upload URL (`PENDING`)
- `POST /api/v1/storage/:assetId/complete` — Mark asset `READY` and increment `StorageUsage`
- `GET /api/v1/storage/:assetId/download-url` — Issue signed download URL
- `DELETE /api/v1/storage/:assetId` — Delete asset and decrement `StorageUsage`

## Exports & Usage (Auth required)
- `GET /api/v1/exports` — List user export jobs
- `POST /api/v1/exports` — Create future server-side export job
- `GET /api/v1/exports/:id` — Get job status
- `POST /api/v1/exports/:id/cancel` — Cancel `QUEUED`/`PROCESSING` job
- `POST /api/v1/exports/:id/retry` — Retry `FAILED`/`CANCELLED` job
- `GET /api/v1/usage` — Plan limits and current usage (`billingActive: false`)
