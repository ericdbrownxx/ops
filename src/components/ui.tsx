'use client';
import { useCallback, useEffect, useState } from 'react';

export const cx = (...a: any[]) => a.filter(Boolean).join(' ');

export function Card({ className = '', children, ...p }: any) {
  return <div className={cx('rounded-xl border border-zinc-800 bg-zinc-900/50', className)} {...p}>{children}</div>;
}

export function Btn({ variant = 'default', size = 'md', className = '', ...p }: any) {
  const v = {
    primary: 'bg-violet-500 hover:bg-violet-400 text-white border-transparent',
    default: 'border-zinc-700 hover:bg-zinc-800 text-zinc-100',
    danger: 'border-red-900/70 text-red-400 hover:bg-red-950/40',
    ghost: 'border-transparent hover:bg-zinc-800 text-zinc-300',
  }[variant];
  const s = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm';
  return (
    <button
      className={cx('inline-flex items-center justify-center gap-2 rounded-lg border font-medium transition disabled:pointer-events-none disabled:opacity-50', v, s, className)}
      {...p}
    />
  );
}

export const inputCls =
  'w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500 focus:outline-none';
export const Input = (p: any) => <input {...p} className={cx(inputCls, p.className)} />;
export const Select = (p: any) => <select {...p} className={cx(inputCls, p.className)} />;
export const Textarea = (p: any) => <textarea {...p} className={cx(inputCls, p.className)} />;

export const Label = ({ children, className = '' }: any) => (
  <label className={cx('mb-1.5 block text-xs font-medium text-zinc-400', className)}>{children}</label>
);

export function Badge({ tone = 'zinc', children }: any) {
  const t = {
    zinc: 'bg-zinc-800 text-zinc-300',
    green: 'bg-emerald-500/15 text-emerald-400',
    red: 'bg-red-500/15 text-red-400',
    amber: 'bg-amber-500/15 text-amber-400',
    violet: 'bg-violet-500/15 text-violet-300',
    blue: 'bg-sky-500/15 text-sky-400',
  }[tone];
  return <span className={cx('inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium', t)}>{children}</span>;
}

export const STATUS_TONE: Record<string, string> = {
  requested: 'zinc', downloading: 'blue', cleaning: 'blue', cleaned: 'violet', uploading: 'violet', uploaded: 'amber',
  review: 'green', publishing: 'violet', published: 'green', blocked: 'red', cancelled: 'zinc',
};
export const STATUS_LABEL: Record<string, string> = {
  requested: 'Requested', downloading: 'Downloading', cleaning: 'Cleaning', cleaned: 'Waiting to upload', uploading: 'Uploading',
  uploaded: 'Missing items', review: 'Ready for review', publishing: 'Publishing', published: 'Published', blocked: 'Blocked', cancelled: 'Cancelled',
};
export const StatusBadge = ({ s }: { s: string }) => <Badge tone={STATUS_TONE[s] || 'zinc'}>{STATUS_LABEL[s] || s}</Badge>;

export function fmtBytes(n?: number | null) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0, v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}
export function ago(ms?: number | null) {
  if (!ms) return 'never';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
export function dur(sec?: number | null) {
  if (sec == null || sec < 0) return '—';
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  return `${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min`;
}

export function PageHeader({ title, sub, children }: any) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-zinc-400">{sub}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export const Empty = ({ children }: any) => (
  <div className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-sm text-zinc-500">{children}</div>
);

export const Loading = () => <div className="p-10 text-center text-sm text-zinc-500">Loading…</div>;

export async function api(url: string, opts: any = {}) {
  const isForm = opts.body instanceof FormData;
  const r = await fetch(url, {
    ...opts,
    headers: isForm ? undefined : { 'Content-Type': 'application/json' },
    body: opts.body && !isForm && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body,
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.includes('/api/login')) location.href = '/login';
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}

export function useLoad<T = any>(url: string | null, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    if (!url) return Promise.resolve();
    return api(url).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(() => { reload(); }, [reload]);
  return { data, reload, error, setData };
}

export function toast(msg: string, tone: 'ok' | 'err' = 'ok') {
  window.dispatchEvent(new CustomEvent('toast', { detail: { msg, tone } }));
}
export const toastErr = (e: any) => toast(e?.message || String(e), 'err');

export function Toaster() {
  const [items, set] = useState<any[]>([]);
  useEffect(() => {
    const h = (e: any) => {
      const id = Math.random();
      set((x) => [...x, { ...e.detail, id }]);
      setTimeout(() => set((x) => x.filter((i) => i.id !== id)), 4500);
    };
    window.addEventListener('toast', h);
    return () => window.removeEventListener('toast', h);
  }, []);
  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm space-y-2">
      {items.map((i) => (
        <div key={i.id} className={cx('rounded-lg border px-4 py-3 text-sm shadow-xl', i.tone === 'err' ? 'border-red-900 bg-red-950 text-red-200' : 'border-zinc-700 bg-zinc-900 text-zinc-100')}>
          {i.msg}
        </div>
      ))}
    </div>
  );
}

export const fmtDate = (ms?: number | null) => (ms ? new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : '—');
export const num = (n: number) => (n ?? 0).toLocaleString();

export function Toggle({ checked, onChange, label }: any) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-zinc-300">
      <span className={cx('relative h-5 w-9 rounded-full transition', checked ? 'bg-violet-500' : 'bg-zinc-700')}>
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white transition', checked ? 'left-4.5' : 'left-0.5')} />
      </span>
      <input type="checkbox" className="sr-only" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export const Bar = ({ v }: { v: number }) => (
  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-800"><div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${Math.min(100, Math.max(0, v * 100))}%` }} /></div>
);
