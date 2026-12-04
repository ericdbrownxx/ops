'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMe } from '@/components/Shell';
import { Card, PageHeader, Loading, Badge, StatusBadge, Btn, useLoad, fmtBytes, ago, dur, STATUS_LABEL, cx, Bar, api, toast, toastErr } from '@/components/ui';

const FLOW = ['requested', 'cleaning', 'cleaned', 'uploading', 'blocked', 'review', 'publishing', 'published'];

export default function Dashboard() {
  const me = useMe();
  const { data, reload } = useLoad<any>('/api/stats');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(reload, 15000); return () => clearInterval(t); }, [reload]);
  if (!data || !me) return <Loading />;
  const admin = me.user.role === 'admin';
  const agentOk = data.agent.seen && Date.now() - data.agent.seen < 5 * 60000;
  const publishAll = async () => {
    if (!confirm(`Publish all ${data.ready.length} products that are ready? Each goes to the sites chosen on it (usually memoja + Plotos), one after another.`)) return;
    setBusy(true);
    try {
      const r = await api('/api/products/bulk', { method: 'POST', body: { action: 'publish', ids: data.ready.map((p: any) => p.id) } as any });
      toast(`${r.queued} queued for publishing`);
      if (r.skipped.length) toastErr(r.skipped.slice(0, 3).join(' · '));
    } catch (e) { toastErr(e); }
    setBusy(false); reload();
  };

  return (
    <div>
      <PageHeader title={`Hi ${me.user.name || me.user.username}`} sub={`${data.published7} published in the last 7 days`}>
        {admin && <Link href="/products/new" className="rounded-lg bg-violet-500 px-3.5 py-2 text-sm font-medium hover:bg-violet-400">Product Entry</Link>}
      </PageHeader>

      {admin && !data.bridge.ok && (
        <Card className="mb-4 border-amber-800/60 bg-amber-950/20 p-4 text-sm text-amber-200">
          n8n isn't connected yet, so descriptions, Drive checks, publishing and Telegram alerts are off. <Link href="/settings" className="underline">Open Settings</Link>.
        </Card>
      )}

      {/* Pipeline */}
      <div className="mb-6 grid grid-cols-4 gap-2 lg:grid-cols-8">
        {FLOW.map((s) => (
          <Link key={s} href={`/products?status=${s}`}
            className={cx('rounded-xl border bg-zinc-900/50 p-3 hover:border-zinc-600',
              s === 'blocked' && data.counts[s] ? 'border-red-900/70' : s === 'review' && data.counts[s] ? 'border-emerald-900/70' : 'border-zinc-800')}>
            <div className="text-2xl font-semibold tabular-nums">{data.counts[s] || 0}</div>
            <div className="mt-1 text-xs text-zinc-400">{STATUS_LABEL[s]}</div>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {admin && (
          <Section title="✅ Ready to publish" count={data.ready.length} tone="green" empty="Nothing ready yet."
            extra={data.ready.length > 0 && <Btn size="sm" variant="primary" disabled={busy} onClick={publishAll}>Publish all {data.ready.length}</Btn>}>
            {data.publishing.length > 0 && (
              <p className="px-3 pb-2 text-xs text-violet-300">Publishing now: {data.publishing.length} ({data.publishing.filter((p: any) => !p.publish_started).length} waiting in line)</p>
            )}
            {data.ready.map((p: any) => (
              <Row key={p.id} p={p} right={<span className="shrink-0 text-xs text-zinc-500">${p.sale_price} · {p.sites === 'both' ? 'both sites' : p.sites}</span>} />
            ))}
          </Section>
        )}

        <Section title="🚩 Flagged" count={data.flagged.length} tone="red" empty="Nothing flagged.">
          {data.flagged.map((p: any) => (
            <Row key={p.id} p={p} sub={<span className={p.flag_auto ? 'text-amber-300/80' : 'text-red-300/90'}>{p.flag_auto ? '' : '⚑ '}{p.blocker}</span>} />
          ))}
        </Section>

        {admin && data.notes.length > 0 && (
          <Section title="💬 New notes from the VA" count={data.notes.length} tone="amber" empty="">
            {data.notes.map((p: any) => <Row key={p.id} p={p} sub={<span className="text-zinc-400">{p.va_note || 'attachment added'}</span>} right={<span className="shrink-0 text-xs text-zinc-500">{ago(p.note_at)}</span>} />)}
          </Section>
        )}

        <Section title="Uploads" count={data.uploading.length + (data.counts.cleaned || 0)} tone="violet"
          extra={<span className={cx('text-xs', agentOk ? 'text-emerald-400' : 'text-amber-400')}>
            PC agent: {data.agent.configured ? (agentOk ? 'online' : `last seen ${ago(data.agent.seen)}`) : 'not set up'}
          </span>}
          empty={data.counts.cleaned ? `${data.counts.cleaned} waiting for the PC agent.` : 'No uploads running.'}>
          {data.uploading.map((p: any) => (
            <Link key={p.id} href={`/products/${p.id}`} className="block rounded-lg px-3 py-2 hover:bg-zinc-800/60">
              <div className="flex justify-between gap-2 text-sm"><span className="truncate">{p.name}</span>
                <span className="shrink-0 text-xs text-zinc-400">{p.up_total ? `${Math.floor((p.up_bytes / p.up_total) * 100)}%` : 'starting…'}</span></div>
              <Bar v={p.up_total ? p.up_bytes / p.up_total : 0} />
              <div className="mt-1 text-xs text-zinc-500">{fmtBytes(p.up_bytes)} / {fmtBytes(p.up_total)} · {fmtBytes(p.up_speed)}/s · {dur(p.up_eta)} left</div>
            </Link>
          ))}
          {data.uploading.length > 0 && data.counts.cleaned > 0 && <p className="px-3 pt-2 text-xs text-zinc-500">+{data.counts.cleaned} waiting in the queue</p>}
        </Section>

        <Section title={admin ? "VA's queue" : 'Your queue'} count={data.todo.length} tone="blue" empty="Queue is empty.">
          {data.todo.map((p: any) => <Row key={p.id} p={p} right={<StatusBadge s={p.status} />} />)}
        </Section>

        <Section title="Recent activity" tone="zinc" empty="No activity yet.">
          {data.events.map((e: any) => (
            <div key={e.id} className="px-3 py-1.5 text-sm">
              {e.product_id ? <Link href={`/products/${e.product_id}`} className="text-zinc-200 hover:underline">{e.name || `#${e.product_id}`}</Link> : null}
              <span className="text-zinc-400"> {e.product_id ? '· ' : ''}{e.text}</span>
              <span className="text-xs text-zinc-600"> · {e.user} · {ago(e.created_at)}</span>
            </div>
          ))}
        </Section>
      </div>
    </div>
  );
}

function Section({ title, count, tone, extra, empty, children }: any) {
  const has = Array.isArray(children) ? children.flat().filter(Boolean).length > 0 : !!children;
  return (
    <Card className="p-3">
      <div className="mb-2 flex items-center justify-between gap-2 px-2">
        <h2 className="flex items-center gap-2 text-sm font-medium">{title}{count != null && <Badge tone={count ? tone : 'zinc'}>{count}</Badge>}</h2>
        {extra}
      </div>
      <div className="max-h-96 overflow-y-auto">{has ? children : <p className="px-3 py-2 text-sm text-zinc-500">{empty}</p>}</div>
    </Card>
  );
}

const Row = ({ p, sub, right }: any) => (
  <Link href={`/products/${p.id}`} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 hover:bg-zinc-800/60">
    <div className="min-w-0"><div className="truncate text-sm">{p.priority ? <span title="Priority">🔥 </span> : null}{p.name}</div>{sub && <div className="truncate text-xs">{sub}</div>}</div>
    {right}
  </Link>
);
