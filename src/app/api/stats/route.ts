import { q, json, handle, getSetting } from '@/lib/db';
import { me } from '@/lib/users';

export const GET = handle(async (req) => {
  const u = await me(req);
  const admin = u.role === 'admin';
  const counts: Record<string, number> = {};
  for (const r of q.all('SELECT status, COUNT(*) n FROM products GROUP BY status')) counts[r.status] = r.n;
  const uploading = q.all("SELECT id, name, up_bytes, up_total, up_speed, up_eta, up_beat FROM products WHERE status='uploading' ORDER BY up_beat DESC");
  const flagged = q.all("SELECT id, name, blocker, flag_auto, priority, updated_at FROM products WHERE status='blocked' ORDER BY flag_auto, priority DESC, updated_at DESC LIMIT 60");
  const ready = admin ? q.all("SELECT id, name, category, sale_price, sites, priority, updated_at FROM products WHERE status='review' ORDER BY priority DESC, updated_at LIMIT 100") : [];
  const publishing = q.all("SELECT id, name, publish_started FROM products WHERE status='publishing' ORDER BY publish_started IS NULL, updated_at");
  const todo = q.all(`SELECT id, name, status, priority, va_note, updated_at FROM products WHERE status IN ('requested','cleaning')
    ORDER BY priority DESC, CASE status WHEN 'cleaning' THEN 0 ELSE 1 END, id LIMIT 60`);
  const notes = admin ? q.all("SELECT id, name, va_note, note_at FROM products WHERE note_unseen=1 ORDER BY note_at DESC LIMIT 30") : [];
  const week = Date.now() - 7 * 864e5;
  const published7 = q.get('SELECT COUNT(*) n FROM products WHERE published_at > ?', week).n;
  const events = q.all(`SELECT e.*, p.name FROM events e LEFT JOIN products p ON p.id=e.product_id ORDER BY e.id DESC LIMIT 25`);
  return json({
    counts, uploading, flagged, ready, publishing, todo, notes, published7, events,
    agent: { seen: Number(getSetting('agent_seen', '0')) || null, configured: !!getSetting('agent_key_hash') },
    bridge: { ok: getSetting('bridge_ok') === '1' },
  });
});
