import { q, json, handle } from '@/lib/db';
import { me } from '@/lib/users';

// Unread chat messages for the badge in the menu.
export const GET = handle(async (req) => {
  const u = await me(req);
  const seen = q.get('SELECT chat_seen FROM users WHERE id=?', u.id)?.chat_seen || 0;
  const n = q.get('SELECT COUNT(*) n FROM messages WHERE user<>? AND created_at>?', u.username, seen).n;
  return json({ unread: n });
});
