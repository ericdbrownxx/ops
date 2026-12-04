import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dataDir, HttpError } from './db';

const DIR = () => { const d = path.join(dataDir(), 'files'); fs.mkdirSync(d, { recursive: true }); return d; };
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
export const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4', mkv: 'video/x-matroska',
};

// Saves an uploaded image; returns its stored file name.
export async function saveImage(file: File | null) {
  if (!file || typeof file === 'string' || !file.size) throw new HttpError(400, 'Choose an image');
  const fromName = (file.name.split('.').pop() || '').toLowerCase();
  const ext = EXT[file.type] || (MIME[fromName] ? (fromName === 'jpeg' ? 'jpg' : fromName) : '');
  if (!ext) throw new HttpError(400, 'Use a JPG, PNG, WEBP or GIF image');
  if (file.size > 15 * 1024 * 1024) throw new HttpError(400, 'Image is over 15 MB');
  const name = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(DIR(), name), Buffer.from(await file.arrayBuffer()));
  return name;
}

// Reference pictures / screen recordings attached to notes.
export const MAX_ATTACHMENT = 300 * 1024 * 1024;
export async function saveAttachment(file: File | null) {
  if (!file || typeof file === 'string' || !file.size) throw new HttpError(400, 'Choose a file');
  let ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'jpeg') ext = 'jpg';
  if (!MIME[ext]) throw new HttpError(400, `${file.name}: use an image (JPG, PNG, WEBP, GIF) or a video (MP4, MOV, WEBM, MKV)`);
  if (file.size > MAX_ATTACHMENT) throw new HttpError(400, `${file.name} is over 300 MB`);
  const name = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  const out = fs.createWriteStream(path.join(DIR(), name));
  const reader = (file.stream() as any).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()));
  }
  await new Promise((r, j) => out.end((e: any) => (e ? j(e) : r(null))));
  return { file: name, mime: MIME[ext], size: file.size };
}

export const filePath = (name: string) => (/^[a-f0-9]+\.\w+$/.test(name) ? path.join(DIR(), name) : '');

export function removeFile(name: string) {
  if (name && /^[a-f0-9]+\.\w+$/.test(name)) fs.rmSync(path.join(DIR(), name), { force: true });
}

export function readFile(name: string) {
  if (!/^[a-f0-9]+\.\w+$/.test(name)) return null;
  const p = path.join(DIR(), name);
  return fs.existsSync(p) ? fs.readFileSync(p) : null;
}

const sig = (name: string, exp: number) =>
  crypto.createHmac('sha256', process.env.SESSION_SECRET || 'dev-secret-change-me').update(`file:${name}:${exp}`).digest('hex').slice(0, 32);

// Link anyone can open for a while (n8n downloads the images from it when publishing).
export function signedUrl(name: string, hours = 2) {
  const exp = Date.now() + hours * 3600000;
  return `${(process.env.APP_URL || '').replace(/\/$/, '')}/api/files/${name}?e=${exp}&s=${sig(name, exp)}`;
}
export const checkSig = (name: string, e: string, s: string) => Number(e) > Date.now() && s === sig(name, Number(e));
