import { withUser } from '@/lib/api';
import { buildStudy } from '@/lib/cards';
import { visibleWords } from '@/lib/access';
import { getSettings, accessMode } from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/cards/due — red za učenje + statistika + napredak po lekciji.
 * Reči se čitaju iz baze; vidljivost rešava `visibleWords` (lekcija otvorena mojoj grupi
 * ∪ sve na čemu već imam napredak).
 *
 * ?ahead=1 -> "Vežbaj još": kad je red za danas prazan, povlači kartice iz bliske budućnosti.
 */
export const GET = withUser(async (user, req) => {
  const ahead = new URL(req.url).searchParams.get('ahead') === '1';
  const settings = await getSettings();

  const words = await visibleWords(user.userId, {
    isAdmin: user.isAdmin,
    mode: accessMode(settings),
  });

  const study = await buildStudy(user.userId, words, settings, { ahead });

  return {
    ...study,
    name: user.name,
    dev: user.isDev,
    isAdmin: user.isAdmin,
  };
});
