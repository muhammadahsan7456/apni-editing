export function formatTime(sec: number, withFrames = false, fps = 30): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const base = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  if (!withFrames) return base;
  const f = Math.floor((sec % 1) * fps);
  return `${base}:${String(f).padStart(2, '0')}`;
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${u[i]}`;
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Strip control characters and cap length for user-entered text. React escapes HTML on render. */
export function sanitizeText(input: string, max = 500): string {
  // oxlint-disable-next-line no-control-regex -- intentionally strips control characters
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, max);
}

/** Safe file name for downloads (prevents path traversal / illegal characters). */
export function safeFileName(name: string, ext: string): string {
  // oxlint-disable-next-line no-control-regex -- intentionally strips control characters
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '').replace(/\.+/g, '.').replace(/^\.+/, '').trim().slice(0, 80) || 'apni-editing-export';
  return `${base}.${ext}`;
}
