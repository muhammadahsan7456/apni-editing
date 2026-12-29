/**
 * Typed REST client for the Apni Editing backend (/api/v1).
 * Local editing works 100% offline without this client; it is used only when the user
 * signs in or checks account/cloud sync status.
 */

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api/v1';

let accessToken: string | null = null;
let onTokenUpdate: ((token: string | null) => void) | null = null;

export function setApiAccessToken(token: string | null) {
  accessToken = token;
}

export function setApiTokenListener(fn: ((token: string | null) => void) | null) {
  onTokenUpdate = fn;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export class ApiError extends Error {
  readonly status: number;
  readonly data?: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function rawFetch(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  if (!navigator.onLine) throw new ApiError('You are offline. Local editing is still available.', 0);
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const csrf = readCookie('apni_csrf');
  if (csrf && init.method && init.method !== 'GET' && init.method !== 'HEAD') {
    headers.set('X-CSRF-Token', csrf);
  }

  const res = await fetch(`${BASE}${path}`, { ...init, headers, credentials: 'include' });
  if (res.status === 401 && retry && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    const refreshed = await tryRefresh();
    if (refreshed) return rawFetch(path, init, false);
  }
  return res;
}

let refreshing: Promise<boolean> | null = null;
async function tryRefresh(): Promise<boolean> {
  if (!navigator.onLine) return false;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const csrf = readCookie('apni_csrf');
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: csrf ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf } : { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) {
        accessToken = null;
        onTokenUpdate?.(null);
        return false;
      }
      const data = (await res.json()) as { accessToken?: string };
      accessToken = data.accessToken ?? null;
      onTokenUpdate?.(accessToken);
      return Boolean(accessToken);
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await rawFetch(path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(body?.error) ? body.error.join(', ') : body?.error || body?.message || `Request failed (${res.status})`;
    throw new ApiError(String(msg), res.status, body);
  }
  return body as T;
}

export interface ApiUser {
  id: string;
  email: string;
  role: string;
  emailVerified: boolean;
  displayName?: string;
  profile?: { displayName: string; bio?: string | null; locale: string } | null;
  storageUsage?: { usedBytes: number; quotaBytes: number; fileCount: number } | null;
}

export interface CloudProject {
  id: string;
  clientLocalId?: string | null;
  name: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  currentVersion: number;
  lastSyncedAt?: string | null;
  updatedAt: string;
}

export const api = {
  health: () => apiRequest<{ ok: boolean; database: string }>('/health'),
  register: (body: { email: string; password: string; displayName: string }) =>
    apiRequest<{ ok: boolean; message: string; devVerificationToken?: string }>('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  verifyEmail: (token: string) =>
    apiRequest<{ ok: boolean; verified: boolean }>('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) }),
  login: (body: { email: string; password: string }) =>
    apiRequest<{ ok: boolean; accessToken: string; user: ApiUser }>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  refresh: () => tryRefresh(),
  logout: () => apiRequest<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  forgotPassword: (email: string) =>
    apiRequest<{ ok: boolean; message: string; devResetToken?: string }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (body: { token: string; newPassword: string }) =>
    apiRequest<{ ok: boolean; message: string }>('/auth/reset-password', { method: 'POST', body: JSON.stringify(body) }),
  sessions: () =>
    apiRequest<{ ok: boolean; sessions: { id: string; userAgent?: string; ipAddress?: string; lastUsedAt: string; current: boolean }[] }>('/auth/sessions'),
  revokeSession: (id: string) => apiRequest<{ ok: boolean }>(`/auth/sessions/${id}`, { method: 'DELETE' }),
  me: () => apiRequest<{ ok: boolean; user: ApiUser }>('/users/me'),
  updateMe: (body: { displayName?: string; bio?: string; locale?: string }) =>
    apiRequest<{ ok: boolean; profile: { displayName: string; bio?: string | null; locale: string } }>('/users/me', { method: 'PATCH', body: JSON.stringify(body) }),
  deleteMe: (password: string) =>
    apiRequest<{ ok: boolean; deleted: boolean }>('/users/me', { method: 'DELETE', body: JSON.stringify({ password }) }),
  listCloudProjects: () => apiRequest<{ ok: boolean; items: CloudProject[]; total: number }>('/projects'),
  createCloudProject: (body: { name: string; clientLocalId?: string; width: number; height: number; fps: number; durationSec: number; snapshotJson?: unknown }) =>
    apiRequest<{ ok: boolean; project: CloudProject }>('/projects', { method: 'POST', body: JSON.stringify(body) }),
  usage: () =>
    apiRequest<{
      ok: boolean;
      billingActive: boolean;
      plan: { code: string; name: string; maxProjects: number; maxStorageBytes: number };
      usage: { projects: number; storageUsedBytes: number; storageQuotaBytes: number; fileCount: number; exportJobs: number };
    }>('/usage'),
};
