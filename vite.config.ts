import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  const base = mode === 'pages' ? '/mi-depa/' : '/'
  return {
    base,
    build: { outDir: mode === 'pages' ? 'dist-pages' : 'dist' },
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'script-defer',
        manifest: {
          id: base,
          name: 'MiDepa · Reservas',
          short_name: 'MiDepa',
          description: 'Calendario privado de arriendos y reservas',
          lang: 'es-CL',
          display: 'standalone',
          scope: base,
          start_url: base,
          theme_color: '#087e78',
          background_color: '#f6f8f9',
          icons: [
            { src: base + 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: base + 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: base + 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          importScripts: ['push.js'],
          globPatterns: ['**/*.{html,js,css,webp,png,svg,woff2}'],
          navigateFallbackDenylist: [/^\/__\//],
        },
      }),
    ],
  }
})
