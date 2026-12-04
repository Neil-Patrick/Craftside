import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths so dist/ works on any static host, including subfolders.
  base: './',
  build: {
    target: 'es2022',
    // Phaser 4 is one ~1.4 MB module (~360 KB gzip), loaded only after the character is chosen.
    // The limit sits just above it so a warning still means something new grew.
    chunkSizeWarningLimit: 1500,
  },
  server: { port: 5173 },
  // Explicit IPv4: on Windows "localhost" may bind to ::1 only, which Chromium cannot reach.
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
