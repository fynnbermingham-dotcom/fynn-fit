import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// `base: './'` makes every asset URL relative, so the built `dist` folder
// works from any address: a domain root, a sub-folder or a preview link.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    VitePWA({
      // The app shows its own "Update available" prompt (src/services/pwa.ts).
      registerType: 'prompt',
      injectRegister: false,
      // The glob below already precaches every icon; this avoids listing them twice.
      includeManifestIcons: false,
      manifest: {
        id: './',
        name: 'Chapsels: food & spending tracker',
        short_name: 'Chapsels',
        description: 'Track calories, nutrients, salt, additives and what your food costs.',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0e3b31',
        theme_color: '#a9dcc6',
        categories: ['health', 'food', 'lifestyle'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Scan food', short_name: 'Scan', url: './#/scan' },
          { name: 'Foods', short_name: 'Foods', url: './#/foods' },
        ],
      },
      workbox: {
        // Precache the whole app shell, including the barcode reader (wasm),
        // so logging and scanning barcodes work without a connection.
        // (The web app manifest is added by the plugin itself.)
        globPatterns: ['**/*.{js,css,html,svg,png,ico,wasm,woff2}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
        // quick.html (widget quick add) is a page of its own, not the app shell.
        navigateFallbackDenylist: [/quick\.html/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Product photos from Open Food Facts.
            urlPattern: ({ url }) => url.hostname.endsWith('openfoodfacts.org') && url.pathname.startsWith('/images/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'product-images',
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
  },
  server: { host: true },
  preview: { host: true },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/unit/setup.ts'],
  },
});
