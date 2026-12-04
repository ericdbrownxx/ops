import fs from 'node:fs';
import { Readable } from 'node:stream';
import { filePath, checkSig, MIME } from '@/lib/files';
import { me } from '@/lib/users';

// Images and note attachments: logged-in users, or anyone with a signed link (n8n, when publishing).
// Supports Range requests so videos can be played and seeked in the browser.
export async function GET(req: Request, { params }: any) {
  const { name } = await params;
  const sp = new URL(req.url).searchParams;
  if (!checkSig(name, sp.get('e') || '', sp.get('s') || '')) {
    try { await me(req); } catch { return new Response('Not found', { status: 404 }); }
  }
  const p = filePath(name);
  if (!p || !fs.existsSync(p)) return new Response('Not found', { status: 404 });
  const size = fs.statSync(p).size;
  const type = MIME[name.split('.').pop() || ''] || 'application/octet-stream';
  const base = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' };
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    end = Math.min(end, size - 1);
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const body = Readable.toWeb(fs.createReadStream(p, { start, end })) as any;
    return new Response(body, { status: 206, headers: { ...base, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } });
  }
  return new Response(Readable.toWeb(fs.createReadStream(p)) as any, { headers: { ...base, 'Content-Length': String(size) } });
}
