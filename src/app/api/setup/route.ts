import { json, handle, HttpError, tx } from '@/lib/db';
import { hasUsers, createUser } from '@/lib/users';
import { withSession } from '@/lib/session';

// First run only: create the admin account.
export const GET = handle(async () => json({ needed: !hasUsers() }));

export const POST = handle(async (req) => {
  const b = await req.json().catch(() => ({}));
  const id = tx(() => {
    if (hasUsers()) throw new HttpError(403, 'Setup is already done');
    return createUser(String(b.username || ''), String(b.password || ''), 'admin', String(b.name || ''));
  });
  return withSession(id, 1);
});
