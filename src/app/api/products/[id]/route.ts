import { q, now, json, handle, HttpError } from '@/lib/db';
import { me } from '@/lib/users';
import {
  getProduct, view, setStatus, block, evaluate, resolve, settle, log, notify, queuePublish, safeName, statusLabel, attachmentsOf, proofList,
} from '@/lib/pipeline';
import { category, normCategory, internalLink } from '@/lib/categories';
import { removeFile } from '@/lib/files';

export const GET = handle(async (req, { params }) => {
  const u = await me(req);
  const { id } = await params;
  const p = getProduct(id);
  // The admin has now seen the VA's latest note.
  if (u.role === 'admin' && p.note_unseen) q.run('UPDATE products SET note_unseen=0 WHERE id=?', p.id);
  const events = q.all('SELECT * FROM events WHERE product_id=? ORDER BY id DESC LIMIT 100', id);
  return json({ product: view({ ...p, note_unseen: u.role === 'admin' ? 0 : p.note_unseen }, u), events, attachments: attachmentsOf(p.id) });
});

const VA_FIELDS = ['va_note', 'source_url'];
const ADMIN_FIELDS = ['name', 'features_url', 'source_url', 'category', 'type', 'price', 'sale_price', 'size_gb', 'internal_link',
  'description', 'meta_title', 'meta_desc', 'sites', 'admin_note', 'va_note', 'priority'];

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
    if (['requested', 'cleaning'].includes(p.status)) sets.local_name = safeName(sets.name);
  }
  if ('category' in sets) {
    sets.category = normCategory(sets.category);
    if (!category(sets.category)) throw new HttpError(400, 'Unknown category');
    if (!('internal_link' in sets) && p.internal_link === internalLink(p.category)) sets.internal_link = internalLink(sets.category);
  }
  if ('sites' in sets && !['both', 'memoja', 'plotos'].includes(sets.sites)) throw new HttpError(400, 'Sites: both, memoja or plotos');
  if ('type' in sets) sets.type = sets.type === 'Product' ? 'Product' : 'Course';
  if ('priority' in sets) sets.priority = sets.priority === '1' || sets.priority === 'true' ? 1 : 0;
  const keys = Object.keys(sets).filter((k) => String(p[k] ?? '') !== String(sets[k]));
  if (keys.length) {
    const extra: Record<string, any> = {};
    // A new or changed VA note shows up for the admin as unread.
    if (keys.includes('va_note') && u.role !== 'admin' && sets.va_note.trim()) Object.assign(extra, { note_unseen: 1, note_at: now() });
    const all = { ...Object.fromEntries(keys.map((k) => [k, sets[k]])), ...extra };
    q.run(`UPDATE products SET ${Object.keys(all).map((k) => `${k}=?`).join(', ')}, updated_at=? WHERE id=?`, ...Object.values(all), now(), id);
    log(Number(id), u.username, keys.includes('priority') && keys.length === 1
      ? (sets.priority ? 'Marked as priority' : 'Priority removed')
      : `Edited ${keys.map((k) => k.replace(/_/g, ' ')).join(', ')}`);
    if (extra.note_unseen) notify('admin', `💬 Note from ${u.name || u.username} on ${p.name}:\n${sets.va_note.slice(0, 500)}`, p.id);
  }
  return json({ product: view(evaluate(Number(id)), u) });
});

// Who may set which status by hand. Uploading/publishing are set by the app itself.
const VA_MOVES: Record<string, string[]> = {
  requested: ['cleaning'],
  cleaning: ['requested', 'cleaned'],
  cleaned: ['cleaning'],
  blocked: ['cleaning'],
};
const ADMIN_TARGETS = ['requested', 'cleaning', 'cleaned'];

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
      if (to === p.status) break;
      if (to === 'blocked') throw new HttpError(400, 'Use "Flag" and write the reason');
      if (to === 'review') { // admin: run the checks; it lands on Ready to publish only if they all pass
        need();
        if (!p.drive_folder_id) throw new HttpError(400, 'Files are not on Google Drive yet');
        const r = settle(id, u.username, {}, 'checks run');
        if (r.status !== 'review') throw new HttpError(400, `Not ready: ${r.blocker}`);
        break;
      }
      if (admin ? !ADMIN_TARGETS.includes(to) || ['publishing', 'uploading'].includes(p.status) : !VA_MOVES[p.status]?.includes(to))
        throw new HttpError(400, `Can't move from ${statusLabel(p.status)} to ${statusLabel(to)}`);
      const extra: any = {};
      if (to === 'cleaned') Object.assign(extra, { up_bytes: 0, up_total: 0, up_error: '', up_beat: null });
      setStatus(id, to as any, u.username, extra);
      break;
    }
    case 'block': { // "Flag"
      const reason = String(b.reason || '').trim();
      if (!reason) throw new HttpError(400, 'Write what needs checking');
      if (['published', 'cancelled', 'publishing'].includes(p.status)) throw new HttpError(400, "Can't flag this product now");
      if (p.status === 'uploading') throw new HttpError(400, 'Wait for the upload to finish (or let it fail) before flagging');
      block(id, u.username, reason, admin ? 'va' : 'admin');
      break;
    }
    case 'unblock': // "Resolve"
      resolve(id, u.username, b.note ? String(b.note) : '');
      break;
    case 'retry_upload': {
      if (!['blocked', 'cleaned', 'uploading', 'review'].includes(p.status)) throw new HttpError(400, 'Nothing to retry');
      setStatus(id, 'cleaned', u.username, { up_bytes: 0, up_total: 0, up_error: '', up_beat: null }, 'upload queued again');
      break;
    }
    case 'recheck':
      if (!p.drive_folder_id) throw new HttpError(400, 'Files are not on Drive yet');
      settle(id, u.username, {}, 'checks run again');
      break;
    case 'describe': {
      need();
      if (!p.features_url) throw new HttpError(400, 'Add the sales page URL first');
      q.run("UPDATE products SET desc_status='queued', desc_error='' WHERE id=?", id);
      log(id, u.username, 'AI description requested');
      break;
    }
    case 'approve':
      need();
      queuePublish(id, u.username, b.sites);
      break;
    case 'reject': { // send back to the VA
      need();
      const note = String(b.note || '').trim();
      if (!note) throw new HttpError(400, 'Tell the VA what to fix');
      if (b.to === 'cleaning') setStatus(id, 'cleaning', u.username, { admin_note: note }, `sent back: ${note}`);
      else { q.run('UPDATE products SET admin_note=? WHERE id=?', note, id); block(id, u.username, `Sent back: ${note}`, null); }
      notify('va', `↩️ Sent back: ${p.name}\n${note}`, id);
      break;
    }
    case 'remove_image': {
      if (['publishing', 'published', 'cancelled'].includes(p.status) && !admin) throw new HttpError(400, "Can't change images now");
      if (b.kind === 'proof') {
        // Removing the main proof moves the next extra proof up.
        const extra = proofList(p);
        const file = String(b.file || p.proof_file);
        let main = p.proof_file;
        if (file === p.proof_file) main = extra.shift() || '';
        else if (extra.includes(file)) extra.splice(extra.indexOf(file), 1);
        else throw new HttpError(404, 'Image not found');
        removeFile(file);
        q.run('UPDATE products SET proof_file=?, proof_extra=?, updated_at=? WHERE id=?', main, JSON.stringify(extra), now(), id);
        log(id, u.username, 'Removed a proof image');
      } else {
        removeFile(p.thumb_file);
        q.run("UPDATE products SET thumb_file='', updated_at=? WHERE id=?", now(), id);
        log(id, u.username, 'Removed thumbnail');
      }
      break;
    }
    case 'priority':
      need();
      q.run('UPDATE products SET priority=?, updated_at=? WHERE id=?', b.on ? 1 : 0, now(), id);
      log(id, u.username, b.on ? 'Marked as priority' : 'Priority removed');
      if (b.on) notify('va', `🔥 Priority: ${p.name}`, id);
      break;
    case 'cancel': { // not worth adding (too many watermarks, broken files…): the reason is kept for future reference
      const note = String(b.note || '').trim();
      if (!note) throw new HttpError(400, 'Write why it is cancelled');
      if (['publishing', 'published', 'uploading', 'cancelled'].includes(p.status)) throw new HttpError(400, `Can't cancel while ${statusLabel(p.status).toLowerCase()}`);
      setStatus(id, 'cancelled', u.username, { cancel_note: note }, note);
      notify(admin ? 'va' : 'admin', `✖️ Cancelled: ${p.name}\n${note}`, id);
      break;
    }
    case 'restore': need(); setStatus(id, 'requested', u.username, {}, 'restored'); break;
    case 'reopen': // published → publish again
      need();
      if (!p.drive_folder_id) throw new HttpError(400, 'No Drive folder');
      settle(id, u.username, {}, 're-opened to publish again');
      break;
    case 'mark_published': need(); setStatus(id, 'published', u.username, {}, 'marked published by hand'); break;
    case 'delete': {
      need();
      removeFile(p.thumb_file); removeFile(p.proof_file); proofList(p).forEach(removeFile);
      for (const a of attachmentsOf(id)) removeFile(a.file);
      q.run('DELETE FROM attachments WHERE product_id=?', id);
      q.run('DELETE FROM events WHERE product_id=?', id);
      q.run('DELETE FROM products WHERE id=?', id);
      return json({ deleted: true });
    }
    default:
      throw new HttpError(400, 'Unknown action');
  }
  return json({ product: view(evaluate(id), u) });
});
