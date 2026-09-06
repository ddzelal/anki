import { withAdmin, telo } from '@/lib/api';
import { getGroupWordSummary, getLessonWords, setLessonWords } from '@/lib/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Pristup na nivou pojedinačne reči — ono što je Google Sheet imao kao kvačicu
 * po reči po grupi. Lekcija ostaje brzi potez; ovo je izuzetak koji je nadjačava.
 *
 * GET  ?courseId&groupId            -> "42 od 78" po svakoj lekciji
 * GET  ?courseId&groupId&lessonId   -> reči te lekcije sa kvačicom
 * POST                              -> postavi tačan spisak reči za tu lekciju
 */
export const GET = withAdmin(async (_user, req) => {
  const p = new URL(req.url).searchParams;
  const courseId = p.get('courseId');
  const groupId = p.get('groupId');
  const lessonId = p.get('lessonId');
  if (!courseId || !groupId) throw new Error('courseId i groupId su obavezni');

  if (lessonId) {
    return { reci: await getLessonWords(courseId, groupId, Number(lessonId)) };
  }
  return { pregled: await getGroupWordSummary(courseId, groupId) };
});

export const POST = withAdmin(async (_user, req) => {
  const body = await telo<{
    courseId?: string;
    courseName?: string | null;
    groupId?: string;
    groupName?: string | null;
    lessonId?: number;
    wordIds?: number[];
  }>(req);

  if (!body.courseId || !body.groupId || !body.lessonId || !Array.isArray(body.wordIds)) {
    throw new Error('courseId, groupId, lessonId i wordIds su obavezni');
  }

  const rezultat = await setLessonWords({
    courseId: String(body.courseId),
    courseName: body.courseName ?? null,
    groupId: String(body.groupId),
    groupName: body.groupName ?? null,
    lessonId: Number(body.lessonId),
    wordIds: body.wordIds.map(Number).filter(Number.isFinite),
  });

  return { ok: true, ...rezultat };
});
