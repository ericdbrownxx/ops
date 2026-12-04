import path from 'node:path';
import fs from 'node:fs';

// node:sqlite is built into Node 22.13+; loaded via getBuiltinModule so the bundler leaves it alone.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT DEFAULT '', role TEXT NOT NULL,
  pass TEXT NOT NULL, ver INTEGER DEFAULT 1, active INTEGER DEFAULT 1, telegram_chat TEXT DEFAULT '', created_at INTEGER);
CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, features_url TEXT DEFAULT '', source_url TEXT DEFAULT '',
  category TEXT DEFAULT '', type TEXT DEFAULT 'Course', price TEXT DEFAULT '', sale_price TEXT DEFAULT '',
  size_gb TEXT DEFAULT '', internal_link TEXT DEFAULT '', description TEXT DEFAULT '', meta_title TEXT DEFAULT '',
  meta_desc TEXT DEFAULT '', sites TEXT DEFAULT 'both',
  status TEXT NOT NULL DEFAULT 'requested', prev_status TEXT, blocker TEXT DEFAULT '', va_note TEXT DEFAULT '', admin_note TEXT DEFAULT '',
  local_name TEXT DEFAULT '', drive_folder_id TEXT DEFAULT '', drive_url TEXT DEFAULT '',
  thumb_file TEXT DEFAULT '', proof_file TEXT DEFAULT '', fix_pending INTEGER DEFAULT 0,
  desc_status TEXT DEFAULT '', desc_error TEXT DEFAULT '',
  up_bytes INTEGER DEFAULT 0, up_total INTEGER DEFAULT 0, up_speed INTEGER DEFAULT 0, up_eta INTEGER, up_beat INTEGER, up_error TEXT DEFAULT '',
  memoja_id TEXT DEFAULT '', memoja_url TEXT DEFAULT '', plotos_id TEXT DEFAULT '', plotos_url TEXT DEFAULT '', publish_note TEXT DEFAULT '',
  source TEXT DEFAULT 'app', created_at INTEGER, updated_at INTEGER, published_at INTEGER, mirrored_at INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS products_status ON products(status);
CREATE UNIQUE INDEX IF NOT EXISTS products_name ON products(lower(name));
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY, product_id INTEGER, user TEXT, text TEXT, created_at INTEGER);
CREATE INDEX IF NOT EXISTS events_p ON events(product_id, id);
`;

const g = globalThis as any;

export const dataDir = () => process.env.DATA_DIR || path.join(process.cwd(), 'data');

export function db() {
  if (g.__opsDb) return g.__opsDb;
  const { DatabaseSync } = (process as any).getBuiltinModule('node:sqlite');
  fs.mkdirSync(dataDir(), { recursive: true });
  const d = new DatabaseSync(path.join(dataDir(), 'ops.db'));
  d.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  d.exec(SCHEMA);
  migrate(d);
  g.__opsDb = d;
  return d;
}

// v2: statuses Pending / Cleaning / Ready to upload / Uploading / Flagged / Ready to publish.
// "downloading" folds into cleaning; "uploaded" (missing items) becomes an automatic flag.
function migrate(d: any) {
  const cols = new Set(d.prepare('PRAGMA table_info(products)').all().map((c: any) => c.name));
  const add = (c: string, def: string) => { if (!cols.has(c)) d.exec(`ALTER TABLE products ADD COLUMN ${c} ${def}`); };
  add('flag_auto', 'INTEGER DEFAULT 0');      // 1 = flagged by the checks (clears by itself), 0 = flagged by a person
  add('priority', 'INTEGER DEFAULT 0');
  add('note_unseen', 'INTEGER DEFAULT 0');    // VA note / attachment the admin hasn't opened yet
  add('note_at', 'INTEGER');
  add('publish_started', 'INTEGER');          // set when the publish queue hands it to n8n
  add('cancel_note', "TEXT DEFAULT ''");      // why it was cancelled (kept for future reference)
  const ucols = new Set(d.prepare('PRAGMA table_info(users)').all().map((c: any) => c.name));
  if (!ucols.has('chat_seen')) d.exec('ALTER TABLE users ADD COLUMN chat_seen INTEGER DEFAULT 0');
  d.exec(`CREATE TABLE IF NOT EXISTS messages(
    id INTEGER PRIMARY KEY, user TEXT, name TEXT, text TEXT, product_id INTEGER,
    file TEXT DEFAULT '', file_name TEXT DEFAULT '', mime TEXT DEFAULT '', created_at INTEGER);`);
  add('proof_extra', "TEXT DEFAULT '[]'");    // more proof images after proof_file (JSON list of stored file names)
  const mcols = new Set(d.prepare('PRAGMA table_info(messages)').all().map((c: any) => c.name));
  if (!mcols.has('edited_at')) d.exec('ALTER TABLE messages ADD COLUMN edited_at INTEGER');
  if (!mcols.has('deleted_at')) d.exec('ALTER TABLE messages ADD COLUMN deleted_at INTEGER');
  // The working folder moved from D:\Ops to D:\!OPS (sorts first on the disk).
  d.prepare("UPDATE settings SET value=? WHERE key='agent_root' AND lower(value) IN ('d:\\ops', 'd:ops')").run('D:\\!OPS');
  d.exec(`CREATE TABLE IF NOT EXISTS attachments(
    id INTEGER PRIMARY KEY, product_id INTEGER, file TEXT, name TEXT, mime TEXT, size INTEGER, user TEXT, created_at INTEGER);
    CREATE INDEX IF NOT EXISTS attachments_p ON attachments(product_id);`);
  const v = d.prepare("SELECT value FROM settings WHERE key='schema_v'").get()?.value;
  if (v !== '2') {
    d.exec(`UPDATE products SET status='cleaning' WHERE status='downloading';
      UPDATE products SET prev_status='cleaning' WHERE prev_status='downloading';
      UPDATE products SET status='blocked', flag_auto=1, prev_status='review', blocker='Missing items' WHERE status='uploaded';
      UPDATE products SET prev_status='review' WHERE prev_status='uploaded';
      UPDATE products SET status='blocked', flag_auto=0, prev_status='review', blocker='Sent back: ' || admin_note WHERE fix_pending=1 AND status IN ('blocked','review');
      UPDATE products SET fix_pending=0;
      UPDATE products SET publish_started=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE status='publishing';
      INSERT INTO settings(key,value) VALUES('schema_v','2') ON CONFLICT(key) DO UPDATE SET value='2';`);
    d.exec("INSERT INTO settings(key,value) VALUES('reevaluate','1') ON CONFLICT(key) DO UPDATE SET value='1'");
  }
}

const clean = (v: any) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);

export const q = {
  all: (sql: string, ...p: any[]): any[] => db().prepare(sql).all(...p.map(clean)),
  get: (sql: string, ...p: any[]): any => db().prepare(sql).get(...p.map(clean)),
  run: (sql: string, ...p: any[]): { changes: number; id: number } => {
    const r = db().prepare(sql).run(...p.map(clean));
    return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
  },
};

export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec('BEGIN');
  try {
    const r = fn();
    d.exec('COMMIT');
    return r;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}

export const now = () => Date.now();

export function getSetting(key: string, fallback = '') {
  return q.get('SELECT value FROM settings WHERE key=?', key)?.value ?? fallback;
}
export function setSetting(key: string, value: string) {
  q.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, value);
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}

export const json = (data: any, status = 200) => Response.json(data, { status });

// Wrap a route handler so thrown errors come back as { error } JSON.
export function handle(fn: (req: Request, ctx: any) => Promise<Response>) {
  return async (req: Request, ctx: any) => {
    try {
      return await fn(req, ctx);
    } catch (e: any) {
      if (!e?.status || e.status >= 500) console.error(e);
      return json({ error: e?.message || 'Something went wrong' }, e?.status || 500);
    }
  };
}
