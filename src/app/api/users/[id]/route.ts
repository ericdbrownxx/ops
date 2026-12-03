import { q, json, handle, HttpError } from '@/lib/db';
import { me, hashPass } from '@/lib/users';

// { name, telegram_chat, password, active }
export const PATCH = handle(async (req, { params }) => {
  const u = await me(req, 'admin');
  const { id } = await params;
  const t = q.get('SELECT * FROM users WHERE id=?', id);
  if (!t) throw new HttpError(404, 'User not found');
  const b = await req.json().catch(() => ({}));
  if (typeof b.name === 'string') q.run('UPDATE users SET name=? WHERE id=?', b.name.trim(), id);
  if (typeof b.telegram_chat === 'string') q.run('UPDATE users SET telegram_chat=? WHERE id=?', b.telegram_chat.trim(), id);
  if (typeof b.password === 'string' && b.password) {
    if (b.password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
    q.run('UPDATE users SET pass=?, ver=ver+1 WHERE id=?', hashPass(b.password), id);
  }
  if (typeof b.active === 'boolean') {
    if (t.id === u.id && !b.active) throw new HttpError(400, "You can't disable your own account");
    q.run('UPDATE users SET active=?, ver=ver+1 WHERE id=?', b.active ? 1 : 0, id);
  }
  return json({ ok: true, relogin: t.id === u.id && !!b.password });
});

export const DELETE = handle(async (req, { params }) => {
  const u = await me(req, 'admin');
  const { id } = await params;
  if (Number(id) === u.id) throw new HttpError(400, "You can't delete your own account");
  q.run('DELETE FROM users WHERE id=?', id);
  return json({ ok: true });
});
