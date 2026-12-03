// The upload agent on the PC authenticates with a key created in Settings (only its hash is stored).
import crypto from 'node:crypto';
import { getSetting, setSetting, now, HttpError } from './db';

const hash = (k: string) => crypto.createHash('sha256').update(k).digest('hex');

export function newAgentKey() {
  const key = 'agent_' + crypto.randomBytes(24).toString('hex');
  setSetting('agent_key_hash', hash(key));
  setSetting('agent_key_created', String(now()));
  return key;
}

export function agentAuth(req: Request) {
  const want = getSetting('agent_key_hash');
  const got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!want || !got) throw new HttpError(401, 'Missing agent key');
  const a = Buffer.from(hash(got)), b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpError(401, 'Invalid agent key');
  setSetting('agent_seen', String(now()));
}
