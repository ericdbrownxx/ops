import { q, now, json, handle } from '@/lib/db';
import { agentAuth } from '@/lib/agent';
import { saveImage } from '@/lib/files';
import { log } from '@/lib/pipeline';

// Thumbnail / proof image found in the product folder on the PC (only used when none was uploaded in the app).
export const POST = handle(async (req) => {
  agentAuth(req);
  const form = await req.formData();
  const id = Number(form.get('id'));
  const col = form.get('kind') === 'proof' ? 'proof_file' : 'thumb_file';
  const p = q.get('SELECT * FROM products WHERE id=?', id);
  if (!p || p[col]) return json({ ok: true, skipped: true });
  const name = await saveImage(form.get('file') as File);
  q.run(`UPDATE products SET ${col}=?, updated_at=? WHERE id=?`, name, now(), id);
  log(id, 'agent', `${col === 'proof_file' ? 'Proof image' : 'Thumbnail'} taken from the product folder`);
  return json({ ok: true });
});
