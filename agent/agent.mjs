// Ops upload agent: runs on the PC where products are cleaned.
//  - watches <root>\Cleaning: a folder named like the product, holding a proof + thumbnail and no longer changing, is uploaded by itself
//  - uploads folders marked "Cleaned" in the dashboard to their Google Drive category folder (rclone: chunked, resumable)
//  - reports live progress, verifies the upload, then moves the folder to <root>\Uploaded\<Product Name>
// Needs Node 18+ and rclone with a Google Drive remote. Settings in agent.json next to this file.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const VERSION = '1.2.0';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'agent.json'), 'utf8'));
const APP = String(cfg.app || '').replace(/\/$/, '');
const RCLONE = cfg.rclone || 'rclone';
const REMOTE = cfg.remote || 'gdrive';
const TRANSFERS = String(cfg.transfers || 4);
const POLL_MS = (cfg.pollSeconds || 20) * 1000;
const IMG = /\.(jpe?g|png|webp|gif)$/i;
const LOG = path.join(HERE, 'agent.log');

function log(...a) {
  const line = `[${new Date().toISOString().replace('T', ' ').slice(0, 19)}] ${a.join(' ')}`;
  console.log(line);
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 5e6) fs.renameSync(LOG, LOG + '.old');
    fs.appendFileSync(LOG, line + '\n');
  } catch {}
}

async function call(p, body, form) {
  const r = await fetch(APP + p, {
    method: 'POST',
    headers: form ? { Authorization: `Bearer ${cfg.key}` } : { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: form || JSON.stringify(body || {}),
    signal: AbortSignal.timeout(60000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p}: ${r.status} ${j.error || ''}`);
  return j;
}

function run(args, onLine) {
  return new Promise((resolve) => {
    // (an .mjs path runs through node: used for testing without a real rclone)
    const ch = /\.m?js$/.test(RCLONE) ? spawn(process.execPath, [RCLONE, ...args], { windowsHide: true }) : spawn(RCLONE, args, { windowsHide: true });
    let out = '', errLines = [];
    ch.stdout.on('data', (d) => { out += d; });
    let buf = '';
    ch.stderr.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        let j = null; try { j = JSON.parse(line); } catch {}
        if (j && (j.level === 'error' || j.level === 'critical')) errLines.push(j.msg || line);
        else if (!j && /ERROR|Failed/i.test(line)) errLines.push(line);
        errLines = errLines.slice(-5);
        onLine?.(j, line);
      }
    });
    ch.on('error', (e) => resolve({ code: -1, out, err: `Could not start rclone (${e.message}). Is it installed and in PATH?`, child: ch }));
    ch.on('close', (code) => resolve({ code, out, err: errLines.join(' | ') }));
    run.child = ch;
  });
}

function walk(dir, exclude = new Set()) {
  let bytes = 0, files = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = walk(p, exclude); bytes += r.bytes; files += r.files; }
    else if (!exclude.has(p)) { bytes += fs.statSync(p).size; files++; }
  }
  return { bytes, files };
}

const norm = (s) => String(s).toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/g, '');
const globEscape = (s) => s.replace(/[\\*?[\]{}]/g, (c) => '\\' + c);

async function sendImage(id, kind, file) {
  const fd = new FormData();
  fd.append('id', String(id));
  fd.append('kind', kind);
  fd.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
  await call('/api/agent/image', null, fd);
  log(`  ${kind} image sent: ${path.basename(file)}`);
}

let busy = false;

async function upload(root, job) {
  const local = path.join(root, 'Cleaning', job.localName);
  const fail = (error) => { log(`  FAILED: ${error}`); return call('/api/agent/done', { id: job.id, ok: false, error }); };
  log(`Upload: ${job.name}`);
  if (!fs.existsSync(local)) return fail(`Folder not found on the PC: ${local}`);

  // Thumbnail / proof image at the top of the folder or one folder down (unzipped folders are often nested):
  // sent to the dashboard and kept out of the Drive upload.
  const exclude = new Set(), excludeArgs = [], sent = new Set();
  const dirs = [['', local], ...fs.readdirSync(local, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => [e.name + '/', path.join(local, e.name)])];
  for (const [rel, dir] of dirs) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!e.isFile() || !IMG.test(e.name)) continue;
      const n = norm(e.name), full = path.join(dir, e.name);
      const kind = n.includes('proof') ? 'proof' : (n === norm(job.localName) || n === norm(job.name) || n === 'thumbnail' || n === 'thumb') ? 'thumb' : null;
      if (!kind) continue;
      exclude.add(full);
      excludeArgs.push('--exclude', '/' + globEscape(rel + e.name));
      if (sent.has(kind)) continue;
      sent.add(kind);
      if ((kind === 'proof' && job.needProof) || (kind === 'thumb' && job.needThumb)) await sendImage(job.id, kind, full).catch((x) => log(`  image upload failed: ${x.message}`));
    }
  }
  const size = walk(local, exclude);
  if (!size.files) return fail(`The folder is empty: ${local}`);
  log(`  ${size.files} files, ${(size.bytes / 1e9).toFixed(2)} GB`);

  const parent = `${REMOTE},root_folder_id=${job.categoryFolderId}:`;
  const dest = parent + job.localName;
  let last = 0, cancelled = false;
  const r = await run(['copy', local, dest, '--transfers', TRANSFERS, '--checkers', '8', '--drive-chunk-size', '64M',
    '--retries', '5', '--low-level-retries', '20', '--stats', '5s', '--use-json-log', '-v', ...excludeArgs], (j) => {
    if (!j?.stats || Date.now() - last < 5000) return;
    last = Date.now();
    const s = j.stats;
    call('/api/agent/progress', { id: job.id, bytes: s.bytes, total: s.totalBytes || size.bytes, speed: s.speed, eta: s.eta })
      .then((x) => { if (x.cancel && !cancelled) { cancelled = true; log('  cancelled from the dashboard'); run.child?.kill(); } })
      .catch(() => {});
  });
  if (cancelled) return;
  if (r.code !== 0) return fail(`rclone exited with code ${r.code}: ${r.err || 'see agent.log'}`);

  // Folder ID on Drive + check that everything arrived.
  const ls = await run(['lsjson', parent, '--dirs-only']);
  let id = '';
  try { id = (JSON.parse(ls.out).find((x) => x.Name === job.localName) || {}).ID || ''; } catch {}
  if (!id) return fail(`Uploaded, but the Drive folder "${job.localName}" was not found afterwards. ${ls.err || ''}`);
  const sz = await run(['size', dest, '--json']);
  let remote = { bytes: 0, count: 0 };
  try { remote = JSON.parse(sz.out); } catch {}
  if (remote.bytes < size.bytes || remote.count < size.files)
    return fail(`Drive has ${remote.count} files / ${(remote.bytes / 1e9).toFixed(2)} GB but the PC folder has ${size.files} / ${(size.bytes / 1e9).toFixed(2)} GB. Retry the upload.`);

  await call('/api/agent/done', { id: job.id, ok: true, folderId: id, bytes: remote.bytes, files: remote.count });
  log(`  done: ${remote.count} files on Drive (folder ${id})`);

  moveLater(root, job.localName);
}

// Move to Uploaded (kept until you delete it by hand). If Windows blocks it (folder open in Explorer), retry on every poll.
const PENDING = path.join(HERE, 'pending-moves.json');
const pending = () => { try { return JSON.parse(fs.readFileSync(PENDING, 'utf8')); } catch { return []; } };
function moveLater(root, name) {
  const list = pending();
  if (!list.includes(name)) list.push(name);
  fs.writeFileSync(PENDING, JSON.stringify(list));
  movePending(root);
}
function movePending(root) {
  const left = [];
  for (const name of pending()) {
    const from = path.join(root, 'Cleaning', name);
    if (!fs.existsSync(from)) continue;
    try {
      fs.mkdirSync(path.join(root, 'Uploaded'), { recursive: true });
      let to = path.join(root, 'Uploaded', name);
      if (fs.existsSync(to)) to += ` (${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')})`;
      fs.renameSync(from, to);
      log(`Moved to ${to}`);
    } catch (e) {
      left.push(name);
      if (!movePending.warned?.has(name)) { (movePending.warned ||= new Set()).add(name); log(`Could not move "${name}" yet (close it in File Explorer); will keep trying: ${e.message}`); }
    }
  }
  fs.writeFileSync(PENDING, JSON.stringify(left));
}

// Folders the VA puts in Cleaning start uploading by themselves once they hold a proof image and a
// thumbnail and have not changed (size / file count) for STABLE_MS, so a copy still in progress is never uploaded.
const STABLE_MS = (cfg.readyMinutes ?? 5) * 60000;
const seen = new Map(); // folder -> { sig, since }
const warnedUnmatched = new Set();
let lastScan = 0;

function hasImages(dir, name) {
  let proof = false, thumb = false;
  const dirs = [dir, ...fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name))];
  for (const d of dirs) for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (!e.isFile() || !IMG.test(e.name)) continue;
    const n = norm(e.name);
    if (n.includes('proof')) proof = true;
    else if (n === norm(name) || n === 'thumbnail' || n === 'thumb') thumb = true;
  }
  return proof && thumb;
}

function readyFolders(root) {
  if (Date.now() - lastScan < 60000) return [];
  lastScan = Date.now();
  const base = path.join(root, 'Cleaning');
  if (!fs.existsSync(base)) { fs.mkdirSync(base, { recursive: true }); return []; }
  const waitingMove = new Set(pending());
  const ready = [], present = new Set();
  for (const e of fs.readdirSync(base, { withFileTypes: true })) {
    if (!e.isDirectory() || waitingMove.has(e.name)) continue;
    present.add(e.name);
    try {
      const dir = path.join(base, e.name);
      if (!hasImages(dir, e.name)) { seen.delete(e.name); continue; }
      const s = walk(dir), sig = `${s.files}:${s.bytes}`;
      const prev = seen.get(e.name);
      if (!prev || prev.sig !== sig) { seen.set(e.name, { sig, since: Date.now() }); continue; }
      if (s.files && Date.now() - prev.since >= STABLE_MS) ready.push(e.name);
    } catch {}
  }
  for (const k of seen.keys()) if (!present.has(k)) seen.delete(k);
  return ready;
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const root0 = cfg.root || 'D:\\Ops';
    const ready = readyFolders(root0);
    const r = await call('/api/agent/poll', { version: VERSION, host: os.hostname(), busy: false, ready });
    const root = cfg.root || r.root;
    movePending(root);
    for (const f of ready) if (!(r.unmatched || []).includes(f)) seen.delete(f);
    for (const f of r.unmatched || []) {
      if (!warnedUnmatched.has(f)) { warnedUnmatched.add(f); log(`"${f}" is ready but no open product has that name: rename the folder to the product name.`); }
    }
    if (r.job) await upload(root, r.job);
  } catch (e) {
    log(`Error: ${e.message}`);
  } finally {
    busy = false;
  }
}

if (!APP || !cfg.key) { console.error('Set "app" and "key" in agent.json'); process.exit(1); }
log(`Ops agent ${VERSION} started → ${APP} (rclone remote "${REMOTE}")`);
// Heartbeat while a long upload runs, so the dashboard shows the PC as online.
setInterval(() => { if (busy) call('/api/agent/poll', { version: VERSION, host: os.hostname(), busy: true }).catch(() => {}); }, 60000);
tick();
setInterval(tick, POLL_MS);
