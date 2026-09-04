import { withAdmin, telo } from '@/lib/api';
import { getLessons, createLesson, renameLesson } from '@/lib/content';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAdmin(async () => ({ lekcije: await getLessons() }));

export const POST = withAdmin(async (_user, req) => {
  const { naziv, redosled } = await telo<{ naziv?: string; redosled?: number }>(req);
  if (!naziv) throw new Error('Naziv lekcije je obavezan');
  return { lekcija: await createLesson(naziv, redosled) };
});

export const PATCH = withAdmin(async (_user, req) => {
  const { id, naziv, redosled } = await telo<{ id?: number; naziv?: string; redosled?: number }>(req);
  if (!id || !naziv) throw new Error('id i naziv su obavezni');
  await renameLesson(id, naziv, redosled);
  return { ok: true };
});
