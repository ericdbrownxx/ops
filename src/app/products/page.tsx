'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMe } from '@/components/Shell';
import { Card, PageHeader, Input, Loading, Empty, StatusBadge, useLoad, ago, cx, STATUS_LABEL } from '@/components/ui';

const TABS: [string, string][] = [
  ['active', 'In progress'],
  ['requested', STATUS_LABEL.requested], ['downloading', STATUS_LABEL.downloading], ['cleaning', STATUS_LABEL.cleaning],
  ['cleaned,uploading', 'Uploads'], ['uploaded', STATUS_LABEL.uploaded], ['review', STATUS_LABEL.review],
  ['blocked', STATUS_LABEL.blocked], ['published', STATUS_LABEL.published], ['cancelled', STATUS_LABEL.cancelled], ['', 'All'],
];
const ACTIVE = 'requested,downloading,cleaning,cleaned,uploading,uploaded,review,publishing,blocked';

export default function Products() {
  const me = useMe();
  const [tab, setTab] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [qs, setQs] = useState('');
  useEffect(() => {
    const s = new URLSearchParams(location.search).get('status');
    setTab(s ? (TABS.some(([k]) => k === s) ? s : s) : 'active');
  }, []);
  useEffect(() => { const t = setTimeout(() => setQs(text), 250); return () => clearTimeout(t); }, [text]);
  const status = tab === 'active' ? ACTIVE : tab || '';
  const { data } = useLoad<any>(tab === null ? null : `/api/products?status=${status}&q=${encodeURIComponent(qs)}`, [status, qs]);
  const pick = (k: string) => { setTab(k); history.replaceState(null, '', k === 'active' ? '/products' : `/products?status=${k}`); };

  return (
    <div>
      <PageHeader title="Products">
        <div className="w-64"><Input placeholder="Search name or category…" value={text} onChange={(e: any) => setText(e.target.value)} /></div>
      </PageHeader>
      <div className="mb-4 flex gap-1 overflow-x-auto pb-1">
        {TABS.map(([k, label]) => (
          <button key={k || 'all'} onClick={() => pick(k)}
            className={cx('whitespace-nowrap rounded-lg px-3 py-1.5 text-sm', tab === k ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900')}>
            {label}
          </button>
        ))}
      </div>
      {!data ? <Loading /> : !data.products.length ? <Empty>Nothing here.</Empty> : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-800 text-left text-xs text-zinc-500">
                <tr><th className="px-4 py-2.5 font-medium">Product</th><th className="px-4 py-2.5 font-medium">Category</th><th className="px-4 py-2.5 font-medium">Status</th>
                  {me?.user.role === 'admin' && <th className="px-4 py-2.5 font-medium">Price</th>}<th className="px-4 py-2.5 font-medium">Updated</th></tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {data.products.map((p: any) => (
                  <tr key={p.id} className="hover:bg-zinc-900/60">
                    <td className="max-w-md px-4 py-2.5">
                      <Link href={`/products/${p.id}`} className="block truncate font-medium hover:underline">{p.name}</Link>
                      {p.status === 'blocked' && <div className="truncate text-xs text-red-300/80">{p.blocker}</div>}
                      {p.status === 'uploaded' && <div className="truncate text-xs text-amber-300/80">Needs: {p.checks.filter((c: any) => !c.ok).map((c: any) => c.label.toLowerCase()).join(', ')}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-400">{p.category} · {p.type}</td>
                    <td className="px-4 py-2.5"><StatusBadge s={p.status} /></td>
                    {me?.user.role === 'admin' && <td className="whitespace-nowrap px-4 py-2.5 text-zinc-400">{p.sale_price ? `$${p.sale_price}` : '—'}</td>}
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-500">{ago(p.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
