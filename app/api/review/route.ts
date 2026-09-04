import { withUser, telo } from '@/lib/api';
import { submitReview } from '@/lib/cards';
import { RATING } from '@/lib/fsrs';
import { getSettings } from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/review — body: { cardKey, rating }. */
export const POST = withUser(async (user, req) => {
  const { cardKey, rating } = await telo<{ cardKey?: string; rating?: string }>(req);

  if (!cardKey || typeof cardKey !== 'string' || !rating || !(rating in RATING)) {
    throw new Error('Neispravan zahtev');
  }

  const settings = await getSettings();
  const r = await submitReview(
    user.userId,
    cardKey,
    RATING[rating as keyof typeof RATING],
    settings,
  );
  return { ok: true, ...r };
});
