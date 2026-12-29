# Backend & Full-Stack Test Report

- **Date:** 2026-12-29
- **Branch:** `feature/backend-database-foundation`
- **Database:** PostgreSQL 16 (`postgresql-x64-16` on `localhost:5432`, database `apni_editing`)
- **Migration:** `backend/prisma/migrations/20261229151609_init/migration.sql` applied cleanly + `prisma/seed.ts` (`FREE` and inactive `PRO` plans) seeded.

## 1. Backend Verification (`backend/`)
- `npm run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run build` (`nest build`): **PASS**
- `npm test` (`vitest run`): **PASS — 2/2 test files, 8/8 tests**:
  - `test/providers.unit.test.ts` (3/3): signed upload/download URLs, Pakistan payment stub (`isLive: false`), Google AI stub graceful fallback.
  - `test/api.integration.test.ts` (5/5 against live PostgreSQL 16):
    1. `GET /api/v1/health` verifies PostgreSQL connection.
    2. Register -> Email verify -> Login -> Refresh token rotation -> Replay detection (`401`).
    3. Unauthenticated rejection (`401`), Project CRUD, optimistic version conflict (`409`), Version restore, Cross-user isolation (`404` for User B).
    4. Storage signed upload URL -> Complete -> Quota tracking (`2048` bytes) -> Signed download URL -> Export job create/cancel/retry -> Usage endpoint (`billingActive: false`) -> Delete asset.
    5. Logout (revokes session -> `401`) -> Forgot/Reset password -> Login with new password -> Soft-delete account -> Login rejected (`401`).
