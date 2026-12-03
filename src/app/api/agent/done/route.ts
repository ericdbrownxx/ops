import { q, json, handle } from '@/lib/db';
import { agentAuth } from '@/lib/agent';
import { setStatus, block, evaluate, notify, getProduct } from '@/lib/pipeline';

// { id, ok, folderId, bytes, files, error }
export const POST = handle(async (req) => {
  agentAuth(req);
  const b = await req.json().catch(() => ({}));
  const p = q.get('SELECT * FROM products WHERE id=?', b.id);
  if (!p) return json({ ok: true });
  if (p.status !== 'uploading') return json({ ok: true, ignored: true });
  if (b.ok && b.folderId) {
    const gb = Number(b.bytes) / 1e9;
    const extra: any = { drive_folder_id: String(b.folderId), drive_url: `https://drive.google.com/drive/folders/${b.folderId}`, up_bytes: Number(b.bytes) || 0, up_total: Number(b.bytes) || 0, up_error: '' };
    if (!String(p.size_gb || '').trim() && gb >= 0.05) extra.size_gb = gb >= 10 ? String(Math.round(gb)) : String(Math.round(gb * 10) / 10);
    setStatus(p.id, 'uploaded', 'agent', extra, `${b.files ?? '?'} files, ${gb.toFixed(1)} GB on Drive`);
    const after = evaluate(p.id);
    if (after.status === 'uploaded') notify('va', `📁 Uploaded to Drive: ${p.name}\nStill missing something; open it to see what.`, p.id);
  } else {
    q.run('UPDATE products SET up_error=? WHERE id=?', String(b.error || 'Upload failed').slice(0, 1000), p.id);
    block(p.id, 'agent', `Upload failed: ${String(b.error || 'unknown error').slice(0, 300)}`, 'admin');
    notify('va', `⛔ Upload failed: ${getProduct(p.id).name}\n${String(b.error || '').slice(0, 300)}`, p.id);
  }
  return json({ ok: true });
});
