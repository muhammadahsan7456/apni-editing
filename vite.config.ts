/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Restrictive Content Security Policy, injected into production builds only (dev needs inline HMR scripts). */
const csp = (): Plugin => ({
  name: 'apni-csp',
  apply: 'build',
  transformIndexHtml(html) {
    const policy = [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "media-src 'self' blob:",
      "worker-src 'self' blob:",
      // huggingface.co (+ its file CDNs) only for the one-time, user-approved speech model download
      "connect-src 'self' blob: data: https://huggingface.co https://*.huggingface.co https://*.hf.co",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');
    return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
  },
});

// Generate the manifest after Vite has emitted the HTML and all nested workers.
const offlineShell = (): Plugin => ({
  name: 'apni-offline',
  apply: 'build',
  enforce: 'post',
  writeBundle({ dir }) {
    if (!dir) throw new Error('Offline cache requires a build directory');
    const template = readFileSync('scripts/offline-worker.js', 'utf8');
    const assets = ['/index.html', '/favicon.svg', ...readdirSync(join(dir, 'assets')).sort().map((name) => '/assets/' + name)];
    const hash = createHash('sha256').update(template);
    for (const path of assets) hash.update(path).update(readFileSync(join(dir, path)));
    writeFileSync(join(dir, 'sw.js'), template.replace('__ASSETS__', JSON.stringify(assets)).replace('__REVISION__', hash.digest('hex')));
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), csp(), offlineShell()],
  server: {
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true },
    },
  },
  worker: { format: 'es' },
  optimizeDeps: { exclude: [] },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
  },
});
