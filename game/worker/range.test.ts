import { describe, expect, it } from 'vitest';
import { withRange } from './range.ts';

const ask = async (headers: Record<string, string>, method = 'GET') => {
  const whole = new Response(method === 'HEAD' ? null : '0123456789', { headers: { etag: '"a"', 'content-type': 'audio/mpeg' } });
  const r = await withRange(new Request('https://game.test/music/a.mp3', { method, headers }), whole);
  return [r.status, r.headers.get('content-range'), await r.text()];
};

describe('music range requests', () => {
  it.each([
    ['bytes=0-1', 206, 'bytes 0-1/10', '01'], // how Safari starts
    ['bytes=4-', 206, 'bytes 4-9/10', '456789'],
    ['bytes=8-99', 206, 'bytes 8-9/10', '89'],
    ['bytes=-3', 206, 'bytes 7-9/10', '789'],
    ['bytes=-99', 206, 'bytes 0-9/10', '0123456789'],
    ['bytes=10-', 416, 'bytes */10', ''],
    ['bytes=-0', 416, 'bytes */10', ''],
    ['bytes=5-2', 200, null, '0123456789'],
    ['bytes=0-1,4-5', 200, null, '0123456789'],
    ['lines=1-2', 200, null, '0123456789'],
  ])('%s', async (range, ...want) => { expect(await ask({ range })).toEqual(want); });

  it('sends the whole file without a range, and to a HEAD request', async () => {
    expect(await ask({})).toEqual([200, null, '0123456789']);
    expect(await ask({ range: 'bytes=0-1' }, 'HEAD')).toEqual([200, null, '']);
  });

  it('sends the whole file when it changed since the first piece', async () => {
    expect(await ask({ range: 'bytes=0-1', 'if-range': '"a"' })).toEqual([206, 'bytes 0-1/10', '01']);
    expect(await ask({ range: 'bytes=0-1', 'if-range': '"old"' })).toEqual([200, null, '0123456789']);
  });

  it('passes a missing file on as it is', async () => {
    const gone = new Response('no', { status: 404 });
    expect(await withRange(new Request('https://game.test/music/b.mp3', { headers: { range: 'bytes=0-1' } }), gone)).toBe(gone);
  });
});
