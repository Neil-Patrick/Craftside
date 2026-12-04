import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths so dist/ works on any static host, including subfolders.
  base: './',
  build: { target: 'es2022' },
  server: { port: 5173 },
  // Explicit IPv4: on Windows "localhost" may bind to ::1 only, which Chromium cannot reach.
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
