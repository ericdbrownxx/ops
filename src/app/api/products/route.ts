import { q, json, handle } from '@/lib/db';
import { me } from '@/lib/users';
import { createProduct, view } from '@/lib/pipeline';

// ?status=a,b  &q=text  &limit=
export const GET = handle(async (req) => {
  const u = await me(req);
  const sp = new URL(req.url).searchParams;
  const where: string[] = [], args: any[] = [];
  const st = (sp.get('status') || '').split(',').filter(Boolean);
  if (st.length) { where.push(`status IN (${st.map(() => '?').join(',')})`); args.push(...st); }
  const text = (sp.get('q') || '').trim();
  // Every word must appear (in any order), so extra spaces or punctuation copied from a sheet don't matter.
  for (const w of text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 12)) {
    where.push('(lower(name) LIKE ? OR lower(category) LIKE ?)'); args.push(`%${w}%`, `%${w}%`);
  }
  const limit = Math.min(1000, Number(sp.get('limit')) || 300);
  const rows = q.all(
    `SELECT * FROM products ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY priority DESC, updated_at DESC LIMIT ?`, ...args, limit,
  );
  const att = new Map<number, number>(q.all('SELECT product_id, COUNT(*) n FROM attachments GROUP BY product_id').map((r) => [r.product_id, r.n]));
  return json({ products: rows.map((p) => { const v = view(p, u); delete v.description; v.attachments = att.get(p.id) || 0; return v; }) });
});

export const POST = handle(async (req) => {
  const u = await me(req, 'admin');
  const id = createProduct(await req.json().catch(() => ({})), u.username);
  return json({ id });
});
