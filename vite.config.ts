import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

// base './' keeps every URL relative, so the app also works under a path such as Home Assistant's ingress.
export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
  build: { outDir: 'dist/web', chunkSizeWarningLimit: 2500 },
  server: { port: 5173, strictPort: true, host: process.env.TAURI_DEV_HOST || false, // a phone on the same network, while trying the app
    proxy: { '/api': 'http://127.0.0.1:8420', '/sync': { target: 'ws://127.0.0.1:8420', ws: true } } },
  plugins: [react(), VitePWA({
    injectRegister: false, registerType: 'autoUpdate',
    manifest: { name: 'Pagebind', short_name: 'Pagebind', description: 'Notes, documents and databases on your own server.', start_url: './', scope: './', display: 'standalone', background_color: '#ffffff', theme_color: '#2452d6', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] },
    workbox: { globPatterns: ['**/*.{js,css,html,svg,png}'], globIgnores: ['**/assets/??-*.js'], maximumFileSizeToCacheInBytes: 6_000_000, navigateFallbackDenylist: [/\/api\//, /\/sync/], runtimeCaching: [{ urlPattern: /^https:\/\/images\.unsplash\.com\//, handler: 'CacheFirst', options: { cacheName: 'covers', expiration: { maxEntries: 60 }, cacheableResponse: { statuses: [200] } } }, { urlPattern: /\.woff2$|assets\/..-.*\.js$/, handler: 'CacheFirst', options: { cacheName: 'extras', expiration: { maxEntries: 60 } } }] },
  })],
})
