// Calls the n8n "Ops bridge" workflow. n8n keeps the Google Drive / Sheets, WordPress, Firecrawl, Gemini
// and Telegram credentials; this app only sends it what to do.
import crypto from 'node:crypto';
import { getSetting, setSetting, HttpError } from './db';

export const DEFAULT_BRIDGE = 'https://n8.mambadgp.com/webhook/ops-bridge';

export function bridgeKey() {
  let k = getSetting('bridge_key');
  if (!k) { k = 'ops_' + crypto.randomBytes(24).toString('hex'); setSetting('bridge_key', k); }
  return k;
}

export async function bridge(action: string, body: any = {}, timeoutMs = 120000): Promise<any> {
  const url = getSetting('bridge_url', DEFAULT_BRIDGE);
  let r: Response;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Ops-Key': bridgeKey() },
      body: JSON.stringify({ action, ...body }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e: any) {
    throw new HttpError(502, `n8n bridge unreachable: ${e?.name === 'TimeoutError' ? 'timed out' : e?.message}`);
  }
  const text = await r.text();
  let j: any;
  try { j = JSON.parse(text); } catch { j = { raw: text }; }
  if (Array.isArray(j)) j = j[0] ?? {};
  if (!r.ok) throw new HttpError(502, `n8n bridge (${action}) failed: ${r.status} ${j?.message || text.slice(0, 200)}`);
  if (j?.error) throw new HttpError(502, `n8n bridge (${action}): ${j.error}`);
  return j;
}
