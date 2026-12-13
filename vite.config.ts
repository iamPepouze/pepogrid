import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { configDefaults } from 'vitest/config'

// Two bases (docs/adr/0006-github-pages-project-site.md): the default /pepogrid/ is what GitHub Pages
// serves its frozen move build at, and the container image (Dockerfile) sets PEPOGRID_BASE=/ to serve the app at the root.
const base = loadEnv('production', '.', 'PEPOGRID_').PEPOGRID_BASE || '/pepogrid/'

export default defineConfig({
  base,
  plugins: [
    vue(),
    VitePWA({
      // 'prompt': a new version installs in the background and takes over on the next launch,
      // or sooner when the player taps the header's Update button (src/composables/useUpdate.ts).
      // Nothing reloads a game in progress on its own.
      registerType: 'prompt',
      // useUpdate.ts registers the worker itself.
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'PepoGrid',
        short_name: 'PepoGrid',
        description: 'Your grid, your chill.',
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        theme_color: '#1565c0',
        background_color: '#f5f7fa',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
      },
    }),
  ],
  test: {
    setupFiles: ['src/test-setup.ts'],
    // Agents' git worktrees hold whole copies of the repo, tests included.
    // browser-tests holds Playwright specs, which npm run test:browser runs.
    exclude: [...configDefaults.exclude, '.claude/worktrees/**', 'browser-tests/**'],
  },
})
