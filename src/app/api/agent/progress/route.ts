import { q, now, json, handle } from '@/lib/db';
import { agentAuth } from '@/lib/agent';

// { id, bytes, total, speed, eta } every few seconds. Answers cancel=true if the product was moved away from "uploading".
export const POST = handle(async (req) => {
  agentAuth(req);
  const b = await req.json().catch(() => ({}));
  const p = q.get('SELECT status FROM products WHERE id=?', b.id);
  if (!p || p.status !== 'uploading') return json({ cancel: true });
  q.run('UPDATE products SET up_bytes=?, up_total=?, up_speed=?, up_eta=?, up_beat=? WHERE id=?',
    Math.round(Number(b.bytes) || 0), Math.round(Number(b.total) || 0), Math.round(Number(b.speed) || 0), b.eta == null ? null : Math.round(Number(b.eta)), now(), b.id);
  return json({ cancel: false });
});
