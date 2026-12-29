# Security Architecture

- **Password Storage:** Argon2id (`argon2.argon2id`).
- **Session & Token Security:** Short-lived JWTs validated against active DB `Session` (`revokedAt === null`, `expiresAt > now`, `user.status === 'ACTIVE'`), plus rotating hashed refresh tokens in HTTP-only cookies.
- **Authorization & Data Isolation:** Every project, version, media asset, export job, setting, and session query filters by `userId = req.user.id`. Accessing another user's resource returns `404` or `401`.
- **Input Validation & SQL Injection Prevention:** Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) + parameterized Prisma queries.
- **HTTP Hardening:** `helmet()` security headers, strict CORS (`FRONTEND_ORIGIN` with `credentials: true`), `CsrfGuard` double-submit token check, and `@nestjs/throttler` rate limiting (with stricter limits on `/auth/register`, `/auth/login`, `/auth/forgot-password`, `/auth/reset-password`).
- **Privacy & Secrets:** Local media never uploads without explicit user action; `.env` is gitignored; `devVerificationToken` / `devResetToken` are suppressed when `NODE_ENV=production`.
