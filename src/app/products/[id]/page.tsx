'use client';
import { use, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMe } from '@/components/Shell';
import {
  api, Btn, Card, Input, Label, Loading, Select, Textarea, StatusBadge, Badge, toast, toastErr, useLoad, fmtBytes, ago, dur, Bar, cx,
} from '@/components/ui';

export default function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const me = useMe();
  const router = useRouter();
  const { data, reload, error, setData } = useLoad<any>(`/api/products/${id}`);
  const p = data?.product;
  const live = p && ['uploading', 'publishing', 'cleaned'].includes(p.status) || p?.desc_status === 'queued' || p?.desc_status === 'working';
  useEffect(() => { if (!live) return; const t = setInterval(reload, 5000); return () => clearInterval(t); }, [live, reload]);
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!p || !me) return <Loading />;
  const admin = me.user.role === 'admin';

  const act = async (body: any, msg?: string) => {
    try {
      const r = await api(`/api/products/${id}`, { method: 'POST', body });
      if (r.deleted) { router.push('/products'); return; }
      setData({ ...data, product: r.product });
      reload();
      if (msg) toast(msg);
    } catch (e) { toastErr(e); }
  };
  const save = async (fields: any, msg = 'Saved') => {
    try { const r = await api(`/api/products/${id}`, { method: 'PATCH', body: fields }); setData({ ...data, product: r.product }); reload(); toast(msg); }
    catch (e) { toastErr(e); }
  };

  return (
    <div>
      <div className="mb-5">
        <Link href="/products" className="text-sm text-zinc-500 hover:text-zinc-300">← Products</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight">{p.name}</h1>
          <StatusBadge s={p.status} />
          <span className="text-sm text-zinc-500">{p.category} · {p.type}{p.size_gb ? ` · ${p.size_gb} GB` : ''}</span>
        </div>
      </div>

      {p.status === 'blocked' && (
        <Card className="mb-4 border-red-900/60 bg-red-950/20 p-4">
          <div className="text-sm font-medium text-red-300">Blocked</div>
          <p className="mt-1 whitespace-pre-wrap text-sm text-red-200/90">{p.blocker}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn size="sm" onClick={() => act({ action: 'unblock' }, 'Unblocked')}>Fixed, continue</Btn>
            {(p.up_error || /upload/i.test(p.blocker)) && <Btn size="sm" onClick={() => act({ action: 'retry_upload' }, 'Upload queued again')}>Retry upload</Btn>}
          </div>
        </Card>
      )}
      {p.admin_note && !['published', 'cancelled'].includes(p.status) && (
        <Card className="mb-4 border-sky-900/60 bg-sky-950/20 p-4 text-sm"><span className="font-medium text-sky-300">Note from admin: </span><span className="whitespace-pre-wrap text-sky-100/90">{p.admin_note}</span>
          {admin && <button className="ml-2 text-xs text-sky-400 underline" onClick={() => save({ admin_note: '' }, 'Note cleared')}>clear</button>}</Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <NextStep p={p} admin={admin} act={act} />
          <Images p={p} reload={reload} act={act} />
          <Checks p={p} />
          {admin ? <AdminDetails p={p} save={save} act={act} cats={me.categories} /> : <VaDetails p={p} save={save} />}
        </div>
        <div className="space-y-4">
          <Info p={p} admin={admin} act={act} />
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-medium">Activity</h2>
            <div className="max-h-[28rem] space-y-2 overflow-y-auto">
              {data.events.map((e: any) => (
                <div key={e.id} className="text-sm"><span className="text-zinc-300">{e.text}</span><div className="text-xs text-zinc-600">{e.user} · {ago(e.created_at)}</div></div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function NextStep({ p, admin, act }: any) {
  const [blockOpen, setBlockOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [back, setBack] = useState({ note: '', to: 'uploaded' });
  const [sites, setSites] = useState(p.sites || 'both');
  const copy = () => { navigator.clipboard.writeText(p.local_path); toast('Folder path copied'); };
  const folder = (
    <div className="mt-2 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm">
      <code className="flex-1 truncate text-zinc-300">{p.local_path}</code><Btn size="sm" variant="ghost" onClick={copy}>Copy</Btn>
    </div>
  );
  let body: any = null;
  switch (p.status) {
    case 'requested':
      body = <><p className="text-sm text-zinc-400">Start by downloading the files{p.source_url ? '' : ' (no download link yet)'}. Save them into this folder on the PC:</p>{folder}
        <div className="mt-3 flex flex-wrap gap-2"><Btn variant="primary" onClick={() => act({ action: 'move', to: 'downloading' })}>Start downloading</Btn>
          <Btn onClick={() => act({ action: 'move', to: 'cleaning' })}>Already downloaded → cleaning</Btn></div></>;
      break;
    case 'downloading':
      body = <><p className="text-sm text-zinc-400">Download into this folder, then start cleaning:</p>{folder}
        <div className="mt-3"><Btn variant="primary" onClick={() => act({ action: 'move', to: 'cleaning' })}>Downloaded → start cleaning</Btn></div></>;
      break;
    case 'cleaning':
      body = <><p className="text-sm text-zinc-400">Remove watermarks and branding. When the folder below holds only the final, clean files (plus the thumbnail and proof image if you like), send it to Drive. The PC uploads it on its own, into the right category folder.</p>{folder}
        <p className="mt-2 text-xs text-zinc-500">Tip: an image named like the product becomes the thumbnail, and one with "proof" in its name becomes the proof image. Both are kept out of the Drive upload.</p>
        <div className="mt-3"><Btn variant="primary" onClick={() => act({ action: 'move', to: 'cleaned' }, 'Queued for upload')}>Cleaned → upload to Drive</Btn></div></>;
      break;
    case 'cleaned':
      body = <><p className="text-sm text-zinc-400">Queued. The PC agent picks it up within a minute.</p>
        <div className="mt-3"><Btn size="sm" onClick={() => act({ action: 'move', to: 'cleaning' })}>Back to cleaning</Btn></div></>;
      break;
    case 'uploading':
      body = <><div className="flex justify-between text-sm"><span>Uploading to Google Drive</span><span>{p.up_total ? `${Math.floor((p.up_bytes / p.up_total) * 100)}%` : 'starting…'}</span></div>
        <Bar v={p.up_total ? p.up_bytes / p.up_total : 0} />
        <p className="mt-1 text-xs text-zinc-500">{fmtBytes(p.up_bytes)} / {fmtBytes(p.up_total)} · {fmtBytes(p.up_speed)}/s · {dur(p.up_eta)} left · updated {ago(p.up_beat)}</p></>;
      break;
    case 'uploaded':
      body = <>{p.fix_pending
          ? <p className="text-sm text-sky-200/90">Sent back by the admin (see the note above). Fix it, then confirm.</p>
          : <p className="text-sm text-amber-200/90">Files are on Drive. Still missing: <b>{p.checks.filter((c: any) => !c.ok).map((c: any) => c.label.toLowerCase()).join(', ')}</b>. It moves to review by itself once everything is there.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {!!p.fix_pending && <Btn variant="primary" onClick={() => act({ action: 'fixed' }, 'Sent to review')}>Fixed → send to review</Btn>}
          <Btn size="sm" onClick={() => act({ action: 'move', to: 'cleaning' })}>Re-clean and upload again</Btn></div></>;
      break;
    case 'review':
      body = admin ? <>
        <p className="text-sm text-zinc-400">Everything is in place. Check the images and description below, then publish.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Select value={sites} onChange={(e: any) => setSites(e.target.value)} className="w-auto"><option value="both">memoja + Plotos</option><option value="memoja">memoja only</option><option value="plotos">Plotos only</option></Select>
          <Btn variant="primary" onClick={() => act({ action: 'approve', sites }, 'Publishing…')}>Approve and publish</Btn>
        </div>
        <div className="mt-4 rounded-lg border border-zinc-800 p-3">
          <Label>Send back to the VA</Label>
          <Textarea rows={2} placeholder="What needs fixing?" value={back.note} onChange={(e: any) => setBack({ ...back, note: e.target.value })} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Select value={back.to} onChange={(e: any) => setBack({ ...back, to: e.target.value })} className="w-auto"><option value="uploaded">Fix images or details</option><option value="cleaning">Clean the files again</option></Select>
            <Btn size="sm" variant="danger" onClick={() => act({ action: 'reject', ...back }, 'Sent back')}>Send back</Btn>
          </div>
        </div>
      </> : <p className="text-sm text-emerald-300/90">Done on your side. Waiting for the admin to approve.</p>;
      break;
    case 'publishing':
      body = <p className="text-sm text-violet-300">Publishing to {p.sites === 'both' || !p.sites ? 'memoja and Plotos' : p.sites}… this takes a minute or two.</p>;
      break;
    case 'published':
      body = <p className="text-sm text-emerald-300/90">Live. {admin && p.publish_note ? <span className="text-amber-300">Warnings: {p.publish_note}</span> : null}</p>;
      break;
    case 'cancelled':
      body = <p className="text-sm text-zinc-400">Cancelled.{admin && <> <button className="underline" onClick={() => act({ action: 'restore' })}>Restore</button></>}</p>;
      break;
    case 'blocked':
      body = <p className="text-sm text-zinc-400">Fix the problem above, then click "Fixed, continue".</p>;
      break;
  }
  const canBlock = !['published', 'cancelled', 'publishing', 'blocked'].includes(p.status);
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-medium">Next step</h2>
        {canBlock && <button className="text-xs text-zinc-500 hover:text-red-300" onClick={() => setBlockOpen(!blockOpen)}>Report a problem</button>}</div>
      {body}
      {blockOpen && (
        <div className="mt-4 rounded-lg border border-red-900/50 p-3">
          <Label>What's wrong? (password needed, watermark can't be removed, broken download…)</Label>
          <Input value={reason} onChange={(e: any) => setReason(e.target.value)} />
          <Btn size="sm" variant="danger" className="mt-2" onClick={() => { act({ action: 'block', reason }, 'Reported'); setBlockOpen(false); setReason(''); }}>Block with this reason</Btn>
        </div>
      )}
    </Card>
  );
}

function Images({ p, reload, act }: any) {
  return (
    <Card className="p-4">
      <h2 className="mb-3 text-sm font-medium">Images</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Drop p={p} kind="thumb" label="Product thumbnail" file={p.thumb_file} reload={reload} act={act} />
        <Drop p={p} kind="proof" label="Proof image" file={p.proof_file} reload={reload} act={act} />
      </div>
    </Card>
  );
}

function Drop({ p, kind, label, file, reload, act }: any) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = ['publishing', 'published', 'cancelled'].includes(p.status);
  const send = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    const fd = new FormData(); fd.append('kind', kind); fd.append('file', f);
    try { await api(`/api/products/${p.id}/image`, { method: 'POST', body: fd }); reload(); toast(`${label} uploaded`); }
    catch (e) { toastErr(e); }
    setBusy(false);
  };
  return (
    <div>
      <Label>{label}</Label>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!locked) send(e.dataTransfer.files[0]); }}
        onClick={() => !locked && ref.current?.click()}
        className={cx('grid aspect-video cursor-pointer place-items-center overflow-hidden rounded-lg border border-dashed text-sm text-zinc-500',
          over ? 'border-violet-500 bg-violet-500/10' : 'border-zinc-700 hover:border-zinc-500', locked && 'cursor-default')}>
        {busy ? 'Uploading…' : file ? <img src={`/api/files/${file}`} alt={label} className="h-full w-full object-contain" /> : 'Drop an image or click'}
      </div>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
      {file && !locked && <button className="mt-1 text-xs text-zinc-500 hover:text-red-300" onClick={() => act({ action: 'remove_image', kind })}>Remove</button>}
    </div>
  );
}

function Checks({ p }: any) {
  if (['published', 'cancelled'].includes(p.status)) return null;
  return (
    <Card className="p-4">
      <h2 className="mb-2 text-sm font-medium">Checklist before review</h2>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {p.checks.map((c: any) => <li key={c.key} className={cx('text-sm', c.ok ? 'text-emerald-300/90' : 'text-zinc-500')}>{c.ok ? '✓' : '○'} {c.label}</li>)}
      </ul>
    </Card>
  );
}

function VaDetails({ p, save }: any) {
  const [note, setNote] = useState(p.va_note || '');
  const [src, setSrc] = useState(p.source_url || '');
  return (
    <Card className="space-y-3 p-4">
      <h2 className="text-sm font-medium">Details</h2>
      {p.features_url && <div className="text-sm"><span className="text-zinc-500">Sales page: </span><a href={p.features_url} target="_blank" className="break-all text-violet-300 hover:underline">{p.features_url}</a></div>}
      <div><Label>Download link</Label><div className="flex gap-2"><Input value={src} onChange={(e: any) => setSrc(e.target.value)} />
        {src && <a href={src} target="_blank" className="rounded-lg border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800">Open</a>}</div></div>
      <div><Label>Your notes</Label><Textarea rows={3} value={note} onChange={(e: any) => setNote(e.target.value)} /></div>
      <Btn size="sm" onClick={() => save({ va_note: note, source_url: src })}>Save</Btn>
    </Card>
  );
}

function AdminDetails({ p, save, act, cats }: any) {
  const [f, setF] = useState<any>(() => pick(p));
  const [preview, setPreview] = useState(true);
  useEffect(() => { setF(pick(p)); }, [p.id, p.updated_at, p.description]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const dirty = Object.keys(f).some((k) => String(p[k] ?? '') !== String(f[k] ?? ''));
  const changed = () => Object.fromEntries(Object.keys(f).filter((k) => String(p[k] ?? '') !== String(f[k] ?? '')).map((k) => [k, f[k]]));
  return (
    <Card className="space-y-4 p-4">
      <div className="flex items-center justify-between"><h2 className="text-sm font-medium">Product details</h2>
        <Btn size="sm" variant="primary" disabled={!dirty} onClick={() => save(changed())}>Save changes</Btn></div>
      <div><Label>Name</Label><Input value={f.name} onChange={set('name')} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label>Sales page URL</Label><Input value={f.features_url} onChange={set('features_url')} /></div>
        <div><Label>Download link (VA)</Label><Input value={f.source_url} onChange={set('source_url')} /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2"><Label>Category</Label><Select value={f.category} onChange={set('category')}>{cats.map((c: any) => <option key={c.slug} value={c.slug}>{c.label}</option>)}</Select></div>
        <div><Label>Type</Label><Select value={f.type} onChange={set('type')}><option>Course</option><option>Product</option></Select></div>
        <div><Label>Publish to</Label><Select value={f.sites} onChange={set('sites')}><option value="both">Both</option><option value="memoja">memoja</option><option value="plotos">Plotos</option></Select></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><Label>Regular price</Label><Input value={f.price} onChange={set('price')} /></div>
        <div><Label>Sale price</Label><Input value={f.sale_price} onChange={set('sale_price')} /></div>
        <div><Label>Size (GB)</Label><Input value={f.size_gb} onChange={set('size_gb')} /></div>
      </div>
      <div><Label>SEO title</Label><Input value={f.meta_title} onChange={set('meta_title')} /></div>
      <div><Label>SEO description</Label><Textarea rows={2} value={f.meta_desc} onChange={set('meta_desc')} /></div>
      <div><Label>Internal link</Label><Input value={f.internal_link} onChange={set('internal_link')} /></div>
      <div>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <Label className="mb-0">Description {p.desc_status === 'queued' || p.desc_status === 'working' ? <Badge tone="violet">AI writing…</Badge> : p.desc_status === 'failed' ? <Badge tone="red">AI failed</Badge> : null}</Label>
          <div className="flex gap-2">
            <Btn size="sm" variant="ghost" onClick={() => setPreview(!preview)}>{preview ? 'Edit HTML' : 'Preview'}</Btn>
            <Btn size="sm" onClick={() => act({ action: 'describe' }, 'AI description requested')}>{p.description ? 'Rewrite with AI' : 'Write with AI'}</Btn>
          </div>
        </div>
        {p.desc_status === 'failed' && <p className="mb-2 text-xs text-red-300">{p.desc_error}</p>}
        {preview
          ? <div className="prose-sm max-h-[32rem] overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950 p-4 text-sm leading-relaxed text-zinc-300 [&_a]:text-violet-300 [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:my-2"
              dangerouslySetInnerHTML={{ __html: f.description || '<p style="color:#71717a">No description yet.</p>' }} />
          : <Textarea rows={16} className="font-mono text-xs" value={f.description} onChange={set('description')} />}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-zinc-800 pt-3">
        {!['published', 'cancelled'].includes(p.status) && <Btn size="sm" variant="ghost" onClick={() => act({ action: 'cancel' }, 'Cancelled')}>Cancel request</Btn>}
        {p.status !== 'published' && <Btn size="sm" variant="ghost" onClick={() => confirm('Mark as published without publishing? Use this only if it is already on the sites.') && act({ action: 'mark_published' })}>Mark as published</Btn>}
        <Btn size="sm" variant="danger" onClick={() => confirm(`Delete "${p.name}" from the dashboard? Nothing is removed from Drive or the sites.`) && act({ action: 'delete' })}>Delete</Btn>
      </div>
    </Card>
  );
}
const pick = (p: any) => Object.fromEntries(['name', 'features_url', 'source_url', 'category', 'type', 'sites', 'price', 'sale_price', 'size_gb', 'meta_title', 'meta_desc', 'internal_link', 'description'].map((k) => [k, p[k] ?? '']));

function Info({ p, admin, act }: any) {
  const L = ({ href, children }: any) => <a href={href} target="_blank" className="break-all text-violet-300 hover:underline">{children}</a>;
  return (
    <Card className="space-y-2 p-4 text-sm">
      <h2 className="text-sm font-medium">Links</h2>
      <div><span className="text-zinc-500">PC folder: </span><code className="break-all text-xs text-zinc-300">{p.local_path}</code></div>
      <div><span className="text-zinc-500">Google Drive: </span>{p.drive_url ? <L href={p.drive_url}>open folder</L> : <span className="text-zinc-600">not yet</span>}</div>
      {p.features_url && <div><span className="text-zinc-500">Sales page: </span><L href={p.features_url}>open</L></div>}
      {admin && <>
        <div><span className="text-zinc-500">memoja: </span>{p.memoja_url ? <L href={p.memoja_url}>{p.memoja_url.replace(/^https?:\/\//, '')}</L> : <span className="text-zinc-600">—</span>}</div>
        <div><span className="text-zinc-500">Plotos: </span>{p.plotos_url ? <L href={p.plotos_url}>{p.plotos_url.replace(/^https?:\/\//, '')}</L> : <span className="text-zinc-600">—</span>}</div>
        {p.status === 'published' && <Btn size="sm" className="mt-2" onClick={() => act({ action: 'move', to: 'uploaded' })}>Re-open (to publish again)</Btn>}
      </>}
    </Card>
  );
}
