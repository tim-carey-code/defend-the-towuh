import { defineConfig } from 'vite';
// Relative paths so the build also works from a subfolder. Phaser alone is over the default size warning.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 2000 } });
