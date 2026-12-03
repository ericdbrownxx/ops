// Web Crypto only, so it works in both middleware (edge) and route handlers (node).
const enc = new TextEncoder();
export const SESSION_COOKIE = 'ops_session';

function b64url(buf: ArrayBuffer) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sign(data: string) {
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(process.env.SESSION_SECRET || 'dev-secret-change-me'),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

// Cookie: <userId>.<passwordVersion>.<expiry>.<signature>. Changing a password bumps the version and logs that user out.
export async function makeSession(uid: number, ver: number) {
  const exp = Date.now() + 30 * 864e5;
  const body = `${uid}.${ver}.${exp}`;
  return `${body}.${await sign('session:' + body)}`;
}

export async function readSession(value?: string): Promise<{ uid: number; ver: number } | null> {
  if (!value) return null;
  const [uid, ver, exp, sig] = value.split('.');
  if (!uid || !ver || !exp || !sig || Number(exp) < Date.now()) return null;
  if (sig !== (await sign(`session:${uid}.${ver}.${exp}`))) return null;
  return { uid: Number(uid), ver: Number(ver) };
}
