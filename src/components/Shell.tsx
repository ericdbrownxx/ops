'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Toaster, cx, api } from './ui';

type Me = { user: { id: number; username: string; name: string; role: 'admin' | 'va' }; statuses: any[]; categories: { slug: string; label: string }[] };
const MeCtx = createContext<Me | null>(null);
export const useMe = () => useContext(MeCtx);

export default function Shell({ children }: { children: React.ReactNode }) {
  const p = usePathname();
  const [meData, setMe] = useState<Me | null>(null);
  const bare = p === '/login' || p === '/setup';
  const [unread, setUnread] = useState(0);
  useEffect(() => { if (!bare) api('/api/me').then(setMe).catch(() => {}); }, [bare]);
  // Unread chat messages: checked every 20 s; cleared when the chat page has loaded them.
  useEffect(() => {
    if (bare) return;
    const check = () => api('/api/chat/unread').then((r) => setUnread(r.unread)).catch(() => {});
    const read = () => setUnread(0);
    check();
    const t = setInterval(check, 20000);
    window.addEventListener('chat-read', read);
    return () => { clearInterval(t); window.removeEventListener('chat-read', read); };
  }, [bare]);
  if (bare) return <>{children}<Toaster /></>;
  const admin = meData?.user.role === 'admin';
  const NAV: [string, string][] = [
    ['/', 'Dashboard'],
    ['/products', 'Products'],
    ['/chat', 'Chat'],
    ...(admin ? ([['/products/new', 'Product Entry'], ['/settings', 'Settings']] as [string, string][]) : []),
  ];
  const active = (href: string) => (href === '/' ? p === '/' : href === '/products' ? p === '/products' || /^\/products\/\d/.test(p) : p.startsWith(href));
  const logout = async () => { await api('/api/login', { method: 'DELETE' }); location.href = '/login'; };

  return (
    <MeCtx.Provider value={meData}>
      <div className="min-h-screen md:flex">
        <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-zinc-800 p-4 md:flex">
          <div className="mb-6 flex items-center gap-2 px-2 pt-1">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-violet-500 text-sm font-bold">O</span>
            <span className="font-semibold">Ops</span>
          </div>
          <nav className="space-y-0.5">
            {NAV.map(([href, label]) => (
              <Link key={href} href={href} className={cx('flex items-center rounded-lg px-3 py-2 text-sm', active(href) ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100')}>
                {label}
                {href === '/chat' && unread > 0 && p !== '/chat' && <span className="ml-auto rounded-full bg-violet-500 px-1.5 text-xs text-white">{unread}</span>}
              </Link>
            ))}
          </nav>
          <div className="mt-auto border-t border-zinc-800 pt-3">
            {meData && <div className="px-3 pb-2 text-xs text-zinc-500">{meData.user.name || meData.user.username} · {admin ? 'Admin' : 'VA'}</div>}
            <button onClick={logout} className="w-full rounded-lg px-3 py-2 text-left text-sm text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200">Log out</button>
          </div>
        </aside>
        <nav className="sticky top-0 z-20 flex items-center gap-1 overflow-x-auto border-b border-zinc-800 bg-zinc-950/95 px-3 py-2 backdrop-blur md:hidden">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className={cx('whitespace-nowrap rounded-lg px-3 py-1.5 text-sm', active(href) ? 'bg-zinc-800 text-white' : 'text-zinc-400')}>
              {label}
              {href === '/chat' && unread > 0 && p !== '/chat' && <span className="ml-1 rounded-full bg-violet-500 px-1.5 text-xs text-white">{unread}</span>}
            </Link>
          ))}
          <button onClick={logout} className="ml-auto whitespace-nowrap px-2 text-sm text-zinc-500">Log out</button>
        </nav>
        <main className="min-w-0 flex-1 px-4 py-5 md:px-8 md:py-8">
          <div className="mx-auto max-w-7xl">{meData || bare ? children : null}</div>
        </main>
        <Toaster />
      </div>
    </MeCtx.Provider>
  );
}
