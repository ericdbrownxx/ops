import { json, handle } from '@/lib/db';
import { me } from '@/lib/users';
import { STATUSES } from '@/lib/pipeline';
import { CATEGORIES } from '@/lib/categories';

export const GET = handle(async (req) => {
  const u = await me(req);
  return json({ user: u, statuses: STATUSES, categories: CATEGORIES.map((c) => ({ slug: c.slug, label: c.label })) });
});
