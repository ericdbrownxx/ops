// The product pipeline: statuses, who may move what, automatic checks, notifications.
import { q, now, tx, getSetting, HttpError } from './db';
import { bridge } from './bridge';
import { category, CATEGORIES, internalLink, normCategory } from './categories';
import { signedUrl } from './files';
import type { User } from './users';

export const STATUSES = [
  { key: 'requested', label: 'Pending', owner: 'va', hint: 'Waiting for the VA to start' },
  { key: 'cleaning', label: 'Cleaning', owner: 'va', hint: 'VA is downloading and cleaning the files' },
  { key: 'cleaned', label: 'Ready to upload', owner: 'agent', hint: 'Folder complete; the PC uploads it to Drive' },
  { key: 'uploading', label: 'Uploading', owner: 'agent', hint: 'The PC is uploading the folder to Google Drive' },
  { key: 'blocked', label: 'Flagged', owner: 'admin', hint: 'Needs a look: see the reason' },
  { key: 'review', label: 'Ready to publish', owner: 'admin', hint: 'All checks passed; can be published' },
  { key: 'publishing', label: 'Publishing', owner: 'system', hint: 'Being published to the websites' },
  { key: 'published', label: 'Published', owner: '', hint: 'Live on the websites' },
  { key: 'cancelled', label: 'Cancelled', owner: '', hint: 'Dropped' },
] as const;
export type Status = (typeof STATUSES)[number]['key'];
export const statusLabel = (s: string) => STATUSES.find((x) => x.key === s)?.label || s;

// Windows and Drive safe folder name.
export const safeName = (s: string) => String(s || '').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 150);

export function log(productId: number | null, user: string, text: string) {
  q.run('INSERT INTO events(product_id, user, text, created_at) VALUES(?,?,?,?)', productId, user, text, now());
}

export const getProduct = (id: number | string) => {
  const p = q.get('SELECT * FROM products WHERE id=?', id);
  if (!p) throw new HttpError(404, 'Product not found');
  return p;
};

// Fields the VA never sees (prices, texts that go to the sites, IDs and links on the sites).
const ADMIN_ONLY = ['price', 'sale_price', 'description', 'meta_title', 'meta_desc', 'internal_link', 'sites', 'memoja_id', 'memoja_url', 'plotos_id', 'plotos_url', 'publish_note', 'desc_error', 'mirrored_at'];
export function view(p: any, u: User) {
  const out: any = { ...p, checks: checks(p), local_path: localPath(p) };
  if (u.role !== 'admin') for (const k of ADMIN_ONLY) delete out[k];
  if (u.role !== 'admin') out.checks = out.checks.filter((c: any) => c.va);
  return out;
}

// Extra proof images (after the main proof_file), stored as a JSON list of file names.
export const proofList = (p: any): string[] => { try { const a = JSON.parse(p.proof_extra || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

export const attachmentsOf = (productId: number) =>
  q.all('SELECT id, file, name, mime, size, user, created_at FROM attachments WHERE product_id=? ORDER BY id', productId);

export const localPath = (p: any) => `${getSetting('agent_root', 'D:\\!OPS')}\\Clean\\${p.local_name || safeName(p.name)}`;

// Everything that must be true before a product can be approved.
export function checks(p: any) {
  const c = category(p.category);
  return [
    { key: 'files', label: 'Files uploaded to Google Drive', ok: !!p.drive_folder_id, va: true },
    { key: 'thumb', label: 'Product thumbnail', ok: !!p.thumb_file, va: true },
    { key: 'proof', label: 'Proof image', ok: !!p.proof_file, va: true },
    { key: 'category', label: 'Valid category', ok: !!c, va: true },
    { key: 'description', label: 'Product description', ok: !!String(p.description || '').trim(), va: false },
    { key: 'price', label: 'Sale price', ok: String(p.sale_price ?? '').trim() !== '', va: false },
  ];
}

// Telegram (through n8n) to every active user with that role and a chat id.
export function notify(role: 'admin' | 'va', text: string, productId?: number) {
  const app = (process.env.APP_URL || '').replace(/\/$/, '');
  const link = productId && app ? `\n${app}/products/${productId}` : '';
  for (const u of q.all("SELECT telegram_chat FROM users WHERE role=? AND active=1 AND telegram_chat<>''", role))
    bridge('notify', { chatId: u.telegram_chat, text: text + link }, 30000).catch((e) => console.error('notify failed:', e.message));
}

export function setStatus(id: number, to: Status, who: string, extra: Record<string, any> = {}, note = '') {
  const p = getProduct(id);
  const sets = { ...extra, status: to, updated_at: now() } as any;
  if (to === 'blocked' && p.status !== 'blocked') sets.prev_status = p.status;
  if (to !== 'blocked') { sets.blocker = extra.blocker ?? ''; sets.flag_auto = 0; }
  if (to === 'published') sets.published_at = now();
  if (to !== 'publishing') sets.publish_started = null;
  const keys = Object.keys(sets);
  q.run(`UPDATE products SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`, ...keys.map((k) => sets[k]), id);
  if (p.status !== to) log(id, who, `${statusLabel(p.status)} → ${statusLabel(to)}${note ? `: ${note}` : ''}`);
  else if (note) log(id, who, note);
  return getProduct(id);
}

// Flag by a person or a failure: stays flagged until someone resolves it.
export function block(id: number, who: string, reason: string, tell: 'admin' | 'va' | null = 'admin') {
  const p = setStatus(id, 'blocked', who, { blocker: reason, flag_auto: 0 }, reason);
  if (tell) notify(tell, `🚩 Flagged: ${p.name}\n${reason}`, id);
  return p;
}

const missingText = (p: any) => {
  const m = checks(p).filter((c) => !c.ok).map((c) => c.label.toLowerCase());
  return m.length ? `Missing: ${m.join(', ')}` : '';
};

// Once files are on Drive: "Ready to publish" when every check passes, otherwise flagged with what's missing.
export function settle(id: number, who: string, extra: Record<string, any> = {}, note = '', quiet = false) {
  if (Object.keys(extra).length) {
    const k = Object.keys(extra);
    q.run(`UPDATE products SET ${k.map((x) => `${x}=?`).join(', ')} WHERE id=?`, ...k.map((x) => extra[x]), id);
  }
  const p = getProduct(id);
  const miss = missingText(p);
  if (!miss) {
    const r = setStatus(id, 'review', who, {}, note);
    if (!quiet && p.status !== 'review') notify('admin', `✅ Ready to publish: ${p.name}`, id);
    return r;
  }
  return setStatus(id, 'blocked', who, { blocker: miss, flag_auto: 1 }, note);
}

// Re-checks products whose state depends on the checklist (after an edit, an image upload, an AI description…).
export function evaluate(id: number, quiet = false) {
  const p = getProduct(id);
  const auto = p.status === 'review' || (p.status === 'blocked' && p.flag_auto);
  if (!auto) return p;
  const miss = missingText(p);
  if (!miss && p.status === 'review') return p;
  if (miss && p.status === 'blocked' && p.blocker === miss) return p;
  return settle(id, 'system', {}, '', quiet);
}

// "Resolve" on a flag: back to where it was, or through the checks when files are already on Drive.
export function resolve(id: number, who: string, note = '') {
  const p = getProduct(id);
  if (p.status !== 'blocked') throw new HttpError(400, 'Not flagged');
  let to = p.prev_status || 'requested';
  if (to === 'uploading') to = 'cleaned';
  if (['review', 'publishing', 'blocked'].includes(to) || (p.drive_folder_id && !['requested', 'cleaning', 'cleaned'].includes(to)))
    return settle(id, who, {}, note || 'flag resolved');
  return setStatus(id, to as Status, who, {}, note || 'flag resolved');
}

export function createProduct(b: any, who: string) {
  const name = String(b.name || '').replace(/\s+/g, ' ').trim();
  if (!name) throw new HttpError(400, 'Product name is required');
  if (q.get('SELECT 1 FROM products WHERE lower(name)=lower(?)', name)) throw new HttpError(400, 'A product with this name already exists');
  const cat = normCategory(b.category);
  if (!category(cat)) throw new HttpError(400, 'Choose a category');
  const prio = b.priority ? 1 : 0;
  const id = q.run(
    `INSERT INTO products(name, features_url, source_url, category, type, price, sale_price, size_gb, internal_link, meta_title, meta_desc,
      sites, status, local_name, desc_status, admin_note, priority, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'requested',?,?,?,?,?,?)`,
    name, String(b.features_url || '').trim(), String(b.source_url || '').trim(), cat, b.type === 'Product' ? 'Product' : 'Course',
    String(b.price ?? ''), String(b.sale_price ?? ''), String(b.size_gb ?? ''), String(b.internal_link || '') || internalLink(cat),
    name, `Download the ${name} today for 95% off the original price. Lifetime access and instant download for all ${b.type === 'Product' ? 'Product' : 'Course'} materials`,
    ['memoja', 'plotos'].includes(b.sites) ? b.sites : 'both', safeName(name), b.features_url ? 'queued' : '', String(b.admin_note || ''), prio, now(), now(),
  ).id;
  log(id, who, prio ? 'Product entry (priority)' : 'Product entry');
  notify('va', `${prio ? '🔥 PRIORITY ' : '🆕 '}New product: ${name}${b.source_url ? `\nSource: ${b.source_url}` : ''}`, id);
  return id;
}

// ---------- Background jobs (called by the worker) ----------

// AI description: Firecrawl + Gemini in n8n.
export async function runDescribe(id: number) {
  const p = getProduct(id);
  q.run("UPDATE products SET desc_status='working', desc_error='' WHERE id=?", id);
  try {
    const r = await bridge('describe', { name: p.name, url: p.features_url, internalLink: p.internal_link || internalLink(p.category) }, 240000);
    const html = String(r.html || '').trim();
    if (!html) throw new Error('n8n returned an empty description');
    q.run("UPDATE products SET description=?, desc_status='done', updated_at=? WHERE id=?", html, now(), id);
    log(id, 'system', 'Description written by AI');
    evaluate(id);
  } catch (e: any) {
    q.run("UPDATE products SET desc_status='failed', desc_error=? WHERE id=?", String(e.message).slice(0, 500), id);
    log(id, 'system', `Description failed: ${e.message}`);
  }
}

// Publish queue: approved products wait in "Publishing"; one at a time goes to n8n (bulk publish stays gentle on the sites).
export function pumpPublish() {
  const running = q.get("SELECT id FROM products WHERE status='publishing' AND publish_started IS NOT NULL");
  if (running) return;
  const next = q.get("SELECT id FROM products WHERE status='publishing' AND publish_started IS NULL ORDER BY priority DESC, updated_at LIMIT 1");
  if (!next) return;
  q.run('UPDATE products SET publish_started=? WHERE id=?', now(), next.id);
  runPublish(next.id);
}

export function queuePublish(id: number, who: string, sites?: string) {
  const p = getProduct(id);
  if (p.status !== 'review') throw new HttpError(400, `${p.name}: only products that are ready to publish can be published`);
  if (sites) {
    if (!['both', 'memoja', 'plotos'].includes(sites)) throw new HttpError(400, 'Sites: both, memoja or plotos');
    q.run('UPDATE products SET sites=? WHERE id=?', sites, id);
  }
  setStatus(id, 'publishing', who, {}, `approved for ${sites || p.sites}`);
  pumpPublish();
}

// Publishes to the chosen sites through n8n (media upload + EDD Google Sheet Sync plugin on each site).
export async function runPublish(id: number) {
  const p = getProduct(id);
  const sites = p.sites === 'both' ? ['memoja', 'plotos'] : [p.sites];
  const product = {
    productName: p.name, eddPrice: p.price, eddSalesPrice: p.sale_price, category: normCategory(p.category), fileSizeGB: p.size_gb,
    productFeaturesUrl: p.features_url, downloadFileName0: 'Product Link', downloadFileUrl0: p.drive_url || `https://drive.google.com/drive/folders/${p.drive_folder_id}`,
    googleDocHtml: p.description, productImageTitle: p.name, proofImageTitle: `${p.name} proof`, seoTitle: p.meta_title || p.name, seoDescription: p.meta_desc,
  };
  try {
    // n8n answers at once ({accepted}) and posts the result to /api/bridge/publish when done:
    // publishing takes over a minute and the proxy in front of n8n cuts requests at ~60s.
    const r = await bridge('publish', {
      id, callback: `${(process.env.APP_URL || 'https://ops.mambadgp.com').replace(/\/$/, '')}/api/bridge/publish`,
      sites, driveFolderId: p.drive_folder_id, product,
      thumb: { url: signedUrl(p.thumb_file), filename: `${safeName(p.name).replace(/ /g, '-')}.${p.thumb_file.split('.').pop()}`, alt: p.name },
      proof: { url: signedUrl(p.proof_file), filename: `${safeName(p.name).replace(/ /g, '-')}-proof.${p.proof_file.split('.').pop()}`, alt: `${p.name} proof` },
      // More proofs: n8n uploads them too and puts them under the main proof at the top of the description.
      extraProofs: proofList(p).map((f, i) => ({
        url: signedUrl(f), filename: `${safeName(p.name).replace(/ /g, '-')}-proof-${i + 2}.${f.split('.').pop()}`, alt: `${p.name} proof ${i + 2}`,
      })),
    }, 600000);
    if (!r.accepted) applyPublishResult(id, r);
  } catch (e: any) {
    // A gateway timeout means n8n is most likely still working: wait for its callback (the worker blocks it after 20 min).
    if (/\b(502|504)\b|timed? ?out|abort/i.test(e.message)) log(id, 'system', 'Publishing is taking a while; waiting for n8n');
    else { block(id, 'system', `Publishing failed: ${e.message}`); pumpPublish(); }
  }
}

// Result from n8n: { memoja: {edd_product_id, product_url, warnings, message}, plotos: {...} }
export function applyPublishResult(id: number, r: any) {
  const p = getProduct(id);
  const sites = p.sites === 'both' ? ['memoja', 'plotos'] : [p.sites];
  const res: any = {}, problems: string[] = [];
  for (const s of sites) {
    const x = r?.[s] || {};
    res[s] = x;
    if (!x.edd_product_id) problems.push(`${s}: ${x.message || x.error || 'no product id returned'}`);
    else if (x.warnings?.length) problems.push(`${s}: ${x.warnings.join('; ')}`);
  }
  const extra: any = { publish_note: problems.join('\n') };
  if (res.memoja?.edd_product_id) Object.assign(extra, { memoja_id: String(res.memoja.edd_product_id), memoja_url: res.memoja.product_url || '' });
  if (res.plotos?.edd_product_id) Object.assign(extra, { plotos_id: String(res.plotos.edd_product_id), plotos_url: res.plotos.product_url || '' });
  const failed = sites.filter((s) => !res[s]?.edd_product_id);
  if (failed.length) {
    q.run(`UPDATE products SET ${Object.keys(extra).map((k) => `${k}=?`).join(', ')} WHERE id=?`, ...Object.values(extra), id);
    block(id, 'system', `Publishing failed on ${failed.join(' and ')}: ${problems.join(' | ')}`);
    pumpPublish();
    return;
  }
  setStatus(id, 'published', 'system', { ...extra, blocker: '' }, problems.length ? `with warnings: ${problems.join(' | ')}` : '');
  pumpPublish();
  notify('admin', `🚀 Published: ${p.name}${problems.length ? `\n⚠️ ${problems.join('\n')}` : ''}`, id);
}

// Finds product folders on Google Drive (also ones uploaded by hand) and marks those products uploaded.
export async function scanDrive() {
  // Only products without a known Drive folder (a product sent back for re-cleaning keeps its folder and status).
  const waiting = q.all("SELECT * FROM products WHERE drive_folder_id='' AND status IN ('requested','cleaning','cleaned','review','blocked')");
  if (!waiting.length) return 0;
  const cats = [...new Set(waiting.map((p) => normCategory(p.category)))].map((s) => category(s)).filter(Boolean) as any[];
  const r = await bridge('scan', { folders: cats.map((c) => ({ slug: c.slug, folderId: c.folder })) }, 300000);
  const found: { id: string; name: string; slug: string }[] = r.folders || [];
  const norm = (s: string) => safeName(s).toLowerCase();
  let n = 0;
  for (const p of waiting) {
    const f = found.find((x) => (norm(x.name) === norm(p.local_name || p.name) || norm(x.name) === norm(p.name)));
    if (!f) continue;
    const extra = { drive_folder_id: f.id, drive_url: `https://drive.google.com/drive/folders/${f.id}` };
    if (['requested', 'cleaning', 'cleaned'].includes(p.status)) { settle(p.id, 'drive scan', extra, 'folder found on Google Drive'); n++; continue; }
    else { q.run('UPDATE products SET drive_folder_id=?, drive_url=?, updated_at=? WHERE id=?', f.id, extra.drive_url, now(), p.id); log(p.id, 'drive scan', 'Folder found on Google Drive'); }
    evaluate(p.id);
    n++;
  }
  return n;
}

// Read-only copy in the "Ops mirror" tab of DGP AUTOMATION V2.
export async function mirror() {
  const rows = q.all('SELECT * FROM products WHERE updated_at > mirrored_at ORDER BY id LIMIT 200');
  if (!rows.length) return 0;
  await bridge('mirror', {
    rows: rows.map((p) => ({
      'Product Name': p.name, Status: statusLabel(p.status), Blocker: p.blocker, Category: p.category, Type: p.type,
      'EDD Price': p.price, 'EDD Sales Price': p.sale_price, 'File Size': p.size_gb, 'Drive Folder': p.drive_url,
      'Memoja URL': p.memoja_url, 'Plotos URL': p.plotos_url, 'Memoja ID': p.memoja_id, 'Plotos ID': p.plotos_id,
      'Source Link': p.source_url, 'Sales Page': p.features_url, 'VA Note': p.va_note,
      Requested: p.created_at ? new Date(p.created_at).toISOString() : '', Updated: new Date(p.updated_at).toISOString(),
    })),
  }, 300000);
  for (const p of rows) q.run('UPDATE products SET mirrored_at=? WHERE id=?', p.updated_at, p.id);
  return rows.length;
}

// One-time import of the two Google Sheets (DGP AUTOMATION V2 → Archive v2, and the VA sheet).
export async function importSheets(who: string) {
  const r = await bridge('import', {}, 300000);
  const archive: any[] = r.archive || [], assist: any[] = r.assist || [];
  const key = (s: any) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const va = new Map<string, any>();
  for (const x of assist) if (key(x['Product Name'])) va.set(key(x['Product Name']), x);
  const folderId = (u: string) => (String(u || '').match(/folders\/([\w-]+)/) || [])[1] || '';
  let added = 0, skipped = 0;
  const rows = [...archive];
  for (const [k, x] of va) if (!archive.some((a) => key(a['Product Name']) === k)) rows.push({ 'Product Name': x['Product Name'], 'Product Features URL': x['Product Features URL'], Category: x.Category, Type: x.Type, Status: x.Status });
  tx(() => {
    for (const a of rows) {
      const name = String(a['Product Name'] || '').replace(/\s+/g, ' ').trim();
      if (!name || q.get('SELECT 1 FROM products WHERE lower(name)=lower(?)', name)) { skipped++; continue; }
      const v = va.get(key(name)) || {};
      const vs = key(v.Status), as = key(a.Status);
      const fid = folderId(a['Download File URL 0']);
      let status = 'requested', blocker = '', prev: string | null = null;
      if (as === 'published' || vs === 'published') status = 'published';
      else if (vs.startsWith('checked but still has wm')) { status = 'blocked'; blocker = 'Still has watermark (from old sheet)'; prev = 'cleaning'; }
      else if (vs.startsWith('password needed')) { status = 'blocked'; blocker = 'Password needed (from old sheet)'; prev = 'cleaning'; }
      else if (vs.startsWith('clean') || vs.startsWith('in progress')) status = fid ? 'review' : 'cleaning';
      else if (fid) status = 'review';
      const desc = String(a['Product Description'] || '');
      q.run(
        `INSERT INTO products(name, features_url, source_url, category, type, price, sale_price, size_gb, internal_link, description, meta_title, meta_desc,
          status, prev_status, blocker, local_name, drive_folder_id, drive_url, memoja_id, memoja_url, plotos_id, plotos_url, va_note, admin_note,
          desc_status, source, created_at, updated_at, published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'import',?,?,?)`,
        name, a['Product Features URL'] || v['Product Features URL'] || '', v['Download Link'] || '', normCategory(a.Category || v.Category),
        (a.Type || v.Type) === 'Product' ? 'Product' : 'Course', String(a['EDD Price'] ?? ''), String(a['EDD Sales Price'] ?? ''), String(a['File Size'] ?? ''),
        a['Internal Link'] || internalLink(a.Category || v.Category), desc, a['Meta Tittle'] || name, a['Meta Description'] || '',
        status, prev, blocker, safeName(name), fid, fid ? `https://drive.google.com/drive/folders/${fid}` : '',
        String(a['EDD Download ID'] || ''), a['Final Product URL'] || '', String(a['EDD Download ID "plotos"'] || ''), a['Final Product URL "Plotos"'] || '',
        v.NOTE || '', v['ADMIN NOTE'] || '', desc ? 'done' : '', Date.parse(a['Date Added'] || v['Date Added']) || now(), now(),
        status === 'published' ? Date.parse(a['Date Added']) || now() : null,
      );
      added++;
    }
  });
  // Imported products already on Drive may be ready for review (no notifications for these).
  for (const p of q.all("SELECT id FROM products WHERE status='review'")) evaluate(p.id, true);
  log(null, who, `Imported ${added} products from Google Sheets (${skipped} already here or empty)`);
  return { added, skipped };
}

export const categoryFolders = () => CATEGORIES;
