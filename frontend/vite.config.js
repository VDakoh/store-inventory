import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'favicon.svg',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
      ],
      manifest: {
        id: '/',
        name: "Rose's Store — Inventory & Prices",
        short_name: "Rose's Store",
        description:
          "Offline-first price lookup, expiry alerts, and restock manager for Rose's Store.",
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#faf6f4',
        background_color: '#faf6f4',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        cleanupOutdatedCaches: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // Never cache JSON sync, auth, bulk price, or health endpoints in SW (Dexie owns structured data)
            urlPattern: /^https?:\/\/[^/]+\/api\/(sync|auth|products\/bulk-prices|health)(\/.*|\?.*)?$/i,
            handler: 'NetworkOnly',
          },
          {
            // Cache versioned product images aggressively (?v={imageVersion} auto-busts on replacement)
            urlPattern: /^https?:\/\/[^/]+\/api\/products\/[^/]+\/image(\?.*)?$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'product-images-cache',
              cacheableResponse: {
                statuses: [200],
              },
              expiration: {
                maxEntries: 1000,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
            },
          },
          {
            // Serve cached Google Fonts stylesheets offline without background ERR_FAILED noise
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-stylesheets',
              cacheableResponse: {
                statuses: [0, 200],
              },
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
          {
            // Cache Google Fonts font files (woff2) long-term
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              cacheableResponse: {
                statuses: [0, 200],
              },
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  preview: {
    port: 5173,
    strictPort: true,
  },
});