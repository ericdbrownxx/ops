import { makeSession, SESSION_COOKIE } from './auth';
import { json } from './db';

export async function withSession(uid: number, ver: number, body: any = { ok: true }) {
  const res = json(body);
  const secure = (process.env.APP_URL || '').startsWith('https');
  res.headers.append('Set-Cookie', `${SESSION_COOKIE}=${await makeSession(uid, ver)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${secure ? '; Secure' : ''}`);
  return res;
}
