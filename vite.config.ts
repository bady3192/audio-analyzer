/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';

/** Strict CSP for production builds: no third-party origins, no outgoing connections. */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

const cspPlugin = (): Plugin => ({
  name: 'inject-csp',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
});

/**
 * GitHub Pages serves a project site from /<repo-name>/.
 * CI sets VITE_BASE from the repository name; locally the default matches this repo.
 * `npm run dev` always uses "/".
 */
const REPO_BASE = process.env.VITE_BASE ?? '/audio-analyzer/';

export default defineConfig(({ command, isPreview }) => {
  const base = command === 'build' || isPreview ? REPO_BASE : '/';
  return {
    base,
    plugins: [
      react(),
      cspPlugin(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
        manifest: {
          name: 'Аналізатор акордів',
          short_name: 'Акорди',
          description:
            'Аналіз акордів, тональності та темпу з мікрофона, аудіо- та відеофайлів. Усе локально в браузері.',
          lang: 'uk',
          start_url: base,
          scope: base,
          display: 'standalone',
          orientation: 'any',
          theme_color: '#0f172a',
          background_color: '#0f172a',
          icons: [
            { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // App shell only: JS, CSS, HTML, icons, the worklet and the worker.
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
          navigateFallback: 'index.html',
          cleanupOutdatedCaches: true,
          // Runtime cache: same-origin static assets only. Media (blob: URLs, mic streams)
          // never passes through the service worker and is never cached.
          runtimeCaching: [
            {
              urlPattern: ({ sameOrigin, request }) =>
                sameOrigin && ['script', 'style', 'image', 'manifest', 'worker'].includes(request.destination),
              handler: 'StaleWhileRevalidate',
              options: { cacheName: 'app-static', expiration: { maxEntries: 60 } },
            },
          ],
        },
      }),
    ],
    worker: { format: 'es' },
    build: { target: 'es2022', sourcemap: true },
    test: {
      include: ['tests/unit/**/*.test.ts'],
      environment: 'node',
    },
  };
});
