import { withAdmin, telo } from '@/lib/api';
import { getAllWords, createWord, updateWord, archiveWord } from '@/lib/content';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAdmin(async (_user, req) => {
  const lekcija = new URL(req.url).searchParams.get('lekcija');
  return { reci: await getAllWords(lekcija ? Number(lekcija) : undefined) };
});

export const POST = withAdmin(async (_user, req) => {
  const { lessonId, front, back } = await telo<{
    lessonId?: number;
    front?: string;
    back?: string;
  }>(req);
  if (!lessonId || !front || !back) throw new Error('lessonId, front i back su obavezni');
  return { rec: await createWord({ lessonId, front, back }) };
});

export const PATCH = withAdmin(async (_user, req) => {
  const { id, ...patch } = await telo<{
    id?: number;
    front?: string;
    back?: string;
    lessonId?: number;
    redosled?: number;
    arhivirana?: boolean;
  }>(req);
  if (!id) throw new Error('id je obavezan');
  // card_key se NAMERNO ne dira -> napredak studenata preživi ispravku teksta
  await updateWord(id, patch);
  return { ok: true };
});

export const DELETE = withAdmin(async (_user, req) => {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) throw new Error('id je obavezan');
  // arhiviranje, ne brisanje — napredak ostaje netaknut
  await archiveWord(Number(id), true);
  return { ok: true };
});
