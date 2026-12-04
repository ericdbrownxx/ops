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
  const bottom = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await api(`/api/chat${last.current ? `?after=${last.current}` : ''}`);
      setOthers(r.others);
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
                <div className={cx('max-w-[85%] sm:max-w-[70%]')}>
                  {!grouped && <div className={cx('mb-0.5 text-xs text-zinc-500', mine && 'text-right')}>{mine ? 'You' : m.name} · {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>}
                  {m.file ? (
                    <button onClick={() => setBig(m)} className="block overflow-hidden rounded-xl border border-zinc-800">
                      {m.mime.startsWith('video/')
                        ? <div className="grid h-32 w-48 place-items-center bg-zinc-900 text-sm text-zinc-300">▶ {m.file_name}</div>
                        : <img src={`/api/files/${m.file}`} alt={m.file_name} className="max-h-64 max-w-full" />}
                    </button>
                  ) : (
                    <div className={cx('whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm', mine ? 'bg-violet-600 text-white' : 'bg-zinc-800 text-zinc-100')}>
                      <Linkify text={m.text} />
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
