'use client';
import { useState } from 'react';
import { useMe } from '@/components/Shell';
import { api, Badge, Btn, Card, Input, Label, Loading, PageHeader, Select, Toggle, toast, toastErr, useLoad, ago, fmtDate } from '@/components/ui';

export default function Settings() {
  const me = useMe();
  const { data, reload } = useLoad<any>(me?.user.role === 'admin' ? '/api/settings' : null);
  if (me && me.user.role !== 'admin') return <p className="text-sm text-zinc-400">Only the admin can open Settings.</p>;
  if (!data) return <Loading />;
  const post = async (body: any, ok?: (r: any) => string) => {
    try { const r = await api('/api/settings', { method: 'POST', body }); if (ok) toast(ok(r)); reload(); return r; } catch (e) { toastErr(e); reload(); }
  };
  return (
    <div className="max-w-4xl">
      <PageHeader title="Settings" />
      <Bridge data={data} post={post} reload={reload} />
      <Agent data={data} post={post} reload={reload} />
      <Users />
      <DataCard data={data} post={post} reload={reload} />
    </div>
  );
}

function Bridge({ data, post, reload }: any) {
  const [url, setUrl] = useState(data.bridge_url);
  const [show, setShow] = useState(false);
  return (
    <Card className="mb-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">n8n connection {data.bridge_ok ? <Badge tone="green">connected</Badge> : <Badge tone="amber">not connected</Badge>}</h2>
        <Btn variant="primary" onClick={() => post({ action: 'test_bridge' }, () => 'n8n connected')}>Test connection</Btn>
      </div>
      <p className="mt-1 text-sm text-zinc-400">n8n does the Google Drive, Sheets, WordPress, AI and Telegram work (the "Ops bridge" workflow). Copy the key below into the n8n credential <b>"Ops bridge key"</b> (header <code>X-Ops-Key</code>), then test.</p>
      <div className="mt-4 grid gap-3">
        <div><Label>Webhook URL</Label>
          <div className="flex gap-2"><Input value={url} onChange={(e: any) => setUrl(e.target.value)} />
            <Btn onClick={async () => { try { await api('/api/settings', { method: 'PUT', body: { bridge_url: url } }); toast('Saved'); reload(); } catch (e) { toastErr(e); } }}>Save</Btn></div></div>
        <div><Label>Bridge key</Label>
          <div className="flex gap-2"><Input readOnly value={show ? data.bridge_key : '•'.repeat(32)} />
            <Btn onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</Btn>
            <Btn onClick={() => { navigator.clipboard.writeText(data.bridge_key); toast('Copied'); }}>Copy</Btn></div></div>
      </div>
    </Card>
  );
}

function Agent({ data, post, reload }: any) {
  const [root, setRoot] = useState(data.agent_root);
  const [key, setKey] = useState('');
  const online = data.agent_seen && Date.now() - data.agent_seen < 5 * 60000;
  return (
    <Card className="mb-6 p-5">
      <h2 className="font-medium">Upload agent (PC) {data.agent_key_created ? (online ? <Badge tone="green">online</Badge> : <Badge tone="amber">last seen {ago(data.agent_seen)}</Badge>) : <Badge>not set up</Badge>}</h2>
      <p className="mt-1 text-sm text-zinc-400">
        The small program on the PC that creates the working folders and uploads cleaned folders to Google Drive with rclone. Setup steps are in <code>agent/README.md</code> in the repository.
        {data.agent_version && <> Running version {data.agent_version}{data.agent_host ? ` on ${data.agent_host}` : ''}.</>}
      </p>
      <div className="mt-4 grid gap-3">
        <div><Label>Working folder on the PC</Label>
          <div className="flex gap-2"><Input value={root} onChange={(e: any) => setRoot(e.target.value)} />
            <Btn onClick={async () => { try { await api('/api/settings', { method: 'PUT', body: { agent_root: root } }); toast('Saved'); reload(); } catch (e) { toastErr(e); } }}>Save</Btn></div>
          <p className="mt-1 text-xs text-zinc-500">Products are cleaned in <code>{data.agent_root}\Cleaning\&lt;name&gt;</code> and moved to <code>{data.agent_root}\Uploaded\&lt;name&gt;</code> after upload.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Btn onClick={async () => { if (data.agent_key_created && !confirm('Create a new agent key? The PC agent stops working until you put the new key in its agent.json.')) return; const r = await post({ action: 'agent_key' }); if (r) setKey(r.key); }}>
            {data.agent_key_created ? 'Create new agent key' : 'Create agent key'}</Btn>
          {data.agent_key_created && <span className="text-xs text-zinc-500">Key created {fmtDate(data.agent_key_created)}</span>}
        </div>
        {key && (
          <div className="rounded-lg border border-amber-700/50 bg-amber-950/20 p-3 text-sm">
            <div className="mb-2 text-amber-300">Copy it now into <code>agent.json</code> on the PC ("key"). It won't be shown again.</div>
            <div className="flex gap-2"><code className="flex-1 break-all rounded bg-zinc-900 px-2 py-1.5 text-xs">{key}</code><Btn size="sm" onClick={() => { navigator.clipboard.writeText(key); toast('Copied'); }}>Copy</Btn></div>
          </div>
        )}
      </div>
    </Card>
  );
}

function Users() {
  const { data, reload } = useLoad<any>('/api/users');
  const [f, setF] = useState({ username: '', name: '', password: '', role: 'va', telegram_chat: '' });
  if (!data) return null;
  const patch = async (id: number, body: any, msg: string) => { try { const r = await api(`/api/users/${id}`, { method: 'PATCH', body }); toast(msg); if (r.relogin) location.href = '/login'; reload(); } catch (e) { toastErr(e); } };
  return (
    <Card className="mb-6 p-5">
      <h2 className="font-medium">Users</h2>
      <p className="mt-1 text-sm text-zinc-400">The VA sees the queue, download links, images and uploads, but no prices, descriptions or site settings. For Telegram alerts, each person messages the bot once, then you add their chat ID here (send <code>/start</code> to <b>@userinfobot</b> to find it).</p>
      <div className="mt-4 divide-y divide-zinc-800 rounded-lg border border-zinc-800">
        {data.users.map((u: any) => (
          <div key={u.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
            <div className="min-w-40"><b>{u.name || u.username}</b> <span className="text-zinc-500">@{u.username}</span> <Badge tone={u.role === 'admin' ? 'violet' : 'blue'}>{u.role === 'admin' ? 'Admin' : 'VA'}</Badge>{!u.active && <Badge tone="red">disabled</Badge>}</div>
            <div className="flex flex-1 items-center gap-2">
              <Input className="max-w-44" placeholder="Telegram chat ID" defaultValue={u.telegram_chat} onBlur={(e: any) => e.target.value !== u.telegram_chat && patch(u.id, { telegram_chat: e.target.value }, 'Telegram saved')} />
            </div>
            <div className="flex gap-2">
              <Btn size="sm" onClick={() => { const pw = prompt(`New password for ${u.username} (8+ characters)`); if (pw) patch(u.id, { password: pw }, 'Password changed'); }}>Password</Btn>
              <Btn size="sm" variant="ghost" onClick={() => patch(u.id, { active: !u.active }, u.active ? 'Disabled' : 'Enabled')}>{u.active ? 'Disable' : 'Enable'}</Btn>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-6">
        <Input className="sm:col-span-1" placeholder="Name" value={f.name} onChange={(e: any) => setF({ ...f, name: e.target.value })} />
        <Input className="sm:col-span-1" placeholder="Username" value={f.username} onChange={(e: any) => setF({ ...f, username: e.target.value })} />
        <Input className="sm:col-span-1" type="password" placeholder="Password" value={f.password} onChange={(e: any) => setF({ ...f, password: e.target.value })} />
        <Input className="sm:col-span-1" placeholder="Telegram chat ID" value={f.telegram_chat} onChange={(e: any) => setF({ ...f, telegram_chat: e.target.value })} />
        <Select className="sm:col-span-1" value={f.role} onChange={(e: any) => setF({ ...f, role: e.target.value })}><option value="va">VA</option><option value="admin">Admin</option></Select>
        <Btn variant="primary" onClick={async () => { try { await api('/api/users', { method: 'POST', body: f }); toast('User added'); setF({ username: '', name: '', password: '', role: 'va', telegram_chat: '' }); reload(); } catch (e) { toastErr(e); } }}>Add user</Btn>
      </div>
    </Card>
  );
}

function DataCard({ data, post, reload }: any) {
  const [busy, setBusy] = useState('');
  const run = async (action: string, msg: (r: any) => string) => { setBusy(action); await post({ action }, msg); setBusy(''); };
  return (
    <Card className="mb-6 p-5">
      <h2 className="font-medium">Data and sync</h2>
      <div className="mt-4 space-y-4 text-sm">
        <Row title="Import from Google Sheets" sub={`Brings in every row of DGP AUTOMATION V2 → Archive v2 and the VA sheet, merged by product name. Products already here are skipped, so it is safe to run again. ${data.products} products in the dashboard now.`}>
          <Btn disabled={!data.bridge_ok || !!busy} onClick={() => confirm('Import all products from the two Google Sheets?') && run('import', (r) => `Imported ${r.added} products (${r.skipped} skipped)`)}>{busy === 'import' ? 'Importing…' : 'Import'}</Btn>
        </Row>
        <Row title="Check Google Drive now" sub={`Runs every 10 minutes: products whose folder already exists in their category folder on Drive move to "uploaded". Last run ${ago(data.last_scan)}.${data.last_scan_error ? ` Last error: ${data.last_scan_error}` : ''}`}>
          <Btn disabled={!data.bridge_ok || !!busy} onClick={() => run('scan', (r) => `${r.found} found on Drive`)}>{busy === 'scan' ? 'Checking…' : 'Check now'}</Btn>
        </Row>
        <Row title="Copy to Google Sheet" sub={`Keeps a read-only copy in the "Ops mirror" tab of DGP AUTOMATION V2 every 15 minutes. Last run ${ago(data.last_mirror)}.${data.last_mirror_error ? ` Last error: ${data.last_mirror_error}` : ''}`}>
          <div className="flex items-center gap-3">
            <Toggle checked={data.mirror_on} onChange={async (v: boolean) => { await api('/api/settings', { method: 'PUT', body: { mirror_on: v } }); reload(); }} />
            <Btn disabled={!data.bridge_ok || !!busy} onClick={() => run('mirror', (r) => `${r.rows} rows copied`)}>{busy === 'mirror' ? 'Copying…' : 'Copy now'}</Btn>
          </div>
        </Row>
        <Row title="Test Telegram" sub="Sends a test message to your own chat ID.">
          <Btn disabled={!data.bridge_ok} onClick={() => post({ action: 'test_notify' }, () => 'Sent. Check Telegram.')}>Send test</Btn>
        </Row>
      </div>
    </Card>
  );
}

const Row = ({ title, sub, children }: any) => (
  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/70 pb-4 last:border-0 last:pb-0">
    <div className="max-w-xl"><div className="font-medium">{title}</div><div className="text-zinc-400">{sub}</div></div>
    {children}
  </div>
);
