import { withAdmin, telo } from '@/lib/api';
import { setGroupLessons } from '@/lib/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/access/bulk — postavi tačno ove lekcije kao otvorene za grupu.
 * Sve što nije u listi se zatvara. Jedan poziv umesto šesnaest.
 */
export const POST = withAdmin(async (_user, req) => {
  const body = await telo<{
    courseId?: string;
    courseName?: string | null;
    groupId?: string;
    groupName?: string | null;
    lessonIds?: number[];
  }>(req);

  if (!body.courseId || !body.groupId || !Array.isArray(body.lessonIds)) {
    throw new Error('courseId, groupId i lessonIds su obavezni');
  }

  await setGroupLessons({
    courseId: String(body.courseId),
    courseName: body.courseName ?? null,
    groupId: String(body.groupId),
    groupName: body.groupName ?? null,
    lessonIds: body.lessonIds.map(Number).filter(Number.isFinite),
  });

  return { ok: true, otvoreno: body.lessonIds.length };
});
