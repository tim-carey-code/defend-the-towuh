// Cloudflare's static files ignore Range requests, and Safari wants them for media. This cuts the piece out of the whole file.

/** The first and last byte asked for, 'bad' when outside the file, or null when the header is not one simple range. */
export function parseRange(header: string, size: number): [number, number] | 'bad' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (!m[1] && !m[2])) return null;
  const first = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const last = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[1] && m[2] && Number(m[2]) < first) return null;
  return first >= size || (!m[1] && Number(m[2]) === 0) ? 'bad' : [first, last];
}

/** Answers `request` from `whole`, the complete file. */
export async function withRange(request: Request, whole: Response): Promise<Response> {
  if (whole.status !== 200) return whole;
  const headers = new Headers(whole.headers);
  headers.set('accept-ranges', 'bytes');
  const range = request.headers.get('range');
  const ifRange = request.headers.get('if-range');
  const stale = ifRange !== null && (ifRange.startsWith('W/') || ifRange !== headers.get('etag')); // the file changed since the first piece
  if (request.method !== 'GET' || !range || stale) return new Response(whole.body, { status: 200, headers });
  const bytes = await whole.arrayBuffer();
  const part = parseRange(range, bytes.byteLength);
  if (!part) return new Response(bytes, { status: 200, headers });
  headers.delete('content-length');
  if (part === 'bad') {
    headers.set('content-range', `bytes */${bytes.byteLength}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('content-range', `bytes ${part[0]}-${part[1]}/${bytes.byteLength}`);
  return new Response(bytes.slice(part[0], part[1] + 1), { status: 206, headers });
}
