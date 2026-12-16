import { defineConfig } from 'vite';

// Relative asset paths, so the build works from any folder, including a GitHub Pages project site.
export default defineConfig({
  base: './',
  build: { target: 'esnext', chunkSizeWarningLimit: 900 },
});
