import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'assets/aistudio/image_a1953bb7.png',
          'assets/aistudio/IMG_0367_54048fff.PNG',
          'assets/aistudio/IMG_0425_79b6fe0d.PNG',
          'hazard-worklet.js',
          'sounds/meta.json',
          'sounds/*.wav',
          'sounds/elina/*.wav',
          'sounds/grach/*.wav',
          'sounds/k13/*.wav',
          'sounds/pnevma/*.wav',
          'sounds/phrases/*.mp3',
          'sounds/model/meta.json',
          'sounds/model/hazard/*.wav',
          'sounds/model/alpan/*.wav',
          'sounds/model/k13/*.wav',
        ],
        manifest: {
          id: './',
          name: 'Alpan Siren 7007',
          short_name: 'Alpan 7007',
          description: 'Электронный пульт спецсигналов Hazard 7007 с работой поверх фоновой музыки.',
          theme_color: '#030406',
          background_color: '#030406',
          display: 'standalone',
          orientation: 'portrait',
          start_url: './',
          scope: './',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,ico,png,PNG,svg,wav,json,mp3,ogg,woff,woff2}'],
          globIgnores: [
            '**/alpan-siren-7007-single.html',
            '**/assets/aistudio/*.mp3',
            '**/assets/aistudio/image_317a6bdd.png',
            '**/assets/aistudio/image_6271bdcc.png',
            '**/assets/aistudio/image_b9873020.png',
            '**/assets/aistudio/image_c476e957.png',
          ],
          navigateFallbackDenylist: [/\/assets\//, /\/sounds\//, /\.(?:png|PNG|wav|mp3|js|json|svg)$/],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
