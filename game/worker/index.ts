// Runs for /music/* only (see wrangler.jsonc). Everything else is served without it.
import { withRange } from './range.ts';

interface Env { ASSETS: { fetch(request: Request): Promise<Response> } }

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return withRange(request, await env.ASSETS.fetch(request));
  },
};
