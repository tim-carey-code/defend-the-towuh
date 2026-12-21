import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** Short commit id, with a + when there are uncommitted changes. */
function build(): string {
  try {
    const run = (cmd: string) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return run('git rev-parse --short HEAD') + (run('git status --porcelain') ? '+' : '');
  } catch { return 'unknown'; }
}

/**
 * Two switches for the public page, read when building:
 * - FLOORED_PREVIEW=1 keeps a preview out of search results: a robots meta tag, and an X-Robots-Tag header on every
 *   file (Cloudflare reads dist/_headers). `npm run deploy:preview` sets it.
 * - FLOORED_URL=https://example.com/ is where the game will live. Sharing previews need the picture's full address,
 *   so the og:image tags are only written when it is known.
 */
export function page(env: { FLOORED_PREVIEW?: string; FLOORED_URL?: string } = process.env): Plugin {
  const preview = env.FLOORED_PREVIEW === '1';
  let url: string | null = null;
  if (env.FLOORED_URL) {
    try {
      url = new URL(env.FLOORED_URL.endsWith('/') ? env.FLOORED_URL : `${env.FLOORED_URL}/`).href;
    } catch {
      throw new Error(`FLOORED_URL="${env.FLOORED_URL}" is not a full address like https://example.com/`);
    }
  }
  let out = 'dist';
  return {
    name: 'floored-page',
    apply: 'build',
    configResolved(config) { out = resolve(config.root, config.build.outDir); },
    transformIndexHtml(html) {
      const tags: string[] = [];
      if (preview) tags.push('<meta name="robots" content="noindex" />');
      if (url) tags.push(
        `<meta property="og:url" content="${url}" />`,
        `<meta property="og:image" content="${url}og-image.png" />`,
        '<meta property="og:image:width" content="1200" />',
        '<meta property="og:image:height" content="630" />',
        '<meta property="og:image:alt" content="A nine-floor Brooklyn tower firing at drones and goons, under the Floored logo" />',
        `<meta name="twitter:image" content="${url}og-image.png" />`,
      );
      const card = url ? html.replace('<meta name="twitter:card" content="summary" />', '<meta name="twitter:card" content="summary_large_image" />') : html;
      return card.replace('</title>', `</title>\n    ${tags.join('\n    ')}`.trimEnd());
    },
    closeBundle() {
      if (preview) writeFileSync(resolve(out, '_headers'), '/*\n  X-Robots-Tag: noindex\n');
      else if (!url) this.warn('FLOORED_URL is not set, so sharing previews will have no picture (see README, Releasing)');
    },
  };
}

// Relative paths so the build also works from a subfolder. Phaser alone is over the default size warning.
export default defineConfig({
  base: './', build: { chunkSizeWarningLimit: 2000 }, define: { __BUILD__: JSON.stringify(build()) }, plugins: [page()],
});
