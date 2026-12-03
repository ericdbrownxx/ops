'use client';
import { useEffect, useState } from 'react';
import { api, Btn, Input, Label } from '@/components/ui';

export default function Login() {
  const [pw, setPw] = useState('');
  const [user, setUser] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/login').then((r) => { if (r.setup) location.href = '/setup'; }).catch(() => {}); }, []);
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api('/api/login', { method: 'POST', body: { username: user, password: pw } });
            location.href = '/';
          } catch (x: any) {
            setErr(x.message);
            setBusy(false);
          }
        }}
        className="w-full max-w-sm space-y-5 rounded-xl border border-zinc-800 bg-zinc-900/60 p-7"
      >
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-violet-500 font-bold">O</span>
          <h1 className="text-lg font-semibold">Ops</h1>
        </div>
        <div>
          <Label>Username</Label>
          <Input autoFocus autoComplete="username" value={user} onChange={(e: any) => setUser(e.target.value)} />
        </div>
        <div>
          <Label>Password</Label>
          <Input type="password" autoComplete="current-password" value={pw} onChange={(e: any) => setPw(e.target.value)} />
        </div>
        {err && <p className="text-sm text-red-400">{err}</p>}
        <Btn variant="primary" className="w-full" disabled={busy}>Log in</Btn>
      </form>
    </div>
  );
}
