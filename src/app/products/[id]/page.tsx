'use client';
import { use, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMe } from '@/components/Shell';
import { targets, changeStatus, TARGET_LABEL } from '@/components/status';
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
          <h1 className="text-xl font-semibold tracking-tight">{p.priority ? '🔥 ' : ''}{p.name}</h1>
          <StatusBadge s={p.status} />
          <span className="text-sm text-zinc-500">{p.category} · {p.type}{p.size_gb ? ` · ${p.size_gb} GB` : ''}</span>
          {admin && <button onClick={() => act({ action: 'priority', on: !p.priority }, p.priority ? 'Priority removed' : 'Marked as priority')}
            className={cx('rounded-md border px-2 py-0.5 text-xs', p.priority ? 'border-orange-500/60 bg-orange-500/10 text-orange-300' : 'border-zinc-700 text-zinc-400 hover:text-zinc-200')}>
            {p.priority ? '🔥 Priority' : 'Mark as priority'}</button>}
        </div>
      </div>

      {p.status === 'blocked' && (
        <Card className={cx('mb-4 p-4', p.flag_auto ? 'border-amber-900/60 bg-amber-950/20' : 'border-red-900/60 bg-red-950/20')}>
          <div className={cx('text-sm font-medium', p.flag_auto ? 'text-amber-300' : 'text-red-300')}>🚩 Flagged{p.flag_auto ? ': something is missing' : ''}</div>
          <p className={cx('mt-1 whitespace-pre-wrap text-sm', p.flag_auto ? 'text-amber-100/90' : 'text-red-200/90')}>{p.blocker}</p>
          <p className="mt-1 text-xs text-zinc-500">{p.flag_auto ? 'Clears by itself once the missing items are added.' : 'Fix it, then click Resolve.'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {!p.flag_auto && <Btn size="sm" variant="primary" onClick={() => act({ action: 'unblock' }, 'Resolved')}>Resolve</Btn>}
            {!!p.drive_folder_id && <Btn size="sm" onClick={() => act({ action: 'recheck' }, 'Checked again')}>Check again</Btn>}
            {(p.up_error || /upload|folder not found/i.test(p.blocker)) && <Btn size="sm" onClick={() => act({ action: 'retry_upload' }, 'Upload queued again')}>Retry upload</Btn>}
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
          <StatusPanel p={p} admin={admin} act={act} reload={reload} />
          <Notes p={p} admin={admin} save={save} attachments={data.attachments || []} reload={reload} />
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
  const [back, setBack] = useState({ note: '', to: 'flag' });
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
      body = <><p className="text-sm text-zinc-400">Download the files{p.source_url ? '' : ' (no download link yet)'} and start cleaning.</p>
        <div className="mt-3"><Btn variant="primary" onClick={() => act({ action: 'move', to: 'cleaning' })}>Start cleaning</Btn></div></>;
      break;
    case 'cleaning':
      body = <><p className="text-sm text-zinc-400">Remove watermarks and branding. Create this folder on the PC and put the final files in it, with the thumbnail and the proof image:</p>{folder}
        <p className="mt-2 text-xs text-zinc-500">An image named like the product (or "thumbnail") becomes the thumbnail, one with "proof" in its name becomes the proof image. Both are kept out of the Drive upload.</p>
        <p className="mt-1 text-xs text-amber-300/80">Only click this once everything has finished copying: the upload starts right away.</p>
        <div className="mt-3"><Btn variant="primary" onClick={() => act({ action: 'move', to: 'cleaned' }, 'Ready to upload: the PC starts within a minute')}>Ready to upload</Btn></div></>;
      break;
    case 'cleaned':
      body = <p className="text-sm text-zinc-400">Ready to upload. The PC agent starts uploading it to Google Drive within a minute.</p>;
      break;
    case 'uploading':
      body = <><div className="flex justify-between text-sm"><span>Uploading to Google Drive</span><span>{p.up_total ? `${Math.floor((p.up_bytes / p.up_total) * 100)}%` : 'starting…'}</span></div>
        <Bar v={p.up_total ? p.up_bytes / p.up_total : 0} />
        <p className="mt-1 text-xs text-zinc-500">{fmtBytes(p.up_bytes)} / {fmtBytes(p.up_total)} · {fmtBytes(p.up_speed)}/s · {dur(p.up_eta)} left · updated {ago(p.up_beat)}</p></>;
      break;
    case 'review':
      body = admin ? <>
        <p className="text-sm text-emerald-300/90">✓ Every check passed. Look over the images and description below, then publish (or publish it in bulk from the Products list).</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Select value={sites} onChange={(e: any) => setSites(e.target.value)} className="w-auto"><option value="both">memoja + Plotos</option><option value="memoja">memoja only</option><option value="plotos">Plotos only</option></Select>
          <Btn variant="primary" onClick={() => act({ action: 'approve', sites }, 'Publishing…')}>Publish</Btn>
        </div>
        <div className="mt-4 rounded-lg border border-zinc-800 p-3">
          <Label>Send back to the VA</Label>
          <Textarea rows={2} placeholder="What needs fixing?" value={back.note} onChange={(e: any) => setBack({ ...back, note: e.target.value })} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Select value={back.to} onChange={(e: any) => setBack({ ...back, to: e.target.value })} className="w-auto"><option value="flag">Flag: fix images or details</option><option value="cleaning">Clean the files again</option></Select>
            <Btn size="sm" variant="danger" onClick={() => act({ action: 'reject', ...back }, 'Sent back')}>Send back</Btn>
          </div>
        </div>
      </> : <p className="text-sm text-emerald-300/90">Done on your side. Waiting for the admin to publish.</p>;
      break;
    case 'publishing':
      body = <p className="text-sm text-violet-300">{p.publish_started ? `Publishing to ${p.sites === 'both' || !p.sites ? 'memoja and Plotos' : p.sites}… this takes a minute or two.` : 'Waiting in the publish queue.'}</p>;
      break;
    case 'published':
      body = <p className="text-sm text-emerald-300/90">Live. {admin && p.publish_note ? <span className="text-amber-300">Warnings: {p.publish_note}</span> : null}</p>;
      break;
    case 'cancelled':
      body = <><p className="text-sm text-zinc-400">Cancelled.{admin && <> <button className="underline" onClick={() => act({ action: 'restore' })}>Restore</button></>}</p>
        {p.cancel_note && <p className="mt-2 whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300"><span className="text-zinc-500">Why: </span>{p.cancel_note}</p>}</>;
      break;
    case 'blocked':
      body = <p className="text-sm text-zinc-400">See the flag above.</p>;
      break;
  }
  return (
    <Card className="p-4">
      <h2 className="mb-2 text-sm font-medium">Next step</h2>
      {body}
    </Card>
  );
}

// Sidebar: change the status by hand (any status the role may set), or flag it with a reason.
function StatusPanel({ p, admin, act, reload }: any) {
  const [flag, setFlag] = useState(false);
  const [reason, setReason] = useState('');
  const opts = targets(p, admin).filter((t) => t !== 'blocked');
  const canFlag = targets(p, admin).includes('blocked');
  if (!opts.length && !canFlag) return null;
  const pick = async (to: string) => {
    try { if (await changeStatus(p, to)) { toast(to === 'publishing' ? 'Publishing…' : `Moved to ${TARGET_LABEL[to].replace(/[…🚩✖🚀]/gu, '').trim()}`); reload(); } }
    catch (e) { toastErr(e); }
  };
  return (
    <Card className="space-y-3 p-4">
      <h2 className="text-sm font-medium">Status</h2>
      <div className="flex items-center gap-2"><StatusBadge s={p.status} /></div>
      {opts.length > 0 && (
        <Select value="" onChange={(e: any) => e.target.value && pick(e.target.value)}>
          <option value="">Change status to…</option>
          {opts.map((m) => <option key={m} value={m}>{TARGET_LABEL[m]}</option>)}
        </Select>
      )}
      {canFlag && (flag ? (
        <div className="rounded-lg border border-red-900/50 p-3">
          <Label>What needs checking?</Label>
          <Textarea rows={3} autoFocus value={reason} onChange={(e: any) => setReason(e.target.value)} placeholder="Password needed, watermark can't be removed, files missing…" />
          <div className="mt-2 flex gap-2">
            <Btn size="sm" variant="danger" onClick={() => { act({ action: 'block', reason }, 'Flagged'); setFlag(false); setReason(''); }}>🚩 Flag</Btn>
            <Btn size="sm" variant="ghost" onClick={() => setFlag(false)}>Cancel</Btn>
          </div>
          <p className="mt-2 text-xs text-zinc-500">You can attach screenshots or a video in Notes below.</p>
        </div>
      ) : <Btn size="sm" variant="danger" onClick={() => setFlag(true)}>🚩 Flag for review</Btn>)}
    </Card>
  );
}

// VA notes + reference pictures / videos.
function Notes({ p, admin, save, attachments, reload }: any) {
  const me = useMe();
  const [note, setNote] = useState(p.va_note || '');
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState<any>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { setNote(p.va_note || ''); }, [p.va_note]);
  const upload = async (files?: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const fd = new FormData(); for (const f of Array.from(files)) fd.append('file', f);
    try { await api(`/api/products/${p.id}/attachments`, { method: 'POST', body: fd }); toast('Attached'); reload(); }
    catch (e) { toastErr(e); }
    setBusy(false);
  };
  const remove = async (a: any) => {
    if (!confirm(`Remove ${a.name}?`)) return;
    try { await api(`/api/products/${p.id}/attachments?aid=${a.id}`, { method: 'DELETE' }); reload(); } catch (e) { toastErr(e); }
  };
  return (
    <Card className="space-y-3 p-4">
      <h2 className="text-sm font-medium">{admin ? "VA's notes" : 'Your notes'}</h2>
      <Textarea rows={4} value={note} onChange={(e: any) => setNote(e.target.value)} placeholder={admin ? 'No note from the VA.' : 'Anything the admin should know…'} />
      {note !== (p.va_note || '') && <Btn size="sm" onClick={() => save({ va_note: note }, 'Note saved')}>Save note</Btn>}
      <div
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}
        onClick={() => !busy && ref.current?.click()}
        className="cursor-pointer rounded-lg border border-dashed border-zinc-700 px-3 py-3 text-center text-xs text-zinc-500 hover:border-zinc-500">
        {busy ? 'Uploading…' : '📎 Drop pictures or videos here, or click (up to 300 MB each)'}
      </div>
      <input ref={ref} type="file" multiple accept="image/*,video/*" className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
      {attachments.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {attachments.map((a: any) => (
            <div key={a.id} className="group relative">
              <button onClick={() => setBig(a)} className="block aspect-square w-full overflow-hidden rounded-md border border-zinc-800 bg-zinc-950" title={`${a.name} · ${a.user} · ${ago(a.created_at)}`}>
                {a.mime.startsWith('video/')
                  ? <div className="grid h-full place-items-center text-2xl text-zinc-400">▶</div>
                  : <img src={`/api/files/${a.file}`} alt={a.name} className="h-full w-full object-cover" />}
              </button>
              {(admin || a.user === me?.user.username) && <button onClick={() => remove(a)} className="absolute right-1 top-1 hidden rounded bg-black/70 px-1 text-xs text-red-300 group-hover:block">✕</button>}
            </div>
          ))}
        </div>
      )}
      {big && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" onClick={() => setBig(null)}>
          <div className="max-h-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            {big.mime.startsWith('video/')
              ? <video src={`/api/files/${big.file}`} controls autoPlay className="max-h-[80vh] max-w-full rounded-lg" />
              : <img src={`/api/files/${big.file}`} alt={big.name} className="max-h-[80vh] max-w-full rounded-lg" />}
            <div className="mt-2 flex justify-between text-xs text-zinc-400"><span>{big.name} · {big.user} · {ago(big.created_at)}</span>
              <a href={`/api/files/${big.file}`} target="_blank" className="underline">Open full size</a></div>
          </div>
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
        <Proofs p={p} reload={reload} act={act} />
      </div>
    </Card>
  );
}

const upload = async (p: any, kind: string, files: File[], label: string, reload: any, setBusy: any) => {
  if (!files.length) return;
  setBusy(true);
  const fd = new FormData(); fd.append('kind', kind); files.forEach((f) => fd.append('file', f));
  try { await api(`/api/products/${p.id}/image`, { method: 'POST', body: fd }); reload(); toast(files.length > 1 ? `${files.length} ${label.toLowerCase()}s uploaded` : `${label} uploaded`); }
  catch (e) { toastErr(e); }
  setBusy(false);
};

function Drop({ p, kind, label, file, reload, act }: any) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = ['publishing', 'published', 'cancelled'].includes(p.status);
  const send = (f?: File | null) => f && upload(p, kind, [f], label, reload, setBusy);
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
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => { send(e.target.files?.[0]); e.target.value = ''; }} />
      {file && !locked && <button className="mt-1 text-xs text-zinc-500 hover:text-red-300" onClick={() => act({ action: 'remove_image', kind })}>Remove</button>}
    </div>
  );
}

// Main proof + any extra proofs. All of them go to the top of the product description on the sites.
function Proofs({ p, reload, act }: any) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = ['publishing', 'published', 'cancelled'].includes(p.status);
  let extra: string[] = [];
  try { extra = JSON.parse(p.proof_extra || '[]'); } catch {}
  const all = [p.proof_file, ...extra].filter(Boolean);
  const send = (fl: FileList | null) => fl && upload(p, 'proof', Array.from(fl), 'Proof image', reload, setBusy);
  const zone = (big: boolean) => (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!locked) send(e.dataTransfer.files); }}
      onClick={() => !locked && ref.current?.click()}
      className={cx('grid cursor-pointer place-items-center rounded-lg border border-dashed text-center text-sm text-zinc-500',
        big ? 'aspect-video' : 'aspect-square text-xs', over ? 'border-violet-500 bg-violet-500/10' : 'border-zinc-700 hover:border-zinc-500', locked && 'hidden')}>
      {busy ? 'Uploading…' : big ? 'Drop proof images or click (several allowed)' : '+ Add'}
    </div>
  );
  return (
    <div>
      <Label>Proof images {all.length > 1 && <span className="text-zinc-500">({all.length})</span>}</Label>
      {!all.length ? zone(true) : (
        <div className="grid grid-cols-3 gap-2">
          {all.map((f, i) => (
            <div key={f} className="group relative">
              <a href={`/api/files/${f}`} target="_blank" className="block aspect-square overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                <img src={`/api/files/${f}`} alt={`Proof ${i + 1}`} className="h-full w-full object-contain" />
              </a>
              <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[10px] text-zinc-300">{i === 0 ? 'Main' : i + 1}</span>
              {!locked && <button onClick={() => act({ action: 'remove_image', kind: 'proof', file: f })} title="Remove"
                className="absolute right-1 top-1 hidden rounded bg-black/70 px-1 text-xs text-red-300 group-hover:block">✕</button>}
            </div>
          ))}
          {zone(false)}
        </div>
      )}
      <input ref={ref} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { send(e.target.files); e.target.value = ''; }} />
    </div>
  );
}

function Checks({ p }: any) {
  if (['published', 'cancelled'].includes(p.status)) return null;
  return (
    <Card className="p-4">
      <h2 className="mb-2 text-sm font-medium">Checklist before publishing</h2>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {p.checks.map((c: any) => <li key={c.key} className={cx('text-sm', c.ok ? 'text-emerald-300/90' : 'text-zinc-500')}>{c.ok ? '✓' : '○'} {c.label}</li>)}
      </ul>
    </Card>
  );
}

function VaDetails({ p, save }: any) {
  const [src, setSrc] = useState(p.source_url || '');
  return (
    <Card className="space-y-3 p-4">
      <h2 className="text-sm font-medium">Details</h2>
      {p.features_url && <div className="text-sm"><span className="text-zinc-500">Sales page: </span><a href={p.features_url} target="_blank" className="break-all text-violet-300 hover:underline">{p.features_url}</a></div>}
      <div><Label>Download link</Label><div className="flex gap-2"><Input value={src} onChange={(e: any) => setSrc(e.target.value)} />
        {src && <a href={src} target="_blank" className="rounded-lg border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800">Open</a>}</div></div>
      <Btn size="sm" onClick={() => save({ source_url: src })}>Save</Btn>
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
        {p.status === 'published' && <Btn size="sm" className="mt-2" onClick={() => act({ action: 'reopen' })}>Re-open (to publish again)</Btn>}
      </>}
    </Card>
  );
}
