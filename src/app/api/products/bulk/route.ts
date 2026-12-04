import { json, handle, HttpError } from '@/lib/db';
import { me } from '@/lib/users';
import { getProduct, queuePublish } from '@/lib/pipeline';

// { action: 'publish', ids: [] } — queues every "Ready to publish" product; they go out one at a time.
export const POST = handle(async (req) => {
  const u = await me(req, 'admin');
  const b = await req.json().catch(() => ({}));
  if (b.action !== 'publish') throw new HttpError(400, 'Unknown action');
  const ids: number[] = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Boolean).slice(0, 200);
  let queued = 0; const skipped: string[] = [];
  for (const id of ids) {
    try { queuePublish(id, u.username); queued++; }
    catch (e: any) { skipped.push(e.message || String(id)); try { getProduct(id); } catch {} }
  }
  return json({ queued, skipped });
});
