'use client';
import { useEffect, useState } from 'react';
import { api, Btn, Input, Label } from '@/components/ui';

// First run: create the admin account.
export default function Setup() {
  const [f, setF] = useState({ name: '', username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/setup').then((r) => { if (!r.needed) location.href = '/login'; }).catch(() => {}); }, []);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try { await api('/api/setup', { method: 'POST', body: f }); location.href = '/settings'; }
          catch (x: any) { setErr(x.message); setBusy(false); }
        }}
        className="w-full max-w-sm space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-7"
      >
        <h1 className="text-lg font-semibold">Create the admin account</h1>
        <p className="text-sm text-zinc-400">This only appears once. You'll add your VA's login afterwards in Settings.</p>
        <div><Label>Your name</Label><Input value={f.name} onChange={set('name')} /></div>
        <div><Label>Username</Label><Input autoComplete="username" value={f.username} onChange={set('username')} /></div>
        <div><Label>Password (8+ characters)</Label><Input type="password" autoComplete="new-password" value={f.password} onChange={set('password')} /></div>
        {err && <p className="text-sm text-red-400">{err}</p>}
        <Btn variant="primary" className="w-full" disabled={busy}>Create and log in</Btn>
      </form>
    </div>
  );
}
