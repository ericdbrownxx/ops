import { q, now, json, handle } from '@/lib/db';
import { agentAuth } from '@/lib/agent';
import { saveImage } from '@/lib/files';
import { log, proofList } from '@/lib/pipeline';

// Thumbnail / proof images found in the product folder on the PC. The agent only sends them when the
// product had none at the start of the upload; several proofs: the first is the main one, the rest extra.
export const POST = handle(async (req) => {
  agentAuth(req);
  const form = await req.formData();
  const id = Number(form.get('id'));
  const proof = form.get('kind') === 'proof';
  const p = q.get('SELECT * FROM products WHERE id=?', id);
  if (!p || (!proof && p.thumb_file)) return json({ ok: true, skipped: true });
  const name = await saveImage(form.get('file') as File);
  if (!proof) q.run('UPDATE products SET thumb_file=?, updated_at=? WHERE id=?', name, now(), id);
  else if (!p.proof_file) q.run('UPDATE products SET proof_file=?, updated_at=? WHERE id=?', name, now(), id);
  else q.run('UPDATE products SET proof_extra=?, updated_at=? WHERE id=?', JSON.stringify([...proofList(p), name].slice(0, 20)), now(), id);
  log(id, 'agent', `${proof ? 'Proof image' : 'Thumbnail'} taken from the product folder`);
  return json({ ok: true });
});
