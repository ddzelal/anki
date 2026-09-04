import { withAdmin, telo } from '@/lib/api';
import { bulkAddWords } from '@/lib/content';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/admin/words/bulk — nalepi više reči odjednom: `front<TAB>back` po redu. */
export const POST = withAdmin(async (_user, req) => {
  const { lessonId, text } = await telo<{ lessonId?: number; text?: string }>(req);
  if (!lessonId || !text?.trim()) throw new Error('lessonId i text su obavezni');
  return await bulkAddWords(lessonId, text);
});
