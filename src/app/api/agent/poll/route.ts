import { q, now, json, handle, getSetting, setSetting } from '@/lib/db';
import { agentAuth } from '@/lib/agent';
import { setStatus, safeName } from '@/lib/pipeline';
import { category } from '@/lib/categories';

// The agent asks what to do: which working folders to create, and the next folder to upload.
export const POST = handle(async (req) => {
  agentAuth(req);
  const b = await req.json().catch(() => ({}));
  if (b.version) setSetting('agent_version', String(b.version));
  if (b.host) setSetting('agent_host', String(b.host).slice(0, 80));
  const folders = q.all("SELECT local_name, name FROM products WHERE status IN ('requested','downloading','cleaning')").map((p) => p.local_name || safeName(p.name));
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
  return json({ root: getSetting('agent_root', 'D:\\Ops'), folders, job });
});
