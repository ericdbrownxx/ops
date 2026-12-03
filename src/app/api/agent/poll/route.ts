import { q, now, json, handle, getSetting, setSetting } from '@/lib/db';
import { agentAuth } from '@/lib/agent';
import { setStatus, safeName } from '@/lib/pipeline';
import { category } from '@/lib/categories';

const norm = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// The agent asks what to do next. It also reports folders in Cleaning that are ready
// (proof + thumbnail inside, unchanged for a few minutes): those products are queued for upload.
export const POST = handle(async (req) => {
  agentAuth(req);
  const b = await req.json().catch(() => ({}));
  if (b.version) setSetting('agent_version', String(b.version));
  if (b.host) setSetting('agent_host', String(b.host).slice(0, 80));

  const unmatched: string[] = [];
  if (Array.isArray(b.ready) && b.ready.length) {
    const open = q.all("SELECT id, name, local_name, status FROM products WHERE status IN ('requested','downloading','cleaning','cleaned','uploading')");
    for (const folder of b.ready.map(String).slice(0, 50)) {
      const p = open.find((x) => norm(x.local_name) === norm(folder) || norm(x.name) === norm(folder));
      if (!p) { unmatched.push(folder); continue; }
      if (['cleaned', 'uploading'].includes(p.status)) continue;
      setStatus(p.id, 'cleaned', 'agent', { local_name: folder, up_bytes: 0, up_total: 0, up_error: '', up_beat: null, fix_pending: 0 },
        'folder ready in Cleaning (proof + thumbnail found): upload queued');
    }
  }

  let job: any = null;
  if (!b.busy) {
    // A stale "uploading" (agent restarted mid-upload) is resumed first; rclone skips files already on Drive.
    const p = q.get("SELECT * FROM products WHERE status='uploading' AND (up_beat IS NULL OR up_beat < ?) ORDER BY up_beat LIMIT 1", now() - 3 * 60000)
      || q.get("SELECT * FROM products WHERE status='cleaned' ORDER BY updated_at LIMIT 1");
    if (p) {
      const c = category(p.category);
      if (!c) setStatus(p.id, 'blocked', 'agent', { blocker: `Unknown category "${p.category}"` });
      else {
        if (p.status !== 'uploading') setStatus(p.id, 'uploading', 'agent', { up_beat: now(), up_bytes: 0, up_total: 0, up_error: '' });
        else q.run('UPDATE products SET up_beat=? WHERE id=?', now(), p.id);
        job = { id: p.id, name: p.name, localName: p.local_name || safeName(p.name), categoryFolderId: c.folder, needThumb: !p.thumb_file, needProof: !p.proof_file };
      }
    }
  }
  return json({ root: getSetting('agent_root', 'D:\Ops'), folders: [], unmatched, job });
});
