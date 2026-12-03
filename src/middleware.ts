import { NextResponse, type NextRequest } from 'next/server';
import { readSession, SESSION_COOKIE } from './lib/auth';

// /api/bridge checks the bridge key (n8n callbacks); /api/agent checks its own key; /api/files checks its own signature (n8n fetches images for publishing).
const PUBLIC = [/^\/login$/, /^\/setup$/, /^\/api\/login$/, /^\/api\/setup$/, /^\/api\/agent\//, /^\/api\/files\//, /^\/api\/bridge\//];

export async function middleware(req: NextRequest) {
  const p = req.nextUrl.pathname;
  if (PUBLIC.some((r) => r.test(p))) return NextResponse.next();
  if (await readSession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (p.startsWith('/api/')) return NextResponse.json({ error: 'Not logged in' }, { status: 401 });
  return NextResponse.redirect(new URL('/login', req.url));
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
