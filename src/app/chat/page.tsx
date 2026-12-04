'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMe } from '@/components/Shell';
import { api, Btn, Loading, ago, cx, toastErr } from '@/components/ui';

// Internal chat between the admin and the VA. Polls every 4 seconds; pictures and videos can be attached.
export default function Chat() {
  const me = useMe();
  const [msgs, setMsgs] = useState<any[] | null>(null);
  const [others, setOthers] = useState<any[]>([]);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState<any>(null);
  const last = useRef(0);
  const since = useRef(0);
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await api(`/api/chat${last.current ? `?after=${last.current}&since=${since.current}` : ''}`);
      setOthers(r.others);
      since.current = r.now;
      if (r.changed?.length) {
        const ch = new Map(r.changed.map((m: any) => [m.id, m]));
        setMsgs((m) => (m || []).map((x) => (ch.get(x.id) as any) || x));
      }
      if (r.messages.length || !last.current) {
        setMsgs((m) => (last.current ? [...(m || []), ...r.messages] : r.messages));
        if (r.messages.length) last.current = r.messages[r.messages.length - 1].id;
        window.dispatchEvent(new Event('chat-read'));
      }
    } catch {}
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [msgs?.length]);

  const send = async () => {
    if ((!text.trim() && !files.length) || busy) return;
    setBusy(true);
    try {
      if (files.length) {
        const fd = new FormData(); fd.append('text', text); files.forEach((f) => fd.append('file', f));
        await api('/api/chat', { method: 'POST', body: fd });
      } else await api('/api/chat', { method: 'POST', body: { text } as any });
      setText(''); setFiles([]); await load();
    } catch (e) { toastErr(e); }
    setBusy(false);
  };
  const saveEdit = async () => {
    if (!editing) return;
    try { await api(`/api/chat/${editing.id}`, { method: 'PATCH', body: { text: editing.text } as any }); setEditing(null); await load(); }
    catch (e) { toastErr(e); }
  };
  const del = async (m: any) => {
    if (!confirm('Delete this message?')) return;
    try { await api(`/api/chat/${m.id}`, { method: 'DELETE' }); await load(); } catch (e) { toastErr(e); }
  };
  if (!me || !msgs) return <Loading />;
  const online = others.filter((o) => Date.now() - (o.chat_seen || 0) < 60000);

  let lastDay = '';
  return (
    <div className="flex h-[calc(100dvh-7.5rem)] flex-col md:h-[calc(100dvh-4rem)]">
      <div className="mb-3 flex items-baseline justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Team chat</h1>
        <span className="text-xs text-zinc-500">{online.length ? `${online.map((o) => o.name || o.username).join(', ')} is here` : 'Others get a Telegram message when they are away'}</span>
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950/40 p-3">
        {!msgs.length && <p className="py-10 text-center text-sm text-zinc-500">No messages yet. Say hi 👋</p>}
        {msgs.map((m, i) => {
          const mine = m.user === me.user.username;
          const day = new Date(m.created_at).toDateString();
          const showDay = day !== lastDay; lastDay = day;
          const grouped = i > 0 && msgs[i - 1].user === m.user && m.created_at - msgs[i - 1].created_at < 5 * 60000 && !showDay;
          return (
            <div key={m.id}>
              {showDay && <div className="my-3 text-center text-xs text-zinc-600">{new Date(m.created_at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</div>}
              <div className={cx('flex', mine ? 'justify-end' : 'justify-start', !grouped && 'mt-2')}>
                <div className={cx('group flex max-w-[92%] items-center gap-2 sm:max-w-[78%]', mine && 'flex-row-reverse')}>
                <div className="min-w-0">
                  {/* (actions sit beside the bubble, inside the same hover area) */}
                  {!grouped && <div className={cx('mb-0.5 text-xs text-zinc-500', mine && 'text-right')}>{mine ? 'You' : m.name} · {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>}
                  {m.deleted_at ? (
                    <div className="rounded-2xl border border-dashed border-zinc-800 px-3 py-2 text-sm italic text-zinc-500">Message deleted</div>
                  ) : editing?.id === m.id ? (
                    <div className="w-72 max-w-full space-y-1">
                      <textarea autoFocus rows={3} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); } if (e.key === 'Escape') setEditing(null); }}
                        className="w-full rounded-lg border border-violet-500 bg-zinc-950 px-3 py-2 text-sm outline-none" />
                      <div className="flex justify-end gap-2 text-xs"><button onClick={() => setEditing(null)} className="text-zinc-400">Cancel</button><button onClick={saveEdit} className="text-violet-300">Save</button></div>
                    </div>
                  ) : m.file ? (
                    <button onClick={() => setBig(m)} className="block overflow-hidden rounded-xl border border-zinc-800">
                      {m.mime.startsWith('video/')
                        ? <div className="grid h-32 w-48 place-items-center bg-zinc-900 text-sm text-zinc-300">▶ {m.file_name}</div>
                        : <img src={`/api/files/${m.file}`} alt={m.file_name} className="max-h-64 max-w-full" />}
                    </button>
                  ) : (
                    <div className={cx('whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm', mine ? 'bg-violet-600 text-white' : 'bg-zinc-800 text-zinc-100')}>
                      <Linkify text={m.text} />
                      {m.edited_at && <span className={cx('ml-1 text-[10px]', mine ? 'text-white/60' : 'text-zinc-500')}>(edited)</span>}
                    </div>
                  )}
                </div>
                {!m.deleted_at && (mine || me.user.role === 'admin') && editing?.id !== m.id && (
                  <div className="flex shrink-0 gap-1 self-end opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                    {mine && !m.file && <button title="Edit" onClick={() => setEditing({ id: m.id, text: m.text })} className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-sm text-zinc-200 hover:bg-zinc-700">✎ Edit</button>}
                    <button title="Delete" onClick={() => del(m)} className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-sm text-red-300 hover:bg-zinc-700">🗑</button>
                  </div>
                )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      {files.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {files.map((f, i) => (
            <span key={i} className="rounded-md bg-zinc-800 px-2 py-1">📎 {f.name} <button className="ml-1 text-zinc-400" onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button></span>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-end gap-2"
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setFiles([...files, ...Array.from(e.dataTransfer.files)]); }}>
        <button onClick={() => fileRef.current?.click()} title="Attach pictures or videos" className="rounded-lg border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800">📎</button>
        <input ref={fileRef} type="file" multiple accept="image/*,video/*" className="hidden" onChange={(e) => { setFiles([...files, ...Array.from(e.target.files || [])]); e.target.value = ''; }} />
        <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder="Message… (Enter to send, Shift+Enter for a new line)"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
          onPaste={(e) => { const f = Array.from(e.clipboardData.files); if (f.length) { e.preventDefault(); setFiles([...files, ...f]); } }}
          className="max-h-40 min-h-[2.5rem] flex-1 resize-y rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-violet-500" />
        <Btn variant="primary" disabled={busy || (!text.trim() && !files.length)} onClick={send}>{busy ? '…' : 'Send'}</Btn>
      </div>

      {big && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" onClick={() => setBig(null)}>
          <div className="max-h-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            {big.mime.startsWith('video/')
              ? <video src={`/api/files/${big.file}`} controls autoPlay className="max-h-[80vh] max-w-full rounded-lg" />
              : <img src={`/api/files/${big.file}`} alt={big.file_name} className="max-h-[80vh] max-w-full rounded-lg" />}
            <div className="mt-2 flex justify-between text-xs text-zinc-400"><span>{big.file_name} · {big.name} · {ago(big.created_at)}</span>
              <a href={`/api/files/${big.file}`} target="_blank" className="underline">Open full size</a></div>
          </div>
        </div>
      )}
    </div>
  );
}

// Links stay clickable; links to products in this app open in the same tab.
function Linkify({ text }: { text: string }) {
  const parts = String(text || '').split(/(https?:\/\/[^\s]+)/g);
  return <>{parts.map((s, i) => /^https?:\/\//.test(s)
    ? <a key={i} href={s} target={s.includes(location.host) ? undefined : '_blank'} className="underline decoration-white/40 underline-offset-2">{s.replace(/^https?:\/\//, '')}</a>
    : <span key={i}>{s}</span>)}</>;
}
