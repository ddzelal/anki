import { withAdmin, telo } from '@/lib/api';
import { getAccessRules, getKnownGroups, setAccess, removeAccess } from '@/lib/access';
import { getLessons } from '@/lib/content';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET — sve što treba za matricu raspored: lekcije (redovi), grupe (kolone), pravila (ćelije). */
export const GET = withAdmin(async () => {
  const [lekcije, grupe, pravila] = await Promise.all([
    getLessons(),
    getKnownGroups(),
    getAccessRules(),
  ]);
  return { lekcije, grupe, pravila };
});

/** POST — otvori lekciju grupi. `openFrom: null` = otvoreno odmah. */
export const POST = withAdmin(async (_user, req) => {
  const body = await telo<{
    courseId?: string;
    courseName?: string | null;
    groupId?: string;
    groupName?: string | null;
    lessonId?: number;
    openFrom?: string | null;
  }>(req);

  if (!body.courseId || !body.groupId || !body.lessonId) {
    throw new Error('courseId, groupId i lessonId su obavezni');
  }
  if (body.openFrom && !/^\d{4}-\d{2}-\d{2}$/.test(body.openFrom)) {
    throw new Error('Datum mora biti u obliku GGGG-MM-DD');
  }

  await setAccess({
    courseId: String(body.courseId),
    courseName: body.courseName ?? null,
    groupId: String(body.groupId),
    groupName: body.groupName ?? null,
    lessonId: Number(body.lessonId),
    openFrom: body.openFrom ?? null,
  });
  return { ok: true };
});

/** DELETE — zatvori lekciju za grupu. Ko je već počeo, i dalje je vidi (pravilo "∪ započeto"). */
export const DELETE = withAdmin(async (_user, req) => {
  const p = new URL(req.url).searchParams;
  const courseId = p.get('courseId');
  const groupId = p.get('groupId');
  const lessonId = p.get('lessonId');
  if (!courseId || !groupId || !lessonId) {
    throw new Error('courseId, groupId i lessonId su obavezni');
  }
  await removeAccess(courseId, groupId, Number(lessonId));
  return { ok: true };
});
