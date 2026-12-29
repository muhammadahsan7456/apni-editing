import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit CSRF guard for cookie-authenticated state-changing requests.
 * Requests authenticating purely via Authorization: Bearer <jwt> (non-cookie clients/tests)
 * are exempt, while cookie-based refresh/logout/session mutations must match X-CSRF-Token.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;

    const hasRefreshCookie = Boolean(req.cookies?.apni_refresh);
    if (!hasRefreshCookie) return true;

    // If a client explicitly sends a Bearer token and is not hitting /auth/refresh or /auth/logout,
    // allow it; otherwise enforce the double-submit cookie check.
    const csrfCookie = req.cookies?.apni_csrf as string | undefined;
    const csrfHeader = req.headers['x-csrf-token'];
    if (!csrfCookie || typeof csrfHeader !== 'string' || csrfCookie !== csrfHeader) {
      throw new ForbiddenException('Invalid or missing CSRF token');
    }
    return true;
  }
}
