# Authentication Architecture

1. **Password Hashing:** `argon2` using `argon2id` (`AuthService`). Plain-text passwords are never stored or logged.
2. **Access Tokens:** Short-lived JWT (`15m` default) signed with `JWT_ACCESS_SECRET`. Sent via `Authorization: Bearer <token>`.
3. **Refresh Token Rotation:**
   - Cryptographically random 32-byte token (`base64url`), stored in PostgreSQL (`RefreshToken.tokenHash`) as a SHA-256 hash.
   - Sent to browsers via HTTP-only, `SameSite=Lax` cookie scoped to `/api/v1/auth` (`Secure=true` in production).
   - Every `/auth/refresh` revokes the old token (`replacedBy`) and issues a new one.
   - **Reuse Detection:** Replaying an already-revoked refresh token immediately revokes the entire `Session` and logs `auth.refresh_reuse_detected`.
4. **CSRF Protection:** Cookie-authenticated mutations require `X-CSRF-Token` matching the `apni_csrf` double-submit cookie (`CsrfGuard`).
5. **Email Verification & Password Reset:** 32-byte random tokens stored as SHA-256 hashes with expiry (`24h` verify, `1h` reset) and single-use `usedAt` timestamps. Resetting a password revokes all active sessions.
6. **Optional Google Sign-In:** `User.googleSub` and `GOOGLE_CLIENT_ID` env placeholder are prepared; Google Sign-In is optional and never compulsory.
