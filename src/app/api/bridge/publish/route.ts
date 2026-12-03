import crypto from 'node:crypto';
import { q, json, handle, HttpError } from '@/lib/db';
import { bridgeKey } from '@/lib/bridge';
import { applyPublishResult } from '@/lib/pipeline';

// n8n posts the publish result here: { id, result: { memoja: {...}, plotos: {...} } }, header X-Ops-Key.
export const POST = handle(async (req) => {
  const k = Buffer.from(req.headers.get('x-ops-key') || ''), want = Buffer.from(bridgeKey());
  if (k.length !== want.length || !crypto.timingSafeEqual(k, want)) throw new HttpError(403, 'Bad key');
  const b = await req.json().catch(() => ({}));
  const p = b.id ? q.get('SELECT * FROM products WHERE id=?', Number(b.id)) : q.get('SELECT * FROM products WHERE lower(name)=lower(?)', String(b.name || ''));
  if (!p) throw new HttpError(404, 'No such product');
  // Also accept it when the product was blocked while waiting (e.g. by an old timeout).
  if (!(p.status === 'publishing' || (p.status === 'blocked' && p.prev_status === 'publishing')))
    return json({ ok: true, ignored: p.status });
  applyPublishResult(p.id, b.result || {});
  return json({ ok: true });
});
