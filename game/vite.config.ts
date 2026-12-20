import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

/** Short commit id, with a + when there are uncommitted changes. */
function build(): string {
  try {
    const run = (cmd: string) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return run('git rev-parse --short HEAD') + (run('git status --porcelain') ? '+' : '');
  } catch { return 'unknown'; }
}

// Relative paths so the build also works from a subfolder. Phaser alone is over the default size warning.
export default defineConfig({
  base: './', build: { chunkSizeWarningLimit: 2000 }, define: { __BUILD__: JSON.stringify(build()) },
});
