import { q, now, json, handle, HttpError } from '@/lib/db';
import { me } from '@/lib/users';
import { getProduct, view, setStatus, block, evaluate, log, notify, runPublish, safeName, statusLabel } from '@/lib/pipeline';
import { category, normCategory, internalLink } from '@/lib/categories';
import { removeFile } from '@/lib/files';

export const GET = handle(async (req, { params }) => {
  const u = await me(req);
  const { id } = await params;
  const p = getProduct(id);
  const events = q.all('SELECT * FROM events WHERE product_id=? ORDER BY id DESC LIMIT 100', id);
  return json({ product: view(p, u), events });
});

const VA_FIELDS = ['va_note', 'source_url'];
const ADMIN_FIELDS = ['name', 'features_url', 'source_url', 'category', 'type', 'price', 'sale_price', 'size_gb', 'internal_link',
  'description', 'meta_title', 'meta_desc', 'sites', 'admin_note', 'va_note'];

export const PATCH = handle(async (req, { params }) => {
  const u = await me(req);
  const { id } = await params;
  const p = getProduct(id);
  const b = await req.json().catch(() => ({}));
  const allowed = u.role === 'admin' ? ADMIN_FIELDS : VA_FIELDS;
  const sets: Record<string, any> = {};
  for (const k of allowed) if (k in b) sets[k] = typeof b[k] === 'string' ? b[k] : String(b[k] ?? '');
  for (const k of Object.keys(b)) if (!allowed.includes(k)) throw new HttpError(403, `You can't change ${k.replace(/_/g, ' ')}`);
  if ('name' in sets) {
    sets.name = sets.name.replace(/\s+/g, ' ').trim();
    if (!sets.name) throw new HttpError(400, 'Name is required');
    if (q.get('SELECT 1 FROM products WHERE lower(name)=lower(?) AND id<>?', sets.name, id)) throw new HttpError(400, 'Another product has this name');
    // The folder name follows the product name until files are on their way to Drive.
    if (['requested', 'downloading', 'cleaning'].includes(p.status)) sets.local_name = safeName(sets.name);
  }
  if ('category' in sets) {
    sets.category = normCategory(sets.category);
    if (!category(sets.category)) throw new HttpError(400, 'Unknown category');
    if (!('internal_link' in sets) && p.internal_link === internalLink(p.category)) sets.internal_link = internalLink(sets.category);
  }
  if ('sites' in sets && !['both', 'memoja', 'plotos'].includes(sets.sites)) throw new HttpError(400, 'Sites: both, memoja or plotos');
  if ('type' in sets) sets.type = sets.type === 'Product' ? 'Product' : 'Course';
  const keys = Object.keys(sets).filter((k) => String(p[k] ?? '') !== sets[k]);
  if (keys.length) {
    q.run(`UPDATE products SET ${keys.map((k) => `${k}=?`).join(', ')}, updated_at=? WHERE id=?`, ...keys.map((k) => sets[k]), now(), id);
    log(Number(id), u.username, `Edited ${keys.map((k) => k.replace(/_/g, ' ')).join(', ')}`);
  }
  return json({ product: view(evaluate(Number(id)), u) });
});

// Buttons: { action: move | block | unblock | approve | reject | describe | retry_upload | cancel | restore | delete | remove_drive }
export const POST = handle(async (req, { params }) => {
  const u = await me(req);
  const { id: sid } = await params;
  const id = Number(sid);
  const p = getProduct(id);
  const b = await req.json().catch(() => ({}));
  const admin = u.role === 'admin';
  const need = () => { if (!admin) throw new HttpError(403, 'Only the admin can do that'); };

  switch (b.action) {
    case 'move': {
      const to = String(b.to);
      const vaMoves: Record<string, string[]> = {
        requested: ['downloading', 'cleaning'], downloading: ['requested', 'cleaning'], cleaning: ['downloading', 'cleaned'],
        cleaned: ['cleaning'], uploaded: ['cleaning'],
      };
      const adminTargets = ['requested', 'downloading', 'cleaning', 'cleaned', 'uploaded'];
      if (admin ? !adminTargets.includes(to) : !vaMoves[p.status]?.includes(to))
        throw new HttpError(400, `Can't move from ${statusLabel(p.status)} to ${statusLabel(to)}`);
      const extra: any = {};
      if (to === 'cleaned') Object.assign(extra, { up_bytes: 0, up_total: 0, up_error: '', up_beat: null, fix_pending: 0 });
      setStatus(id, to as any, u.username, extra);
      break;
    }
    case 'block': {
      const reason = String(b.reason || '').trim();
      if (!reason) throw new HttpError(400, 'Write the reason');
      if (['published', 'cancelled', 'publishing'].includes(p.status)) throw new HttpError(400, "Can't block this product now");
      block(id, u.username, reason, admin ? 'va' : 'admin');
      break;
    }
    case 'unblock': {
      if (p.status !== 'blocked') throw new HttpError(400, 'Not blocked');
      let to = p.prev_status || 'requested';
      if (['uploading', 'publishing', 'review'].includes(to)) to = to === 'uploading' ? 'cleaned' : 'uploaded';
      setStatus(id, to, u.username, {}, b.note ? String(b.note) : 'unblocked');
      break;
    }
    case 'retry_upload': {
      if (!['blocked', 'uploaded', 'cleaned', 'uploading'].includes(p.status)) throw new HttpError(400, 'Nothing to retry');
      setStatus(id, 'cleaned', u.username, { up_bytes: 0, up_total: 0, up_error: '', up_beat: null }, 'upload queued again');
      break;
    }
    case 'describe': {
      need();
      if (!p.features_url) throw new HttpError(400, 'Add the sales page URL first');
      q.run("UPDATE products SET desc_status='queued', desc_error='' WHERE id=?", id);
      log(id, u.username, 'AI description requested');
      break;
    }
    case 'approve': {
      need();
      if (p.status !== 'review') throw new HttpError(400, 'Only products that are ready for review can be approved');
      if (b.sites) {
        if (!['both', 'memoja', 'plotos'].includes(b.sites)) throw new HttpError(400, 'Sites: both, memoja or plotos');
        q.run('UPDATE products SET sites=? WHERE id=?', b.sites, id);
      }
      setStatus(id, 'publishing', u.username, {}, `approved for ${b.sites || p.sites}`);
      runPublish(id); // runs in the background; the page polls for the result
      break;
    }
    case 'reject': {
      need();
      const note = String(b.note || '').trim();
      if (!note) throw new HttpError(400, 'Tell the VA what to fix');
      const to = b.to === 'cleaning' ? 'cleaning' : 'uploaded';
      setStatus(id, to, u.username, { admin_note: note, fix_pending: 1 }, `sent back: ${note}`);
      notify('va', `↩️ Sent back: ${p.name}\n${note}`, id);
      break;
    }
    case 'fixed': {
      if (!p.fix_pending) throw new HttpError(400, 'Nothing to confirm');
      q.run('UPDATE products SET fix_pending=0, updated_at=? WHERE id=?', now(), id);
      log(id, u.username, 'Marked as fixed');
      break;
    }
    case 'remove_image': {
      const kind = b.kind === 'proof' ? 'proof_file' : 'thumb_file';
      if (!['requested', 'downloading', 'cleaning', 'cleaned', 'uploading', 'uploaded', 'review', 'blocked'].includes(p.status) && !admin)
        throw new HttpError(400, "Can't change images now");
      removeFile(p[kind]);
      q.run(`UPDATE products SET ${kind}='', updated_at=? WHERE id=?`, now(), id);
      log(id, u.username, `Removed ${kind === 'proof_file' ? 'proof image' : 'thumbnail'}`);
      evaluate(id);
      break;
    }
    case 'cancel': need(); setStatus(id, 'cancelled', u.username, {}, String(b.note || '')); break;
    case 'restore': need(); setStatus(id, 'requested', u.username); break;
    case 'mark_published': {
      need();
      setStatus(id, 'published', u.username, {}, 'marked published by hand');
      break;
    }
    case 'delete': {
      need();
      removeFile(p.thumb_file); removeFile(p.proof_file);
      q.run('DELETE FROM events WHERE product_id=?', id);
      q.run('DELETE FROM products WHERE id=?', id);
      return json({ deleted: true });
    }
    default:
      throw new HttpError(400, 'Unknown action');
  }
  return json({ product: view(evaluate(id), u) });
});
