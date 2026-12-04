import { q, json, handle, getSetting, setSetting, HttpError } from '@/lib/db';
import { me } from '@/lib/users';
import { bridge, bridgeKey, DEFAULT_BRIDGE } from '@/lib/bridge';
import { newAgentKey } from '@/lib/agent';
import { importSheets, scanDrive, mirror } from '@/lib/pipeline';

export const GET = handle(async (req) => {
  const u = await me(req, 'admin');
  const n = (k: string) => Number(getSetting(k, '0')) || null;
  return json({
    bridge_url: getSetting('bridge_url', DEFAULT_BRIDGE), bridge_key: bridgeKey(), bridge_ok: getSetting('bridge_ok') === '1',
    agent_root: getSetting('agent_root', 'D:\\!OPS'), agent_seen: n('agent_seen'), agent_key_created: n('agent_key_created'),
    agent_version: getSetting('agent_version'), agent_host: getSetting('agent_host'),
    mirror_on: getSetting('mirror_on', '1') === '1',
    last_scan: n('last_scan'), last_scan_error: getSetting('last_scan_error'), last_mirror: n('last_mirror'), last_mirror_error: getSetting('last_mirror_error'),
    products: q.get('SELECT COUNT(*) n FROM products').n,
    me: u,
  });
});

export const PUT = handle(async (req) => {
  await me(req, 'admin');
  const b = await req.json().catch(() => ({}));
  if (typeof b.bridge_url === 'string') {
    if (!/^https:\/\//.test(b.bridge_url)) throw new HttpError(400, 'The n8n webhook URL must start with https://');
    setSetting('bridge_url', b.bridge_url.trim());
    setSetting('bridge_ok', '0');
  }
  if (typeof b.agent_root === 'string' && b.agent_root.trim()) setSetting('agent_root', b.agent_root.trim().replace(/[\\/]+$/, ''));
  if (typeof b.mirror_on === 'boolean') setSetting('mirror_on', b.mirror_on ? '1' : '0');
  return json({ ok: true });
});

// { action: test_bridge | agent_key | import | scan | mirror | test_notify }
export const POST = handle(async (req) => {
  const u = await me(req, 'admin');
  const b = await req.json().catch(() => ({}));
  switch (b.action) {
    case 'test_bridge': {
      setSetting('bridge_ok', '0');
      const r = await bridge('ping', {}, 30000);
      if (!r.pong) throw new HttpError(502, 'n8n answered, but not with the expected reply. Is the "Ops bridge" workflow active?');
      setSetting('bridge_ok', '1');
      return json({ ok: true });
    }
    case 'agent_key': return json({ key: newAgentKey() });
    case 'import': return json(await importSheets(u.username));
    case 'scan': return json({ found: await scanDrive() });
    case 'mirror': {
      let n = 0, step;
      do { step = await mirror(); n += step; } while (step === 200);
      return json({ rows: n });
    }
    case 'test_notify': {
      if (!u.telegram_chat) throw new HttpError(400, 'Add your Telegram chat ID under Users first');
      await bridge('notify', { chatId: u.telegram_chat, text: '👋 Test from the Ops dashboard' }, 30000);
      return json({ ok: true });
    }
  }
  throw new HttpError(400, 'Unknown action');
});
