'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useMe } from '@/components/Shell';
import { Card, PageHeader, Loading, Badge, StatusBadge, useLoad, fmtBytes, ago, dur, STATUS_LABEL, cx, Bar } from '@/components/ui';

const FLOW = ['requested', 'downloading', 'cleaning', 'cleaned', 'uploading', 'uploaded', 'review', 'publishing', 'published'];

export default function Dashboard() {
  const me = useMe();
  const { data, reload } = useLoad<any>('/api/stats');
  useEffect(() => { const t = setInterval(reload, 15000); return () => clearInterval(t); }, [reload]);
  if (!data || !me) return <Loading />;
  const admin = me.user.role === 'admin';
  const agentOk = data.agent.seen && Date.now() - data.agent.seen < 5 * 60000;

  return (
    <div>
      <PageHeader title={`Hi ${me.user.name || me.user.username}`} sub={`${data.published7} published in the last 7 days`}>
        {admin && <Link href="/products/new" className="rounded-lg bg-violet-500 px-3.5 py-2 text-sm font-medium hover:bg-violet-400">New request</Link>}
      </PageHeader>

      {admin && !data.bridge.ok && (
        <Card className="mb-4 border-amber-800/60 bg-amber-950/20 p-4 text-sm text-amber-200">
          n8n isn't connected yet, so descriptions, Drive checks, publishing and Telegram alerts are off. <Link href="/settings" className="underline">Open Settings</Link>.
        </Card>
      )}

      {/* Pipeline */}
      <div className="mb-6 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
        {FLOW.map((s) => (
          <Link key={s} href={`/products?status=${s}`} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 hover:border-zinc-600">
            <div className="text-2xl font-semibold tabular-nums">{data.counts[s] || 0}</div>
            <div className="mt-1 text-xs text-zinc-400">{STATUS_LABEL[s]}</div>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {admin && (
          <Section title="Ready for your review" count={data.review.length} tone="green" empty="Nothing waiting for approval.">
            {data.review.map((p: any) => (
              <Row key={p.id} p={p} right={<span className="text-xs text-zinc-500">${p.sale_price} · {ago(p.updated_at)}</span>} />
            ))}
          </Section>
        )}

        <Section title="Blocked" count={data.blocked.length} tone="red" empty="Nothing blocked.">
          {data.blocked.map((p: any) => (
            <Row key={p.id} p={p} sub={<span className="text-red-300/80">{p.blocker}</span>} />
          ))}
        </Section>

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

        <Section title="Missing items before review" count={data.missing.length} tone="amber" empty="Nothing missing.">
          {data.missing.map((p: any) => (
            <Row key={p.id} p={p} sub={<span className="text-amber-300/80">Needs: {p.needs.join(', ')}</span>} />
          ))}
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
    <div className="min-w-0"><div className="truncate text-sm">{p.name}</div>{sub && <div className="truncate text-xs">{sub}</div>}</div>
    {right}
  </Link>
);
