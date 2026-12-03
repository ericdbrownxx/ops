import { q, json, handle } from '@/lib/db';
import { SESSION_COOKIE } from '@/lib/auth';
import { checkPass, failed, ipOf, locked, succeeded, hasUsers } from '@/lib/users';
import { withSession } from '@/lib/session';

export const GET = handle(async () => json({ setup: !hasUsers() }));

export const POST = handle(async (req) => {
  const ip = ipOf(req);
  if (locked(ip)) return json({ error: 'Too many failed attempts. Try again in 15 minutes.' }, 429);
  const { username = '', password = '' } = await req.json().catch(() => ({}));
  const u = q.get('SELECT * FROM users WHERE username=? AND active=1', String(username).trim().toLowerCase());
  if (!u || !checkPass(String(password), u.pass)) {
    failed(ip);
    await new Promise((r) => setTimeout(r, 800));
    return json({ error: 'Wrong username or password' }, 400);
  }
  succeeded(ip);
  return withSession(u.id, u.ver);
});

export async function DELETE() {
  const res = json({ ok: true });
  res.headers.append('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; Max-Age=0`);
  return res;
}
