import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  rewrites: { source: string; destination: string }[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const viteConfig = readFileSync('vite.config.ts', 'utf8');
/** The page CSP the build injects (vite.config.ts → apni-csp plugin). */
const pageCsp = viteConfig.slice(viteConfig.indexOf('const policy = ['), viteConfig.indexOf('].join')).split('\n').map((l) => l.trim().match(/^"(.+)",?$/)?.[1]).filter(Boolean).join('; ');
const header = (source: string, key: string) => vercel.headers.find((h) => h.source === source)?.headers.find((x) => x.key === key)?.value;
const toRe = (src: string) => new RegExp(`^${src}$`);

describe('vercel.json', () => {
  it('rewrites app routes to index.html but never /assets/*', () => {
    const re = toRe(vercel.rewrites[0].source);
    for (const p of ['/', '/app', '/app/new', '/app/editor/prj_1', '/features']) expect(re.test(p)).toBe(true);
    for (const path of ['/assets/index-abc.js', '/sw.js', '/favicon.svg', '/api/v1/health']) expect(re.test(path)).toBe(false);
    expect(vercel.rewrites[0].destination).toBe('/index.html');
  });
  it('caches hashed assets forever and revalidates HTML', () => {
    expect(header('/assets/(.*)', 'Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(header('/((?!assets/).*)', 'Cache-Control')).toContain('must-revalidate');
  });
  it('sends security headers, and the header CSP equals the page CSP plus frame-ancestors', () => {
    expect(header('/(.*)', 'X-Content-Type-Options')).toBe('nosniff');
    expect(header('/(.*)', 'X-Frame-Options')).toBe('DENY');
    expect(header('/(.*)', 'Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(pageCsp).toContain("connect-src 'self' blob: data: https://huggingface.co");
    expect(header('/(.*)', 'Content-Security-Policy')).toBe(`${pageCsp}; frame-ancestors 'none'`);
  });
});
