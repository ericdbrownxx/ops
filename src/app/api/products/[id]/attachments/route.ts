import { q, now, json, handle, HttpError } from '@/lib/db';
import { me } from '@/lib/users';
import { getProduct, log, notify, attachmentsOf as list } from '@/lib/pipeline';
import { saveAttachment, removeFile } from '@/lib/files';

// multipart: file (one or more) — reference pictures or videos for the notes.
export const POST = handle(async (req, { params }) => {
  const u = await me(req);
  const { id } = await params;
  const p = getProduct(id);
  const form = await req.formData();
  const files = form.getAll('file').filter((f) => typeof f !== 'string') as File[];
  if (!files.length) throw new HttpError(400, 'Choose a file');
  for (const f of files) {
    const s = await saveAttachment(f);
    q.run('INSERT INTO attachments(product_id, file, name, mime, size, user, created_at) VALUES(?,?,?,?,?,?,?)',
      p.id, s.file, String(f.name).slice(0, 200), s.mime, s.size, u.username, now());
  }
  log(p.id, u.username, `Attached ${files.length === 1 ? files[0].name : `${files.length} files`}`);
  if (u.role !== 'admin') {
    q.run('UPDATE products SET note_unseen=1, note_at=?, updated_at=? WHERE id=?', now(), now(), p.id);
    notify('admin', `📎 ${u.name || u.username} attached ${files.length} file(s) to ${p.name}`, p.id);
  }
  return json({ attachments: list(p.id) });
});

// ?aid=  (your own attachment, or any for the admin)
export const DELETE = handle(async (req, { params }) => {
  const u = await me(req);
  const { id } = await params;
  const aid = Number(new URL(req.url).searchParams.get('aid'));
  const a = q.get('SELECT * FROM attachments WHERE id=? AND product_id=?', aid, Number(id));
  if (!a) throw new HttpError(404, 'Attachment not found');
  if (u.role !== 'admin' && a.user !== u.username) throw new HttpError(403, 'Only the person who added it can remove it');
  removeFile(a.file);
  q.run('DELETE FROM attachments WHERE id=?', aid);
  log(Number(id), u.username, `Removed attachment ${a.name}`);
  return json({ attachments: list(Number(id)) });
});
