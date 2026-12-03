import crypto from 'node:crypto';
import { q, now, HttpError } from './db';
import { readSession, SESSION_COOKIE } from './auth';

export type Role = 'admin' | 'va';
export type User = { id: number; username: string; name: string; role: Role; telegram_chat: string };

export function hashPass(pw: string) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
export function checkPass(pw: string, stored: string) {
  const [salt, h] = String(stored || '').split(':');
  if (!salt || !h) return false;
  const a = crypto.scryptSync(pw, salt, 64), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const hasUsers = () => !!q.get('SELECT 1 FROM users LIMIT 1');

export function createUser(username: string, password: string, role: Role, name = '') {
  username = username.trim().toLowerCase();
  if (!/^[a-z0-9._@-]{3,40}$/.test(username)) throw new HttpError(400, 'Username: 3–40 letters, numbers, dots or dashes');
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  if (q.get('SELECT 1 FROM users WHERE username=?', username)) throw new HttpError(400, 'That username is taken');
  return q.run('INSERT INTO users(username, name, role, pass, created_at) VALUES(?,?,?,?,?)', username, name, role, hashPass(password), now()).id;
}

function cookie(req: Request, name: string) {
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : undefined;
}

// The logged-in user (checked against the database on every request), or a 401.
export async function me(req: Request, role?: Role): Promise<User> {
  const s = await readSession(cookie(req, SESSION_COOKIE));
  const u = s && q.get('SELECT id, username, name, role, telegram_chat, ver, active FROM users WHERE id=?', s.uid);
  if (!u || !u.active || u.ver !== s!.ver) throw new HttpError(401, 'Not logged in');
  if (role && u.role !== role) throw new HttpError(403, 'Only the admin can do that');
  return { id: u.id, username: u.username, name: u.name, role: u.role, telegram_chat: u.telegram_chat };
}

// Login rate limit per IP: 8 failures locks for 15 minutes.
const fails = new Map<string, { n: number; until: number }>();
export const ipOf = (req: Request) => (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
export const locked = (ip: string) => (fails.get(ip)?.until || 0) > Date.now();
export function failed(ip: string) {
  const f = fails.get(ip) || { n: 0, until: 0 };
  f.n++;
  if (f.n >= 8) { f.until = Date.now() + 15 * 60000; f.n = 0; }
  fails.set(ip, f);
}
export const succeeded = (ip: string) => fails.delete(ip);
