import { q, now, json, handle, HttpError } from '@/lib/db';
import { me } from '@/lib/users';
import { removeFile } from '@/lib/files';

const own = async (req: Request, params: any, admin_ok: boolean) => {
  const u = await me(req);
  const { id } = await params;
  const m = q.get('SELECT * FROM messages WHERE id=?', Number(id));
  if (!m || m.deleted_at) throw new HttpError(404, 'Message not found');
  if (m.user !== u.username && !(admin_ok && u.role === 'admin')) throw new HttpError(403, 'You can only change your own messages');
  return m;
};

// Edit your own text message.
export const PATCH = handle(async (req, { params }) => {
  const m = await own(req, params, false);
  if (m.file) throw new HttpError(400, "Pictures and videos can't be edited; delete and send again");
  const text = String((await req.json().catch(() => ({}))).text || '').trim().slice(0, 5000);
  if (!text) throw new HttpError(400, 'Write a message (or delete it)');
  q.run('UPDATE messages SET text=?, edited_at=? WHERE id=?', text, now(), m.id);
  return json({ ok: true });
});

// Delete your own message (the admin can delete any). Leaves a "deleted" marker in the conversation.
export const DELETE = handle(async (req, { params }) => {
  const m = await own(req, params, true);
  if (m.file) removeFile(m.file);
  q.run("UPDATE messages SET text='', file='', file_name='', mime='', deleted_at=? WHERE id=?", now(), m.id);
  return json({ ok: true });
});
