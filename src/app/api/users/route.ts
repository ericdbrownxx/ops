import { q, json, handle } from '@/lib/db';
import { me, createUser } from '@/lib/users';

export const GET = handle(async (req) => {
  await me(req, 'admin');
  return json({ users: q.all('SELECT id, username, name, role, active, telegram_chat, created_at FROM users ORDER BY id') });
});

export const POST = handle(async (req) => {
  await me(req, 'admin');
  const b = await req.json().catch(() => ({}));
  const id = createUser(String(b.username || ''), String(b.password || ''), b.role === 'admin' ? 'admin' : 'va', String(b.name || ''));
  if (b.telegram_chat) q.run('UPDATE users SET telegram_chat=? WHERE id=?', String(b.telegram_chat).trim(), id);
  return json({ id });
});
