import { q, now, json, handle, HttpError } from '@/lib/db';
import { me } from '@/lib/users';
import { getProduct, view, evaluate, log } from '@/lib/pipeline';
import { saveImage, removeFile } from '@/lib/files';

// multipart: kind=thumb|proof, file
export const POST = handle(async (req, { params }) => {
  const u = await me(req);
  const { id } = await params;
  const p = getProduct(id);
  if (['published', 'publishing', 'cancelled'].includes(p.status) && u.role !== 'admin') throw new HttpError(400, "Can't change images now");
  const form = await req.formData();
  const col = form.get('kind') === 'proof' ? 'proof_file' : 'thumb_file';
  const name = await saveImage(form.get('file') as File);
  removeFile(p[col]);
  q.run(`UPDATE products SET ${col}=?, updated_at=? WHERE id=?`, name, now(), id);
  log(Number(id), u.username, `Uploaded ${col === 'proof_file' ? 'proof image' : 'thumbnail'}`);
  return json({ product: view(evaluate(Number(id)), u) });
});
