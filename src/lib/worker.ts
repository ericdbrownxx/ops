import { q, now, getSetting, setSetting } from './db';
import { runDescribe, scanDrive, mirror, block, notify } from './pipeline';

const g = globalThis as any;
let busy = false;

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const ready = getSetting('bridge_ok') === '1';
    if (ready) {
      // One AI description at a time.
      const d = q.get("SELECT id FROM products WHERE desc_status='queued' ORDER BY id LIMIT 1");
      if (d) await runDescribe(d.id);
      const t = now();
      if (t - Number(getSetting('last_scan', '0')) > 10 * 60000) {
        setSetting('last_scan', String(t));
        await scanDrive().catch((e) => setSetting('last_scan_error', e.message));
      }
      if (getSetting('mirror_on', '1') === '1' && t - Number(getSetting('last_mirror', '0')) > 15 * 60000) {
        setSetting('last_mirror', String(t));
        await mirror().catch((e) => setSetting('last_mirror_error', e.message));
      }
    }
    // Publishing interrupted by a restart.
    for (const p of q.all("SELECT id FROM products WHERE status='publishing' AND updated_at < ?", now() - 20 * 60000))
      block(p.id, 'system', 'Publishing was interrupted (app restarted?). Check the sites, then approve again.');
    // Upload agent silent while uploads are waiting: tell the admin once an hour.
    const seen = Number(getSetting('agent_seen', '0'));
    const waiting = q.get("SELECT COUNT(*) n FROM products WHERE status IN ('cleaned','uploading')").n;
    if (waiting && now() - seen > 15 * 60000 && now() - Number(getSetting('agent_alerted', '0')) > 3600000) {
      setSetting('agent_alerted', String(now()));
      notify('admin', `⚠️ The upload agent on the PC hasn't checked in for ${seen ? Math.round((now() - seen) / 60000) + ' minutes' : 'a while'} and ${waiting} upload(s) are waiting.`);
    }
  } catch (e) {
    console.error('worker:', e);
  } finally {
    busy = false;
  }
}

export function startWorker() {
  if (g.__opsWorker) return;
  g.__opsWorker = setInterval(tick, 30000);
  setTimeout(tick, 5000);
}
