import { q, json, handle, getSetting } from '@/lib/db';
import { me } from '@/lib/users';

export const GET = handle(async (req) => {
  const u = await me(req);
  const counts: Record<string, number> = {};
  for (const r of q.all('SELECT status, COUNT(*) n FROM products GROUP BY status')) counts[r.status] = r.n;
  const uploading = q.all("SELECT id, name, up_bytes, up_total, up_speed, up_eta, up_beat FROM products WHERE status='uploading' ORDER BY up_beat DESC");
  const blocked = q.all("SELECT id, name, blocker, updated_at FROM products WHERE status='blocked' ORDER BY updated_at DESC LIMIT 50");
  const review = u.role === 'admin' ? q.all("SELECT id, name, category, sale_price, updated_at FROM products WHERE status='review' ORDER BY updated_at LIMIT 50") : [];
  const missing = q.all("SELECT id, name, thumb_file, proof_file, drive_folder_id, description, sale_price, category, updated_at FROM products WHERE status='uploaded' ORDER BY updated_at LIMIT 50");
  const todo = q.all("SELECT id, name, status, updated_at FROM products WHERE status IN ('requested','downloading','cleaning') ORDER BY CASE status WHEN 'cleaning' THEN 0 WHEN 'downloading' THEN 1 ELSE 2 END, id LIMIT 50");
  const week = Date.now() - 7 * 864e5;
  const published7 = q.get('SELECT COUNT(*) n FROM products WHERE published_at > ?', week).n;
  const events = q.all(`SELECT e.*, p.name FROM events e LEFT JOIN products p ON p.id=e.product_id ORDER BY e.id DESC LIMIT 25`);
  return json({
    counts, uploading, blocked, review, todo, published7, events,
    missing: missing.map((p) => ({
      id: p.id, name: p.name,
      needs: [!p.drive_folder_id && 'files on Drive', !p.thumb_file && 'thumbnail', !p.proof_file && 'proof image',
        u.role === 'admin' && !String(p.description || '').trim() && 'description', u.role === 'admin' && String(p.sale_price ?? '').trim() === '' && 'sale price'].filter(Boolean),
    })),
    agent: { seen: Number(getSetting('agent_seen', '0')) || null, configured: !!getSetting('agent_key_hash') },
    bridge: { ok: getSetting('bridge_ok') === '1' },
  });
});
