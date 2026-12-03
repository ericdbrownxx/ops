import { readFile, checkSig, MIME } from '@/lib/files';
import { me } from '@/lib/users';

// Images: logged-in users, or anyone with a signed link (n8n, when publishing).
export async function GET(req: Request, { params }: any) {
  const { name } = await params;
  const sp = new URL(req.url).searchParams;
  if (!checkSig(name, sp.get('e') || '', sp.get('s') || '')) {
    try { await me(req); } catch { return new Response('Not found', { status: 404 }); }
  }
  const buf = readFile(name);
  if (!buf) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(buf), { headers: { 'Content-Type': MIME[name.split('.').pop() || ''] || 'application/octet-stream', 'Cache-Control': 'private, max-age=3600' } });
}
