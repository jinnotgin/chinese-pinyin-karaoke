import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'
function commit() {
  if (process.env.CF_PAGES_COMMIT_SHA) return process.env.CF_PAGES_COMMIT_SHA
  try {
    return execSync('git rev-parse HEAD').toString().trim()
  } catch {
    return ''
  }
}
export default defineConfig({
  define: { __COMMIT__: JSON.stringify(commit()) },
  plugins: [
    vue(),
    VitePWA({
      manifest: {
        name: 'Pinyin K · Mandarin karaoke',
        short_name: 'Pinyin K',
        theme_color: '#101014',
        background_color: '#101014',
        display: 'standalone',
        icons: [192, 512].map((size) => ({
          src: '/icon-' + size + '.png',
          sizes: size + 'x' + size,
          type: 'image/png',
          purpose: 'any maskable',
        })),
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,woff2,png,svg,json}'],
        maximumFileSizeToCacheInBytes: 24000000,
      },
    }),
  ],
})
