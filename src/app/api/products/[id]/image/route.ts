import { q, now, json, handle, HttpError } from '@/lib/db';
import { me } from '@/lib/users';
import { getProduct, view, evaluate, log, proofList } from '@/lib/pipeline';
import { saveImage, removeFile } from '@/lib/files';

// multipart: kind=thumb|proof, file (several allowed for proof).
// Thumbnail: replaces the current one. Proof: the first becomes the main proof, later ones are added as extra proofs.
export const POST = handle(async (req, { params }) => {
  const u = await me(req);
  const { id } = await params;
  const p = getProduct(id);
  if (['published', 'publishing', 'cancelled'].includes(p.status) && u.role !== 'admin') throw new HttpError(400, "Can't change images now");
  const form = await req.formData();
  const files = form.getAll('file').filter((f) => typeof f !== 'string') as File[];
  if (!files.length) throw new HttpError(400, 'Choose an image');
  if (form.get('kind') !== 'proof') {
    const name = await saveImage(files[0]);
    removeFile(p.thumb_file);
    q.run('UPDATE products SET thumb_file=?, updated_at=? WHERE id=?', name, now(), id);
    log(Number(id), u.username, 'Uploaded thumbnail');
  } else {
    let main = p.proof_file;
    const extra = proofList(p);
    for (const f of files.slice(0, 20)) {
      const name = await saveImage(f);
      if (!main) main = name; else extra.push(name);
    }
    if (extra.length > 20) throw new HttpError(400, 'Up to 20 proof images');
    q.run('UPDATE products SET proof_file=?, proof_extra=?, updated_at=? WHERE id=?', main, JSON.stringify(extra), now(), id);
    log(Number(id), u.username, files.length === 1 ? 'Uploaded proof image' : `Uploaded ${files.length} proof images`);
  }
  return json({ product: view(evaluate(Number(id)), u) });
});
