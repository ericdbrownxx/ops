import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dataDir, HttpError } from './db';

const DIR = () => { const d = path.join(dataDir(), 'files'); fs.mkdirSync(d, { recursive: true }); return d; };
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
export const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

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
