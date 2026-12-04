'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMe } from '@/components/Shell';
import { api, Btn, Card, Input, Label, PageHeader, Select, Textarea, toastErr } from '@/components/ui';

// Replaces the n8n "Product Entry" form.
export default function ProductEntry() {
  const me = useMe();
  const router = useRouter();
  const [f, setF] = useState<any>({ name: '', features_url: '', source_url: '', category: '', type: 'Course', price: '', sale_price: '', size_gb: '', sites: 'both', admin_note: '', priority: false });
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  if (me?.user.role !== 'admin') return null;
  const submit = async (e: any, again = false) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api('/api/products', { method: 'POST', body: f });
      if (again) { setF({ ...f, name: '', features_url: '', source_url: '', price: '', sale_price: '', size_gb: '', admin_note: '', priority: false }); setBusy(false); }
      else router.push(`/products/${r.id}`);
    } catch (x) { toastErr(x); setBusy(false); }
  };
  return (
    <div className="max-w-3xl">
      <PageHeader title="Product Entry" sub="The VA gets a Telegram message, and the AI description starts from the sales page." />
      <Card className="space-y-4 p-5">
        <form onSubmit={submit} className="space-y-4">
          <div><Label>Product name</Label><Input autoFocus value={f.name} onChange={set('name')} placeholder="e.g. AI Agent Engineer by Daniel Moka" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><Label>Sales page URL (for the description)</Label><Input value={f.features_url} onChange={set('features_url')} placeholder="https://…" /></div>
            <div><Label>Download link (for the VA)</Label><Input value={f.source_url} onChange={set('source_url')} placeholder="https://…" /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><Label>Category</Label>
              <Select value={f.category} onChange={set('category')}>
                <option value="">Choose…</option>
                {me.categories.map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}
              </Select></div>
            <div><Label>Type</Label><Select value={f.type} onChange={set('type')}><option>Course</option><option>Product</option></Select></div>
            <div><Label>Publish to</Label>
              <Select value={f.sites} onChange={set('sites')}><option value="both">memoja + Plotos</option><option value="memoja">memoja only</option><option value="plotos">Plotos only</option></Select></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><Label>Regular price ($)</Label><Input type="number" step="0.01" value={f.price} onChange={set('price')} /></div>
            <div><Label>Sale price ($)</Label><Input type="number" step="0.01" value={f.sale_price} onChange={set('sale_price')} /></div>
            <div><Label>Size in GB (optional; filled after upload)</Label><Input type="number" step="0.1" value={f.size_gb} onChange={set('size_gb')} /></div>
          </div>
          <label className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm ${f.priority ? 'border-orange-500/60 bg-orange-500/10' : 'border-zinc-800'}`}>
            <input type="checkbox" checked={f.priority} onChange={(e) => setF({ ...f, priority: e.target.checked })} />
            <span><b>🔥 Priority</b> <span className="text-zinc-400">— the VA works on this first, and it uploads and publishes ahead of the rest</span></span>
          </label>
          <div><Label>Note for the VA (optional)</Label><Textarea rows={2} value={f.admin_note} onChange={set('admin_note')} /></div>
          <div className="flex flex-wrap gap-2">
            <Btn variant="primary" disabled={busy}>Add product</Btn>
            <Btn type="button" disabled={busy} onClick={(e: any) => submit(e, true)}>Create and add another</Btn>
          </div>
        </form>
      </Card>
    </div>
  );
}
