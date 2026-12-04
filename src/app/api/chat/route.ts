import { q, now, json, handle, HttpError } from '@/lib/db';
import { me } from '@/lib/users';
import { notify } from '@/lib/pipeline';
import { saveAttachment } from '@/lib/files';

// Team chat between the admin and the VA. ?after=<id> returns only newer messages (the page polls).
export const GET = handle(async (req) => {
  const u = await me(req);
  const after = Number(new URL(req.url).searchParams.get('after')) || 0;
  const rows = after
    ? q.all('SELECT * FROM messages WHERE id>? ORDER BY id LIMIT 500', after)
    : q.all('SELECT * FROM (SELECT * FROM messages ORDER BY id DESC LIMIT 300) ORDER BY id');
  q.run('UPDATE users SET chat_seen=? WHERE id=?', now(), u.id);
  const others = q.all('SELECT username, name, role, chat_seen FROM users WHERE active=1 AND id<>?', u.id);
  return json({ messages: rows, others });
});

// JSON { text } or multipart: text + file(s) (pictures / videos).
export const POST = handle(async (req) => {
  const u = await me(req);
  let text = '', files: File[] = [];
  if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
    const form = await req.formData();
    text = String(form.get('text') || '');
    files = form.getAll('file').filter((f) => typeof f !== 'string') as File[];
  } else text = String((await req.json().catch(() => ({}))).text || '');
  text = text.trim().slice(0, 5000);
  if (!text && !files.length) throw new HttpError(400, 'Write a message');
  const name = u.name || u.username;
  const t = now();
  const ins = (body: string, f?: { file: string; mime: string }, fname = '') =>
    q.run('INSERT INTO messages(user, name, text, file, file_name, mime, created_at) VALUES(?,?,?,?,?,?,?)', u.username, name, body, f?.file || '', fname, f?.mime || '', t);
  if (text) ins(text);
  for (const f of files) ins('', await saveAttachment(f), String(f.name).slice(0, 200));
  q.run('UPDATE users SET chat_seen=? WHERE id=?', t, u.id);
  // Telegram only when the other side isn't looking at the chat right now.
  const other = u.role === 'admin' ? 'va' : 'admin';
  const away = q.get('SELECT MAX(chat_seen) s FROM users WHERE role=? AND active=1', other)?.s || 0;
  if (t - away > 2 * 60000) notify(other, `💬 ${name}: ${text ? text.slice(0, 500) : `sent ${files.length} file(s)`}\n${(process.env.APP_URL || '').replace(/\/$/, '')}/chat`);
  return json({ ok: true });
});
