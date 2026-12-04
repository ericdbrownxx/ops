'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMe } from '@/components/Shell';
import { targets, changeStatus, askReason, BULK, TARGET_LABEL } from '@/components/status';
import { Card, PageHeader, Input, Loading, Empty, StatusBadge, Btn, useLoad, ago, cx, api, toast, toastErr, STATUS_LABEL } from '@/components/ui';

const TABS: [string, string][] = [
  ['active', 'In progress'],
  ['requested', STATUS_LABEL.requested], ['cleaning', STATUS_LABEL.cleaning],
  ['cleaned,uploading', 'Uploads'], ['blocked', '🚩 ' + STATUS_LABEL.blocked], ['review', '✅ ' + STATUS_LABEL.review],
  ['publishing', STATUS_LABEL.publishing], ['published', STATUS_LABEL.published], ['cancelled', STATUS_LABEL.cancelled], ['', 'All'],
];
const ACTIVE = 'requested,cleaning,cleaned,uploading,blocked,review,publishing';

export default function Products() {
  const me = useMe();
  const [tab, setTab] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [qs, setQs] = useState('');
  useEffect(() => { setTab(new URLSearchParams(location.search).get('status') || 'active'); }, []);
  useEffect(() => { const t = setTimeout(() => setQs(text), 250); return () => clearTimeout(t); }, [text]);
  // A search looks through every product, whatever tab is open.
  const status = qs.trim() ? '' : tab === 'active' ? ACTIVE : tab || '';
  const [sel, setSel] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const { data, reload } = useLoad<any>(tab === null ? null : `/api/products?status=${status}&q=${encodeURIComponent(qs)}`, [status, qs]);
  useEffect(() => setSel([]), [status, qs]);
  const admin = me?.user.role === 'admin';
  const products: any[] = data?.products || [];
  const selected = products.filter((p) => sel.includes(p.id));
  const readySel = selected.filter((p) => p.status === 'review');

  // Any status from the dropdowns; flag / cancel ask for the reason once (also for several products).
  const move = async (ids: number[], to: string) => {
    if (!to || !ids.length) return;
    const list = products.filter((p) => ids.includes(p.id));
    let reason: string | undefined;
    if (to !== 'publishing') {
      const r = askReason(to, list.length === 1 ? `"${list[0].name}"` : `${list.length} products`);
      if (r === null) return;
      reason = r;
    } else reason = '';
    setBusy(true);
    let ok = 0; const errs: string[] = [];
    for (const p of list) {
      try { if (await changeStatus(p, to, reason ?? '')) ok++; }
      catch (e: any) { errs.push(`${p.name}: ${e.message}`); }
    }
    setBusy(false); setSel([]); reload();
    if (ok) toast(to === 'publishing' ? `${ok} queued for publishing` : `${ok} moved to ${STATUS_LABEL[to] || to}`);
    if (errs.length) toastErr(errs.slice(0, 3).join(' · ') + (errs.length > 3 ? ` (+${errs.length - 3} more)` : ''));
  };
  const publish = async (ids: number[]) => {
    if (!ids.length || !confirm(`Publish ${ids.length} product(s)? They go out one after another, each to the sites chosen on it.`)) return;
    setBusy(true);
    try {
      const r = await api('/api/products/bulk', { method: 'POST', body: { action: 'publish', ids } as any });
      toast(`${r.queued} queued for publishing`);
      if (r.skipped.length) toastErr(r.skipped.slice(0, 3).join(' · '));
    } catch (e) { toastErr(e); }
    setBusy(false); setSel([]); reload();
  };
  const all = products.length > 0 && sel.length === products.length;
  const pick = (k: string) => { setTab(k); history.replaceState(null, '', k === 'active' ? '/products' : `/products?status=${k}`); };
  const readyHere = products.filter((p) => p.status === 'review');

  return (
    <div>
      <PageHeader title="Products">
        <div className="w-64"><Input placeholder="Search name or category…" value={text} onChange={(e: any) => setText(e.target.value)} /></div>
      </PageHeader>
      <div className="mb-4 flex gap-1 overflow-x-auto pb-1">
        {TABS.map(([k, label]) => (
          <button key={k || 'all'} onClick={() => pick(k)}
            className={cx('whitespace-nowrap rounded-lg px-3 py-1.5 text-sm', tab === k && !qs ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900')}>
            {label}
          </button>
        ))}
      </div>
      {qs && <p className="-mt-2 mb-3 text-xs text-zinc-500">Searching all products</p>}

      {admin && tab === 'review' && !qs && readyHere.length > 0 && sel.length === 0 && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-900/60 bg-emerald-950/20 px-3 py-2 text-sm">
          <span className="text-emerald-200">{readyHere.length} product(s) passed every check.</span>
          <Btn size="sm" variant="primary" disabled={busy} onClick={() => publish(readyHere.map((p) => p.id))}>Publish all {readyHere.length}</Btn>
        </div>
      )}

      {sel.length > 0 && (
        <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm">
          <span>{sel.length} selected</span>
          <select disabled={busy} defaultValue="" onChange={(e) => { const v = e.target.value; e.target.value = ''; move(sel, v); }}
            className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1">
            <option value="" disabled>Move to…</option>
            {BULK(admin).map((t) => <option key={t} value={t}>{TARGET_LABEL[t]}</option>)}
          </select>
          {admin && readySel.length > 0 && <Btn size="sm" variant="primary" disabled={busy} onClick={() => publish(readySel.map((p) => p.id))}>Publish {readySel.length} ready</Btn>}
          <button onClick={() => setSel([])} className="text-zinc-400 hover:text-white">Clear</button>
          {busy && <span className="text-zinc-400">Working…</span>}
        </div>
      )}

      {!data ? <Loading /> : !products.length ? <Empty>Nothing here.</Empty> : (
        <Card className="overflow-visible">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-800 text-left text-xs text-zinc-500">
                <tr><th className="w-8 pl-4"><input type="checkbox" checked={all} onChange={() => setSel(all ? [] : products.map((p) => p.id))} /></th>
                  <th className="px-4 py-2.5 font-medium">Product</th><th className="px-4 py-2.5 font-medium">Category</th><th className="px-4 py-2.5 font-medium">Status</th>
                  {admin && <th className="px-4 py-2.5 font-medium">Price</th>}<th className="px-4 py-2.5 font-medium">Updated</th></tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {products.map((p) => (
                  <tr key={p.id} className={cx('hover:bg-zinc-900/60', sel.includes(p.id) && 'bg-zinc-900/80')}>
                    <td className="pl-4"><input type="checkbox" checked={sel.includes(p.id)} onChange={() => setSel((s) => s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id])} /></td>
                    <td className="max-w-md px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        {!!p.priority && <span title="Priority" className="shrink-0">🔥</span>}
                        <Link href={`/products/${p.id}`} className="truncate font-medium hover:underline">{p.name}</Link>
                        <NoteTip p={p} admin={admin} />
                      </div>
                      {p.status === 'blocked' && <div className={cx('truncate text-xs', p.flag_auto ? 'text-amber-300/80' : 'text-red-300/90')}>{p.flag_auto ? '' : '⚑ '}{p.blocker}</div>}
                      {p.status === 'review' && <div className="text-xs text-emerald-300/80">✓ All checks passed</div>}
                      {p.status === 'cancelled' && p.cancel_note && <div className="truncate text-xs text-zinc-500">✖ {p.cancel_note}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-400">{p.category} · {p.type}</td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge s={p.status} />
                        {targets(p, admin).length > 0 && (
                          <select disabled={busy} value="" onChange={(e) => move([p.id], e.target.value)} title="Change status"
                            className="w-6 cursor-pointer appearance-none rounded border border-zinc-800 bg-zinc-950 text-center text-xs text-zinc-400 hover:border-zinc-600">
                            <option value="">▾</option>
                            {targets(p, admin).map((t) => <option key={t} value={t}>{TARGET_LABEL[t]}</option>)}
                          </select>
                        )}
                      </div>
                    </td>
                    {admin && <td className="whitespace-nowrap px-4 py-2.5 text-zinc-400">{p.sale_price ? `$${p.sale_price}` : '—'}</td>}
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

// 💬 next to the name when the VA left a note or attachments; hover (or tap) shows it. Highlighted until the admin opens the product.
function NoteTip({ p, admin }: any) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const show = (e: any) => { const r = e.currentTarget.getBoundingClientRect(); setPos({ x: Math.min(r.left, window.innerWidth - 300), y: r.bottom + 6 }); };
  if (!String(p.va_note || '').trim() && !p.attachments) return null;
  const fresh = admin && p.note_unseen;
  return (
    <span className="shrink-0" onMouseEnter={show} onMouseLeave={() => setPos(null)} onClick={(e) => (pos ? setPos(null) : show(e))}>
      <span className={cx('cursor-pointer rounded px-1 text-xs', fresh ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50' : 'text-zinc-500')}>
        💬{p.attachments ? ` 📎${p.attachments}` : ''}{fresh ? ' new' : ''}
      </span>
      {pos && (
        <span style={{ left: pos.x, top: pos.y }} className="fixed z-50 block w-72 whitespace-pre-wrap rounded-lg border border-zinc-700 bg-zinc-900 p-3 text-xs text-zinc-200 shadow-xl">
          <span className="mb-1 block text-zinc-500">VA note</span>
          {p.va_note || <span className="text-zinc-500">No text.</span>}
          {!!p.attachments && <span className="mt-2 block text-zinc-500">📎 {p.attachments} attachment(s): open the product to see them</span>}
        </span>
      )}
    </span>
  );
}
