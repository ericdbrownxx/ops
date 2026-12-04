// Status changes from a dropdown (product list and product page): which targets each role gets, and the
// action that sets each one. Flag and Cancel ask for a reason; Published and Publish ask for confirmation.
import { api } from './ui';

const VA: Record<string, string[]> = {
  requested: ['cleaning'], cleaning: ['requested', 'cleaned'], cleaned: ['cleaning'], blocked: ['cleaning'],
};
const ADMIN_ALL = ['requested', 'cleaning', 'cleaned', 'blocked', 'review', 'publishing', 'published', 'cancelled'];

export const TARGET_LABEL: Record<string, string> = {
  requested: 'Pending', cleaning: 'Cleaning', cleaned: 'Ready to upload', blocked: '🚩 Flagged…', review: 'Ready to publish (run checks)',
  publishing: '🚀 Publish now', published: 'Published (already on the sites)', cancelled: '✖ Cancelled…',
};

export function targets(p: any, admin: boolean): string[] {
  if (['uploading', 'publishing'].includes(p.status)) return [];
  if (!admin) {
    const t = [...(VA[p.status] || [])];
    if (!['published', 'cancelled', 'blocked'].includes(p.status)) t.push('blocked');
    if (!['published', 'cancelled'].includes(p.status)) t.push('cancelled');
    return t;
  }
  return ADMIN_ALL.filter((t) => t !== p.status
    && !(t === 'publishing' && p.status !== 'review')
    && !(t === 'review' && !p.drive_folder_id)
    && !(['blocked', 'cancelled'].includes(t) && p.status === 'published'));
}

// Returns false when the user backed out of a prompt.
export const BULK = (admin: boolean) => admin ? ADMIN_ALL : ['requested', 'cleaning', 'cleaned', 'blocked', 'cancelled'];

// Asks for the flag / cancel reason (once, also for a bulk change). null = backed out.
export function askReason(to: string, what: string): string | null | undefined {
  if (to === 'blocked') { const r = prompt(`Flag ${what}: what needs checking?`); return r?.trim() ? r : null; }
  if (to === 'cancelled') { const r = prompt(`Cancel ${what}: why? (kept for future reference, e.g. "too many watermarks, not worth adding")`); return r?.trim() ? r : null; }
  if (to === 'published' && !confirm(`Mark ${what} as published without publishing? Use this only if it is already on the sites.`)) return null;
  return undefined;
}

export async function changeStatus(p: any, to: string, preset?: string): Promise<boolean> {
  let reason = preset;
  if (reason === undefined) { const r = askReason(to, `"${p.name}"`); if (r === null) return false; reason = r; }
  let body: any;
  switch (to) {
    case 'blocked': body = { action: 'block', reason }; break;
    case 'cancelled': body = { action: 'cancel', note: reason }; break;
    case 'published': body = { action: 'mark_published' }; break;
    case 'publishing':
      body = { action: 'approve' };
      break;
    default:
      body = { action: 'move', to };
  }
  await api(`/api/products/${p.id}`, { method: 'POST', body });
  return true;
}
