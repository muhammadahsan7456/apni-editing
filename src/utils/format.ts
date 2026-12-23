export function formatTime(sec: number, withFrames = false, fps = 30): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  // work in whole frames so 2/30 s shows frame 02 (not 01 from float error)
  const frames = Math.floor(sec * fps + 1e-6);
  const whole = withFrames ? Math.floor(frames / fps) : Math.floor(sec + 1e-9);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  const base = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  if (!withFrames) return base;
  const f = frames - Math.floor(frames / fps) * fps;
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

/** 'just now', '5 min ago', 'yesterday', or a date. */
export function relativeTime(ts: number, now = Date.now()): string {
  const s = Math.max(0, (now - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) { const d = Math.floor(s / 86400); return d === 1 ? 'yesterday' : `${d} days ago`; }
  return new Date(ts).toLocaleDateString();
}
