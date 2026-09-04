import { withUser } from '@/lib/api';
import { undoLastReview } from '@/lib/cards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/review/undo — poništi poslednju ocenu (u okviru 10 minuta). */
export const POST = withUser(async (user) => {
  const r = await undoLastReview(user.userId);
  if (!r) throw new Error('Nema skorašnje ocene za poništavanje');
  return { ok: true, key: r.key };
});
