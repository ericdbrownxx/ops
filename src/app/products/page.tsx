'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMe } from '@/components/Shell';
import { Card, PageHeader, Input, Loading, Empty, StatusBadge, useLoad, ago, cx, api, toast, toastErr, STATUS_LABEL } from '@/components/ui';

const TABS: [string, string][] = [
  ['active', 'In progress'],
  ['requested', STATUS_LABEL.requested], ['downloading', STATUS_LABEL.downloading], ['cleaning', STATUS_LABEL.cleaning],
  ['cleaned,uploading', 'Uploads'], ['uploaded', STATUS_LABEL.uploaded], ['review', STATUS_LABEL.review],
  ['blocked', STATUS_LABEL.blocked], ['published', STATUS_LABEL.published], ['cancelled', STATUS_LABEL.cancelled], ['', 'All'],
];
// Statuses that can be set from the list (the server checks each move; review/publish stay on the product page).
const TARGETS: Record<string, string[]> = {
  admin: ['requested', 'downloading', 'cleaning', 'cleaned', 'uploaded'],
  va: ['requested', 'downloading', 'cleaning', 'cleaned'],
};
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
  // A search looks through every product, whatever tab is open.
  const status = qs.trim() ? '' : tab === 'active' ? ACTIVE : tab || '';
  const [sel, setSel] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const { data, reload } = useLoad<any>(tab === null ? null : `/api/products?status=${status}&q=${encodeURIComponent(qs)}`, [status, qs]);
  useEffect(() => setSel([]), [status, qs]);
  const targets = TARGETS[me?.user.role === 'admin' ? 'admin' : 'va'];
  const move = async (ids: number[], to: string) => {
    if (!to || !ids.length) return;
    setBusy(true);
    let ok = 0; const errs: string[] = [];
    for (const id of ids) {
      try { await api(`/api/products/${id}`, { method: 'POST', body: { action: 'move', to } as any }); ok++; }
      catch (e: any) { errs.push(`${data?.products.find((p: any) => p.id === id)?.name || id}: ${e.message}`); }
    }
    setBusy(false); setSel([]); reload();
    if (ok) toast(`${ok} moved to ${STATUS_LABEL[to] || to}`);
    if (errs.length) toastErr(errs.slice(0, 3).join(' · ') + (errs.length > 3 ? ` (+${errs.length - 3} more)` : ''));
  };
  const all = data?.products?.length && sel.length === data.products.length;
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
      {sel.length > 0 && (
        <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm">
          <span>{sel.length} selected</span>
          <select disabled={busy} defaultValue="" onChange={(e) => { const v = e.target.value; e.target.value = ''; move(sel, v); }}
            className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1">
            <option value="" disabled>Move to…</option>
            {targets.map((t) => <option key={t} value={t}>{STATUS_LABEL[t]}</option>)}
          </select>
          <button onClick={() => setSel([])} className="text-zinc-400 hover:text-white">Clear</button>
          {busy && <span className="text-zinc-400">Working…</span>}
        </div>
      )}
      {!data ? <Loading /> : !data.products.length ? <Empty>Nothing here.</Empty> : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-800 text-left text-xs text-zinc-500">
                <tr><th className="w-8 pl-4"><input type="checkbox" checked={!!all} onChange={() => setSel(all ? [] : data.products.map((p: any) => p.id))} /></th>
                  <th className="px-4 py-2.5 font-medium">Product</th><th className="px-4 py-2.5 font-medium">Category</th><th className="px-4 py-2.5 font-medium">Status</th>
                  {me?.user.role === 'admin' && <th className="px-4 py-2.5 font-medium">Price</th>}<th className="px-4 py-2.5 font-medium">Updated</th></tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {data.products.map((p: any) => (
                  <tr key={p.id} className={cx('hover:bg-zinc-900/60', sel.includes(p.id) && 'bg-zinc-900/80')}>
                    <td className="pl-4"><input type="checkbox" checked={sel.includes(p.id)} onChange={() => setSel((s) => s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id])} /></td>
                    <td className="max-w-md px-4 py-2.5">
                      <Link href={`/products/${p.id}`} className="block truncate font-medium hover:underline">{p.name}</Link>
                      {p.status === 'blocked' && <div className="truncate text-xs text-red-300/80">{p.blocker}</div>}
                      {p.status === 'uploaded' && <div className="truncate text-xs text-amber-300/80">Needs: {p.checks.filter((c: any) => !c.ok).map((c: any) => c.label.toLowerCase()).join(', ')}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-400">{p.category} · {p.type}</td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge s={p.status} />
                        <select disabled={busy} value="" onChange={(e) => move([p.id], e.target.value)} title="Change status"
                          className="w-6 cursor-pointer appearance-none rounded border border-zinc-800 bg-zinc-950 text-center text-xs text-zinc-400 hover:border-zinc-600">
                          <option value="">▾</option>
                          {targets.filter((t) => t !== p.status).map((t) => <option key={t} value={t}>{STATUS_LABEL[t]}</option>)}
                        </select>
                      </div>
                    </td>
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
